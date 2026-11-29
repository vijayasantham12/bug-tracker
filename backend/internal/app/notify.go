package app

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/jackc/pgx/v5"
)

// ---------- preferences ----------

type NotifyPrefs struct {
	Reminders  bool   `json:"reminders"`
	Digest     bool   `json:"digest"`
	DigestTime string `json:"digestTime"`
	Unblocked  bool   `json:"unblocked"`
	Comments   bool   `json:"comments"`
	Status     bool   `json:"status"`
	ProdBugs   bool   `json:"prodBugs"`
}

var notifyDefaults = NotifyPrefs{true, true, "09:00", true, true, true, true}

var notifyKinds = map[string]bool{"reminders": true, "digest": true, "unblocked": true, "comments": true, "status": true, "prodBugs": true}

// prefsFrom merges stored (partial) prefs over the defaults.
func prefsFrom(raw []byte) NotifyPrefs {
	p := notifyDefaults
	_ = json.Unmarshal(raw, &p)
	return p
}

func (s *Server) getPrefs(ctx context.Context, userID int) (map[string]any, error) {
	var raw []byte
	var tz *string
	if err := s.db.QueryRow(ctx, "select notify, timezone from users where id = $1", userID).Scan(&raw, &tz); err != nil {
		return nil, err
	}
	p := prefsFrom(raw)
	return map[string]any{"reminders": p.Reminders, "digest": p.Digest, "digestTime": p.DigestTime,
		"unblocked": p.Unblocked, "comments": p.Comments, "status": p.Status, "prodBugs": p.ProdBugs, "timezone": tz}, nil
}

var digestTimeRe = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)

func isTimezone(tz string) bool {
	if tz == "" || tz == "Local" {
		return false
	}
	_, err := time.LoadLocation(tz)
	return err == nil
}

func (s *Server) savePrefs(ctx context.Context, userID int, prefs map[string]json.RawMessage, timezone string) error {
	clean := map[string]any{}
	for k, v := range prefs {
		if k == "digestTime" {
			var t string
			if json.Unmarshal(v, &t) == nil && digestTimeRe.MatchString(t) {
				clean[k] = t
			}
		} else if notifyKinds[k] {
			var b bool
			if json.Unmarshal(v, &b) == nil {
				clean[k] = b
			}
		}
	}
	var tz *string
	if isTimezone(timezone) {
		tz = &timezone
	}
	js, _ := json.Marshal(clean)
	_, err := s.db.Exec(ctx, "update users set notify = notify || $1::jsonb, timezone = coalesce($2, timezone) where id = $3", string(js), tz, userID)
	return err
}

// ---------- inbox ----------

type InboxNotification struct {
	ID        int        `json:"id"`
	Title     string     `json:"title"`
	Body      string     `json:"body"`
	URL       string     `json:"url"`
	CreatedAt time.Time  `json:"createdAt"`
	ReadAt    *time.Time `json:"readAt"`
}

// recordNotifications saves one entry per user who wants this kind; returns those users.
func (s *Server) recordNotifications(ctx context.Context, userIDs []int, kind string, p PushPayload) ([]int, error) {
	if len(userIDs) == 0 {
		return nil, nil
	}
	b := &sqlb{}
	cond := ""
	if kind != "" {
		def := "true"
		if kind == "digest" && !notifyDefaults.Digest {
			def = "false"
		}
		cond = " and coalesce((u.notify ->> " + b.arg(kind) + ")::boolean, " + def + ")"
	}
	var kindArg *string
	if kind != "" {
		kindArg = &kind
	}
	sql := "insert into notifications (user_id, kind, title, body, url) select u.id, " + b.arg(kindArg) + ", " +
		b.arg(p.Title) + ", " + b.arg(p.Body) + ", " + b.arg(p.URL) + " from users u where u.id = any(" +
		b.arg(uniqueInts(userIDs)) + "::int[])" + cond + " returning user_id"
	rows, err := s.db.Query(ctx, sql, b.args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[int])
}

func uniqueInts(in []int) []int {
	out := []int{}
	for _, v := range in {
		if !slices.Contains(out, v) {
			out = append(out, v)
		}
	}
	return out
}

func (s *Server) unreadCount(ctx context.Context, userID int) (int, error) {
	var n int
	err := s.db.QueryRow(ctx, `select count(*)::int from notifications
		where user_id = $1 and read_at is null and created_at >= now() - interval '30 days'`, userID).Scan(&n)
	return n, err
}

func (s *Server) listNotifications(ctx context.Context, userID int, before int) ([]InboxNotification, *int, error) {
	b := &sqlb{}
	cond := "user_id = " + b.arg(userID) + " and created_at >= now() - interval '30 days'"
	if before > 0 {
		cond += " and id < " + b.arg(before)
	}
	rows, err := s.db.Query(ctx, "select id, title, body, url, created_at, read_at from notifications where "+cond+" order by id desc limit 31", b.args...)
	if err != nil {
		return nil, nil, err
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[InboxNotification])
	if err != nil {
		return nil, nil, err
	}
	var next *int
	if len(items) > 30 {
		items = items[:30]
		id := items[29].ID
		next = &id
	}
	return items, next, nil
}

// ---------- web push ----------

type PushPayload struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	URL   string `json:"url"`
	Tag   string `json:"tag,omitempty"`
}

type vapidPair struct {
	PublicKey  string `json:"publicKey"`
	PrivateKey string `json:"privateKey"`
}

var (
	vapidMu   sync.Mutex
	vapidKeys *vapidPair
)

// vapid returns the key pair, generating and storing it on first use (same JSON as the old app).
func (s *Server) vapid(ctx context.Context) (*vapidPair, error) {
	vapidMu.Lock()
	defer vapidMu.Unlock()
	if vapidKeys != nil {
		return vapidKeys, nil
	}
	priv, pub, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		return nil, err
	}
	gen, _ := json.Marshal(vapidPair{pub, priv})
	if _, err := s.db.Exec(ctx, "insert into app_settings (key, value) values ('vapid', $1) on conflict (key) do nothing", string(gen)); err != nil {
		return nil, err
	}
	var raw string
	if err := s.db.QueryRow(ctx, "select value from app_settings where key = 'vapid'").Scan(&raw); err != nil {
		return nil, err
	}
	var p vapidPair
	if err := json.Unmarshal([]byte(raw), &p); err != nil {
		return nil, err
	}
	vapidKeys = &p
	return vapidKeys, nil
}

type PushDevice struct {
	ID        int       `json:"id"`
	Device    *string   `json:"device"`
	CreatedAt time.Time `json:"createdAt"`
}

func (s *Server) listDevices(ctx context.Context, userID int) ([]PushDevice, error) {
	rows, err := s.db.Query(ctx, "select id, device, created_at from push_subscriptions where user_id = $1 order by created_at", userID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[PushDevice])
}

// notifyUsers records inbox entries first, then sends to the recipients' devices.
func (s *Server) notifyUsers(ctx context.Context, userIDs []int, kind string, p PushPayload) error {
	ids, err := s.recordNotifications(ctx, userIDs, kind, p)
	if err != nil || len(ids) == 0 {
		return err
	}
	rows, err := s.db.Query(ctx, "select id, endpoint, p256dh, auth from push_subscriptions where user_id = any($1::int[])", ids)
	if err != nil {
		return err
	}
	type sub struct {
		ID                     int
		Endpoint, P256dh, Auth string
	}
	subs, err := pgx.CollectRows(rows, pgx.RowToStructByPos[sub])
	if err != nil || len(subs) == 0 {
		return err
	}
	keys, err := s.vapid(ctx)
	if err != nil {
		return err
	}
	body, _ := json.Marshal(p)
	subject := strings.TrimPrefix(s.cfg.VapidSubject, "mailto:")
	var wg sync.WaitGroup
	for _, sb := range subs {
		wg.Add(1)
		go func() {
			defer wg.Done()
			res, err := webpush.SendNotificationWithContext(ctx, body, &webpush.Subscription{
				Endpoint: sb.Endpoint, Keys: webpush.Keys{P256dh: sb.P256dh, Auth: sb.Auth},
			}, &webpush.Options{Subscriber: subject, VAPIDPublicKey: keys.PublicKey, VAPIDPrivateKey: keys.PrivateKey, TTL: 24 * 3600})
			if err != nil {
				log.Printf("push failed %.60s: %v", sb.Endpoint, err)
				return
			}
			res.Body.Close()
			// 404/410: the browser dropped this subscription (uninstalled, permission revoked)
			if res.StatusCode == 404 || res.StatusCode == 410 {
				_, _ = s.db.Exec(context.Background(), "delete from push_subscriptions where id = $1", sb.ID)
			} else if res.StatusCode >= 400 {
				log.Printf("push failed %.60s: HTTP %d", sb.Endpoint, res.StatusCode)
			}
		}()
	}
	wg.Wait()
	return nil
}

// ---------- triggers (fire and forget: a failing push service never fails a request) ----------

func short(text string, n int) string {
	r := []rune(text)
	if len(r) > n {
		return string(r[:n-1]) + "…"
	}
	return text
}

func (s *Server) background(what string, fn func(ctx context.Context) error) {
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()
		if err := fn(ctx); err != nil {
			log.Printf("notify %s: %v", what, err)
		}
	}()
}

type issueFacts struct {
	ID          int
	Title       string
	Type        string
	Severity    *string
	Environment *string
	CreatedBy   *int
	StatusName  string
	IsClosed    bool
}

func isProdBug(typ string, sev, env *string) bool {
	return typ == "bug" && env != nil && *env == "production" && sev != nil && (*sev == "critical" || *sev == "major")
}

func (s *Server) getFacts(ctx context.Context, ids []int) ([]issueFacts, error) {
	rows, err := s.db.Query(ctx, `select i.id, i.title, i.type, i.severity, i.environment, i.created_by, s.name, s.is_closed
		from issues i join statuses s on s.id = i.status_id where i.id = any($1::int[]) and i.deleted_at is null`, ids)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[issueFacts])
}

func (s *Server) everyoneBut(ctx context.Context, userID int) ([]int, error) {
	rows, err := s.db.Query(ctx, "select id from users where id <> $1", userID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[int])
}

func prodBugPayload(i issueFacts) PushPayload {
	sev := "Major"
	if i.Severity != nil && *i.Severity == "critical" {
		sev = "Critical"
	}
	return PushPayload{fmt.Sprintf("🔥 %s production bug #%d", sev, i.ID), short(i.Title, 90), fmt.Sprintf("/issues/%d", i.ID), fmt.Sprintf("prod-%d", i.ID)}
}

func (s *Server) afterIssuesCreated(ids []int, actorID int) {
	if len(ids) == 0 {
		return
	}
	s.background("created", func(ctx context.Context) error {
		facts, err := s.getFacts(ctx, ids)
		if err != nil {
			return err
		}
		others, err := s.everyoneBut(ctx, actorID)
		if err != nil {
			return err
		}
		for _, f := range facts {
			if isProdBug(f.Type, f.Severity, f.Environment) {
				if err := s.notifyUsers(ctx, others, "prodBugs", prodBugPayload(f)); err != nil {
					return err
				}
			}
		}
		return nil
	})
}

func (s *Server) afterIssueChanged(id int, changes []IssueChange, actorID int) {
	if len(changes) == 0 {
		return
	}
	s.background("changed", func(ctx context.Context) error {
		facts, err := s.getFacts(ctx, []int{id})
		if err != nil || len(facts) == 0 {
			return err
		}
		f := facts[0]
		changed := map[string]IssueChange{}
		for _, c := range changes {
			changed[c.Field] = c
		}
		_, statusChanged := changed["statusId"]
		if statusChanged && f.CreatedBy != nil && *f.CreatedBy != actorID {
			if err := s.notifyUsers(ctx, []int{*f.CreatedBy}, "status", PushPayload{
				fmt.Sprintf("#%d → %s", id, f.StatusName), short(f.Title, 90), fmt.Sprintf("/issues/%d", id), fmt.Sprintf("status-%d", id)}); err != nil {
				return err
			}
		}
		// escalated into a critical/major production bug (not just edited while already one)
		bt, bs, be := f.Type, f.Severity, f.Environment
		strOrNil := func(v any) *string {
			if v == nil {
				return nil
			}
			str := fmt.Sprint(v)
			return &str
		}
		if c, ok := changed["type"]; ok {
			bt = fmt.Sprint(c.Before)
		}
		if c, ok := changed["severity"]; ok {
			bs = strOrNil(c.Before)
		}
		if c, ok := changed["environment"]; ok {
			be = strOrNil(c.Before)
		}
		if isProdBug(f.Type, f.Severity, f.Environment) && !isProdBug(bt, bs, be) {
			others, err := s.everyoneBut(ctx, actorID)
			if err != nil {
				return err
			}
			if err := s.notifyUsers(ctx, others, "prodBugs", prodBugPayload(f)); err != nil {
				return err
			}
		}
		if statusChanged && f.IsClosed {
			return s.notifyUnblocked(ctx, f)
		}
		return nil
	})
}

// notifyUnblocked: issues whose last open blocker was just closed; everyone hears about it.
func (s *Server) notifyUnblocked(ctx context.Context, closed issueFacts) error {
	rows, err := s.db.Query(ctx, `select x.id, x.title from issue_relations r
		join issues x on x.id = r.to_id join statuses xs on xs.id = x.status_id
		where r.from_id = $1 and r.kind = 'blocks' and not xs.is_closed and x.deleted_at is null
			and not exists (select 1 from issue_relations r2
				join issues b on b.id = r2.from_id join statuses bs on bs.id = b.status_id
				where r2.to_id = x.id and r2.kind = 'blocks' and not bs.is_closed and b.deleted_at is null)`, closed.ID)
	if err != nil {
		return err
	}
	type freed struct {
		ID    int
		Title string
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[freed])
	if err != nil || len(list) == 0 {
		return err
	}
	rows, err = s.db.Query(ctx, "select id from users")
	if err != nil {
		return err
	}
	users, err := pgx.CollectRows(rows, pgx.RowTo[int])
	if err != nil {
		return err
	}
	for _, x := range list {
		if err := s.notifyUsers(ctx, users, "unblocked", PushPayload{fmt.Sprintf("✅ #%d is unblocked", x.ID),
			short(fmt.Sprintf("%s — #%d was closed", x.Title, closed.ID), 90), fmt.Sprintf("/issues/%d", x.ID), fmt.Sprintf("unblocked-%d", x.ID)}); err != nil {
			return err
		}
	}
	return nil
}

// afterComment: creator and earlier commenters, except the author.
func (s *Server) afterComment(issueID int, body string, actor *User) {
	s.background("comment", func(ctx context.Context) error {
		rows, err := s.db.Query(ctx, `select created_by from issues where id = $1 and created_by is not null
			union select user_id from issue_events where issue_id = $1 and kind = 'comment' and user_id is not null`, issueID)
		if err != nil {
			return err
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[int])
		if err != nil {
			return err
		}
		to := slices.DeleteFunc(ids, func(id int) bool { return id == actor.ID })
		if len(to) == 0 {
			return nil
		}
		return s.notifyUsers(ctx, to, "comments", PushPayload{fmt.Sprintf("💬 %s on #%d", actor.Name, issueID),
			short(body, 140), fmt.Sprintf("/issues/%d", issueID), fmt.Sprintf("comment-%d", issueID)})
	})
}

// ---------- scheduler: reminders, digest, backup every minute; retention hourly ----------

func (s *Server) StartScheduler(ctx context.Context) {
	go func() {
		var lastCleanup time.Time
		tick := func() {
			if time.Since(lastCleanup) >= time.Hour {
				_, err1 := s.db.Exec(ctx, "delete from notifications where created_at < now() - interval '30 days'")
				err2 := s.pruneTrash(ctx)
				if err1 == nil && err2 == nil {
					lastCleanup = time.Now()
				} else {
					log.Printf("cleanup: %v %v", err1, err2)
				}
			}
			if err := s.sendReminders(ctx); err != nil {
				log.Printf("reminders: %v", err)
			}
			if err := s.sendDigests(ctx, time.Now()); err != nil {
				log.Printf("digests: %v", err)
			}
			if err := s.backupIfDue(ctx); err != nil {
				log.Printf("backup: %v", err)
			}
		}
		select {
		case <-time.After(5 * time.Second):
		case <-ctx.Done():
			return
		}
		tick()
		t := time.NewTicker(time.Minute)
		defer t.Stop()
		for {
			select {
			case <-t.C:
				tick()
			case <-ctx.Done():
				return
			}
		}
	}()
}

func (s *Server) sendReminders(ctx context.Context) error {
	due, err := s.takeDueReminders(ctx)
	if err != nil {
		return err
	}
	for _, r := range due {
		if r.UserID != nil {
			if err := s.notifyUsers(ctx, []int{*r.UserID}, "reminders", PushPayload{fmt.Sprintf("⏰ Reminder · #%d", r.ID),
				short(r.Title, 90), fmt.Sprintf("/issues/%d", r.ID), fmt.Sprintf("remind-%d", r.ID)}); err != nil {
				return err
			}
		}
	}
	return nil
}

// localNow returns the local date and minutes after midnight in a timezone.
func localNow(tz string, now time.Time) (string, int) {
	loc, err := time.LoadLocation(tz)
	if err != nil || tz == "" {
		loc = time.UTC
	}
	t := now.In(loc)
	return t.Format("2006-01-02"), t.Hour()*60 + t.Minute()
}

// a digest more than 3 h late waits for the next day instead of arriving at a strange hour
const digestWindowMin = 180

func (s *Server) sendDigests(ctx context.Context, now time.Time) error {
	rows, err := s.db.Query(ctx, "select id, notify, coalesce(timezone, 'UTC') from users")
	if err != nil {
		return err
	}
	type u struct {
		ID     int
		Notify []byte
		TZ     string
	}
	users, err := pgx.CollectRows(rows, pgx.RowToStructByPos[u])
	if err != nil {
		return err
	}
	for _, usr := range users {
		p := prefsFrom(usr.Notify)
		if !p.Digest {
			continue
		}
		date, minutes := localNow(usr.TZ, now)
		var h, m int
		fmt.Sscanf(p.DigestTime, "%d:%d", &h, &m)
		late := minutes - (h*60 + m)
		if late < 0 || late > digestWindowMin {
			continue
		}
		// claim today's digest first so two ticks (or servers) never both send it
		tag, err := s.db.Exec(ctx, `update users set last_digest_on = $1::date
			where id = $2 and (last_digest_on is null or last_digest_on < $1::date)`, date, usr.ID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			continue
		}
		payload, err := s.digestFor(ctx, date)
		if err != nil {
			return err
		}
		if payload != nil {
			if err := s.notifyUsers(ctx, []int{usr.ID}, "digest", *payload); err != nil {
				return err
			}
		}
	}
	return nil
}

// digestFor summarizes a local date, or nil when there's nothing worth a notification.
func (s *Server) digestFor(ctx context.Context, date string) (*PushPayload, error) {
	var dueToday, overdue, prodBugs int
	err := s.db.QueryRow(ctx, `select
			(count(*) filter (where i.due_date = $1::date))::int,
			(count(*) filter (where i.due_date < $1::date))::int,
			(count(*) filter (where i.type = 'bug' and i.environment = 'production' and i.severity in ('critical', 'major')))::int
		from issues i join statuses s on s.id = i.status_id where not s.is_closed and i.deleted_at is null`, date).
		Scan(&dueToday, &overdue, &prodBugs)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.Query(ctx, `select a.name || '/' || m.name, m.due_date::text, count(i.id)::int
		from milestones m
		join apps a on a.id = m.app_id
		join issues i on i.milestone_id = m.id and i.deleted_at is null
		join statuses s on s.id = i.status_id and not s.is_closed
		where not m.done and m.due_date between $1::date and $1::date + 1
		group by m.id, a.name order by m.due_date`, date)
	if err != nil {
		return nil, err
	}
	type ms struct {
		Name, Due string
		Open      int
	}
	milestones, err := pgx.CollectRows(rows, pgx.RowToStructByPos[ms])
	if err != nil {
		return nil, err
	}
	var parts []string
	if dueToday > 0 {
		parts = append(parts, fmt.Sprintf("%d due today", dueToday))
	}
	if overdue > 0 {
		parts = append(parts, fmt.Sprintf("%d overdue", overdue))
	}
	if prodBugs > 0 {
		parts = append(parts, plural(prodBugs, "production bug")+" open")
	}
	for _, m := range milestones {
		when := "tomorrow"
		if m.Due == date {
			when = "today"
		}
		parts = append(parts, fmt.Sprintf("%s due %s (%d open)", m.Name, when, m.Open))
	}
	if len(parts) == 0 {
		return nil, nil
	}
	return &PushPayload{"☀️ Today", strings.Join(parts, " · "), "/dashboard", "digest"}, nil
}
