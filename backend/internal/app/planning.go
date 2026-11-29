package app

import (
	"context"
	"encoding/json"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
)

// ---------- apps ----------

type App struct {
	ID         int    `json:"id"`
	Name       string `json:"name"`
	Color      string `json:"color"`
	Archived   bool   `json:"archived"`
	OpenCount  int    `json:"openCount"`
	TotalCount int    `json:"totalCount"`
}

func (s *Server) listApps(ctx context.Context) ([]App, error) {
	rows, err := s.db.Query(ctx, `select a.id, a.name, a.color, a.archived,
			(count(i.id) filter (where not s.is_closed))::int, count(i.id)::int
		from apps a
		left join issues i on i.app_id = a.id and i.deleted_at is null
		left join statuses s on s.id = i.status_id
		group by a.id order by a.archived, lower(a.name)`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[App])
}

var colorRe = regexp.MustCompile(`^#[0-9a-fA-F]{3,8}$`)

func (s *Server) createApp(ctx context.Context, name, color string) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		id, err := ensureApp(ctx, tx, name)
		if err != nil {
			return err
		}
		if color != "" && colorRe.MatchString(color) {
			_, err = tx.Exec(ctx, "update apps set color = $1 where id = $2", color, id)
		}
		return err
	})
}

func (s *Server) updateApp(ctx context.Context, id int, patch map[string]json.RawMessage) error {
	b := &sqlb{}
	var sets []string
	if raw, ok := patch["name"]; ok {
		var v string
		_ = json.Unmarshal(raw, &v)
		name := toAppName(v)
		if name == "" {
			return httpErr(400, "App names use a–z, 0–9, dot, dash or underscore")
		}
		sets = append(sets, "name = "+b.arg(name))
	}
	if raw, ok := patch["color"]; ok {
		var v string
		if json.Unmarshal(raw, &v) != nil || !colorRe.MatchString(v) {
			return httpErr(400, "Invalid color")
		}
		sets = append(sets, "color = "+b.arg(v))
	}
	if raw, ok := patch["archived"]; ok {
		var v bool
		if json.Unmarshal(raw, &v) != nil {
			return httpErr(400, "Invalid archived flag")
		}
		sets = append(sets, "archived = "+b.arg(v))
	}
	if len(sets) == 0 {
		return nil
	}
	_, err := s.db.Exec(ctx, "update apps set "+strings.Join(sets, ", ")+" where id = "+b.arg(id), b.args...)
	if isUniqueViolation(err) {
		return httpErr(409, "Another app already has that name")
	}
	return err
}

// deleteApp: only empty apps (no issues, no milestones) can be deleted; archive the rest.
func (s *Server) deleteApp(ctx context.Context, id int) (bool, error) {
	var n int
	if err := s.db.QueryRow(ctx, `select (select count(*) from issues where app_id = $1)
		+ (select count(*) from milestones where app_id = $1)`, id).Scan(&n); err != nil {
		return false, err
	}
	if n > 0 {
		return false, nil
	}
	_, err := s.db.Exec(ctx, "delete from apps where id = $1", id)
	return true, err
}

// lastUsedApp: app of the user's most recent issue, else the first active app.
func (s *Server) lastUsedApp(ctx context.Context, userID int) string {
	var name string
	_ = s.db.QueryRow(ctx, `(select a.name from issues i join apps a on a.id = i.app_id
			where i.created_by = $1 and i.deleted_at is null and not a.archived order by i.created_at desc, i.id desc limit 1)
		union all (select name from apps where not archived order by lower(name) limit 1) limit 1`, userID).Scan(&name)
	return name
}

// ---------- statuses ----------

type Status struct {
	ID        int    `json:"id"`
	Name      string `json:"name"`
	Color     string `json:"color"`
	Position  int    `json:"position"`
	IsClosed  bool   `json:"isClosed"`
	IsDefault bool   `json:"isDefault"`
}

func (s *Server) listStatuses(ctx context.Context) ([]Status, error) {
	rows, err := s.db.Query(ctx, "select id, name, color, position, is_closed, is_default from statuses order by position, id")
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Status])
}

func (s *Server) createStatus(ctx context.Context, name string, isClosed bool) error {
	_, err := s.db.Exec(ctx, `insert into statuses (name, is_closed, position)
		values ($1, $2, (select coalesce(max(position), 0) + 1 from statuses))`, name, isClosed)
	if isUniqueViolation(err) {
		return httpErr(409, "A status with that name already exists")
	}
	return err
}

func (s *Server) updateStatus(ctx context.Context, id int, patch map[string]json.RawMessage) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		b := &sqlb{}
		var sets []string
		if raw, ok := patch["name"]; ok {
			var v string
			if json.Unmarshal(raw, &v) != nil || strings.TrimSpace(v) == "" {
				return httpErr(400, "Name required")
			}
			sets = append(sets, "name = "+b.arg(strings.TrimSpace(v)))
		}
		if raw, ok := patch["color"]; ok {
			var v string
			if json.Unmarshal(raw, &v) != nil || !colorRe.MatchString(v) {
				return httpErr(400, "Invalid color")
			}
			sets = append(sets, "color = "+b.arg(v))
		}
		if raw, ok := patch["position"]; ok {
			var v int
			if json.Unmarshal(raw, &v) != nil {
				return httpErr(400, "Invalid position")
			}
			sets = append(sets, "position = "+b.arg(v))
		}
		closedChanged := false
		if raw, ok := patch["isClosed"]; ok {
			var v bool
			if json.Unmarshal(raw, &v) != nil {
				return httpErr(400, "Invalid closed flag")
			}
			sets = append(sets, "is_closed = "+b.arg(v))
			closedChanged = true
		}
		if raw, ok := patch["isDefault"]; ok {
			var v bool
			if json.Unmarshal(raw, &v) != nil {
				return httpErr(400, "Invalid default flag")
			}
			if v {
				if _, err := tx.Exec(ctx, "update statuses set is_default = false"); err != nil {
					return err
				}
			}
			sets = append(sets, "is_default = "+b.arg(v))
		}
		if len(sets) == 0 {
			return nil
		}
		if _, err := tx.Exec(ctx, "update statuses set "+strings.Join(sets, ", ")+" where id = "+b.arg(id), b.args...); err != nil {
			if isUniqueViolation(err) {
				return httpErr(409, "A status with that name already exists")
			}
			return err
		}
		if closedChanged {
			rows, err := tx.Query(ctx, "select id from issues where status_id = $1", id)
			if err != nil {
				return err
			}
			ids, err := pgx.CollectRows(rows, pgx.RowTo[int])
			if err != nil {
				return err
			}
			if len(ids) > 0 {
				return syncClosedAt(ctx, tx, ids)
			}
		}
		return nil
	})
}

// deleteStatus moves its issues to the default status, then deletes it. Refuses the default.
func (s *Server) deleteStatus(ctx context.Context, id int) (bool, error) {
	deleted := false
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var def int
		err := tx.QueryRow(ctx, "select id from statuses where is_default and id <> $1 limit 1", id).Scan(&def)
		if isNoRows(err) {
			return nil
		}
		if err != nil {
			return err
		}
		rows, err := tx.Query(ctx, "update issues set status_id = $1, updated_at = now() where status_id = $2 returning id", def, id)
		if err != nil {
			return err
		}
		moved, err := pgx.CollectRows(rows, pgx.RowTo[int])
		if err != nil {
			return err
		}
		if len(moved) > 0 {
			if err := syncClosedAt(ctx, tx, moved); err != nil {
				return err
			}
		}
		_, err = tx.Exec(ctx, "delete from statuses where id = $1", id)
		deleted = err == nil
		return err
	})
	return deleted, err
}

// moveStatus swaps position with the neighbour in the given direction.
func (s *Server) moveStatus(ctx context.Context, id, delta int) error {
	all, err := s.listStatuses(ctx)
	if err != nil {
		return err
	}
	i := -1
	for n, st := range all {
		if st.ID == id {
			i = n
		}
	}
	j := i + delta
	if i < 0 || j < 0 || j >= len(all) {
		return nil
	}
	all[i], all[j] = all[j], all[i]
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		for pos, st := range all {
			if _, err := tx.Exec(ctx, "update statuses set position = $1 where id = $2", pos, st.ID); err != nil {
				return err
			}
		}
		return nil
	})
}

// ---------- milestones & hill charts ----------

// Milestone is a module of one app: a "done when" description, pieces (hill scopes) and issues.
type Milestone struct {
	ID           int        `json:"id"`
	AppID        int        `json:"appId"`
	Name         string     `json:"name"`
	Description  string     `json:"description"`
	DueDate      *string    `json:"dueDate"`
	Done         bool       `json:"done"`
	DoneAt       *time.Time `json:"doneAt"`
	CreatedAt    time.Time  `json:"createdAt"`
	HillRevision int        `json:"hillRevision"`
	OpenCount    int        `json:"openCount"`
	TotalCount   int        `json:"totalCount"`
	// pieces of work with their issue counts; filled after the row scan
	Scopes []ScopeProgress `json:"scopes" db:"-"`
}

// ScopeProgress is a hill chart piece with how many of its issues are closed.
type ScopeProgress struct {
	ID          int    `json:"id"`
	MilestoneID int    `json:"milestoneId"`
	Name        string `json:"name"`
	Color       string `json:"color"`
	Position    int    `json:"position"`
	OpenCount   int    `json:"openCount"`
	TotalCount  int    `json:"totalCount"`
}

const milestoneDescriptionMax = 20000

const milestoneSelect = `select m.id, m.app_id, m.name, m.description, m.due_date::text, m.done, m.done_at, m.created_at,
		m.hill_revision, (count(i.id) filter (where not s.is_closed))::int, count(i.id)::int
	from milestones m
	left join issues i on i.milestone_id = m.id and i.deleted_at is null
	left join statuses s on s.id = i.status_id `

// withScopes attaches each milestone's pieces (in chart order) and their issue counts.
func (s *Server) withScopes(ctx context.Context, list []Milestone) error {
	if len(list) == 0 {
		return nil
	}
	ids := make([]int, len(list))
	for n, m := range list {
		ids[n] = m.ID
		list[n].Scopes = []ScopeProgress{}
	}
	rows, err := s.db.Query(ctx, `select sc.id, sc.milestone_id, sc.name, sc.color, sc.position,
			(count(i.id) filter (where not s.is_closed))::int, count(i.id)::int
		from milestone_hill_scopes sc
		left join issues i on i.scope_id = sc.id and i.deleted_at is null
		left join statuses s on s.id = i.status_id
		where sc.milestone_id = any($1::int[])
		group by sc.id order by sc.sort_order, sc.id`, ids)
	if err != nil {
		return err
	}
	scopes, err := pgx.CollectRows(rows, pgx.RowToStructByPos[ScopeProgress])
	if err != nil {
		return err
	}
	at := map[int]int{}
	for n, id := range ids {
		at[id] = n
	}
	for _, sc := range scopes {
		m := &list[at[sc.MilestoneID]]
		m.Scopes = append(m.Scopes, sc)
	}
	return nil
}

func (s *Server) listMilestones(ctx context.Context) ([]Milestone, error) {
	rows, err := s.db.Query(ctx, milestoneSelect+" group by m.id order by m.done, m.due_date nulls last, lower(m.name)")
	if err != nil {
		return nil, err
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Milestone])
	if err != nil {
		return nil, err
	}
	return list, s.withScopes(ctx, list)
}

func (s *Server) getMilestone(ctx context.Context, id int) (*Milestone, error) {
	rows, err := s.db.Query(ctx, milestoneSelect+" where m.id = $1 group by m.id", id)
	if err != nil {
		return nil, err
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Milestone])
	if err != nil || len(list) == 0 {
		return nil, err
	}
	return &list[0], s.withScopes(ctx, list)
}

// milestoneIssues: every issue in the milestone, open ones first.
func (s *Server) milestoneIssues(ctx context.Context, id int) ([]Issue, error) {
	return s.queryIssues(ctx, "select "+issueColumns+` from issues i left join apps a on a.id = i.app_id
		join statuses s on s.id = i.status_id
		where i.milestone_id = $1 and i.deleted_at is null
		order by s.is_closed, i.closed_at desc nulls last, i.priority, i.id`, id)
}

func (s *Server) createMilestone(ctx context.Context, appID int, name string, due *string, description string) (int, error) {
	var id int
	err := s.db.QueryRow(ctx, "insert into milestones (app_id, name, due_date, description) values ($1, $2, $3::date, $4) returning id",
		appID, name, due, description).Scan(&id)
	if isUniqueViolation(err) {
		return 0, httpErr(409, "This app already has a milestone with that name")
	}
	return id, mapFKError(err)
}

// finishMilestone marks it done. Its open issues first move to the milestone `moveTo` in the same app
// (created if new), or leave the milestone when moveTo is empty. Returns how many issues moved.
func (s *Server) finishMilestone(ctx context.Context, id int, moveTo string, userID int) (int, error) {
	var appID int
	var name string
	err := s.db.QueryRow(ctx, "select app_id, name from milestones where id = $1", id).Scan(&appID, &name)
	if isNoRows(err) {
		return 0, httpErr(404, "Milestone not found")
	}
	if err != nil {
		return 0, err
	}
	var target any // nil: no milestone
	if moveTo = strings.TrimSpace(moveTo); moveTo != "" {
		if strings.EqualFold(truncRunes(moveTo, milestoneNameMax), name) {
			return 0, httpErr(400, "Pick a different milestone for the open issues")
		}
		var next int
		if err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) (err error) {
			next, err = ensureMilestone(ctx, tx, appID, moveTo)
			return err
		}); err != nil {
			return 0, err
		}
		target = next
	}
	rows, err := s.db.Query(ctx, `select i.id from issues i join statuses s on s.id = i.status_id
		where i.milestone_id = $1 and not s.is_closed and i.deleted_at is null order by i.id`, id)
	if err != nil {
		return 0, err
	}
	open, err := pgx.CollectRows(rows, pgx.RowTo[int])
	if err != nil {
		return 0, err
	}
	patch := map[string]json.RawMessage{"milestoneId": json.RawMessage("null")}
	if target != nil {
		js, _ := json.Marshal(target)
		patch["milestoneId"] = js
	}
	for _, issueID := range open {
		if _, _, err := s.updateIssue(ctx, issueID, patch, userID); err != nil {
			return 0, err
		}
	}
	_, err = s.db.Exec(ctx, "update milestones set done = true, done_at = coalesce(done_at, now()) where id = $1", id)
	return len(open), err
}

func (s *Server) updateMilestone(ctx context.Context, id int, patch map[string]json.RawMessage) error {
	b := &sqlb{}
	var sets []string
	if raw, ok := patch["description"]; ok {
		var v string
		if json.Unmarshal(raw, &v) != nil || len([]rune(v)) > milestoneDescriptionMax {
			return httpErr(400, "Keep the description to 20,000 characters")
		}
		sets = append(sets, "description = "+b.arg(v))
	}
	if raw, ok := patch["name"]; ok {
		var v string
		_ = json.Unmarshal(raw, &v)
		v = truncRunes(strings.TrimSpace(v), milestoneNameMax)
		if v == "" {
			return httpErr(400, "Milestone name is empty")
		}
		sets = append(sets, "name = "+b.arg(v))
	}
	if raw, ok := patch["dueDate"]; ok {
		var v *string
		_ = json.Unmarshal(raw, &v)
		if v != nil && filterDate(*v) == "" {
			v = nil
		}
		sets = append(sets, "due_date = "+b.arg(v)+"::date")
	}
	if raw, ok := patch["done"]; ok {
		var v bool
		if json.Unmarshal(raw, &v) != nil {
			return httpErr(400, "Invalid done flag")
		}
		arg := b.arg(v)
		sets = append(sets, "done = "+arg, "done_at = case when "+arg+" then coalesce(done_at, now()) end")
	}
	if len(sets) == 0 {
		return nil
	}
	_, err := s.db.Exec(ctx, "update milestones set "+strings.Join(sets, ", ")+" where id = "+b.arg(id), b.args...)
	if isUniqueViolation(err) {
		return httpErr(409, "This app already has a milestone with that name")
	}
	return err
}

type HillScope struct {
	ID       int    `json:"id"`
	Name     string `json:"name"`
	Color    string `json:"color"`
	Position int    `json:"position"`
}

type HillUpdate struct {
	ID        int             `json:"id"`
	Note      string          `json:"note"`
	Scopes    json.RawMessage `json:"scopes"`
	CreatedAt time.Time       `json:"createdAt"`
	UserName  *string         `json:"userName"`
}

func (s *Server) listHillScopes(ctx context.Context, milestoneID int) ([]HillScope, error) {
	rows, err := s.db.Query(ctx, `select id, name, color, position from milestone_hill_scopes
		where milestone_id = $1 order by sort_order, id`, milestoneID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[HillScope])
}

func (s *Server) listHillUpdates(ctx context.Context, milestoneID int) ([]HillUpdate, error) {
	rows, err := s.db.Query(ctx, `select h.id, h.note, h.scopes, h.created_at, u.name
		from milestone_hill_updates h left join users u on u.id = h.user_id
		where h.milestone_id = $1 order by h.id desc limit 50`, milestoneID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[HillUpdate])
}

const hillScopeLimit = 20

type hillInput struct {
	Revision *int    `json:"revision"`
	Note     *string `json:"note"`
	Scopes   []struct {
		ID       *int    `json:"id"`
		Name     *string `json:"name"`
		Color    *string `json:"color"`
		Position *int    `json:"position"`
	} `json:"scopes"`
}

var hexColorRe = regexp.MustCompile(`(?i)^#[0-9a-f]{6}$`)

func (s *Server) saveHillUpdate(ctx context.Context, milestoneID int, in hillInput, userID int) error {
	if in.Revision == nil || *in.Revision < 0 {
		return httpErr(400, "Invalid chart revision")
	}
	if in.Note == nil || len([]rune(*in.Note)) > 2000 {
		return httpErr(400, "Keep the update note to 2,000 characters")
	}
	if in.Scopes == nil || len(in.Scopes) > hillScopeLimit {
		return httpErr(400, "A Hill Chart can track up to %d pieces of work", hillScopeLimit)
	}
	seen := map[int]bool{}
	for _, sc := range in.Scopes {
		if sc.ID != nil {
			if !validID(*sc.ID) {
				return httpErr(400, "Invalid piece of work")
			}
			if seen[*sc.ID] {
				return httpErr(400, "The same piece of work appears twice")
			}
			seen[*sc.ID] = true
		}
		if sc.Name == nil || strings.TrimSpace(*sc.Name) == "" || len([]rune(strings.TrimSpace(*sc.Name))) > 80 {
			return httpErr(400, "Give each piece of work a name of up to 80 characters")
		}
		if sc.Color == nil || !hexColorRe.MatchString(*sc.Color) {
			return httpErr(400, "Invalid dot color")
		}
		if sc.Position == nil || *sc.Position < 0 || *sc.Position > 100 {
			return httpErr(400, "Hill positions must be whole numbers between 0 and 100")
		}
	}
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var rev int
		err := tx.QueryRow(ctx, "select hill_revision from milestones where id = $1 for update", milestoneID).Scan(&rev)
		if isNoRows(err) {
			return httpErr(404, "Milestone not found")
		}
		if err != nil {
			return err
		}
		if rev != *in.Revision {
			return httpErr(409, "This chart changed in another tab. Reload to see the latest update before saving.")
		}
		rows, err := tx.Query(ctx, "select id from milestone_hill_scopes where milestone_id = $1", milestoneID)
		if err != nil {
			return err
		}
		existing, err := pgx.CollectRows(rows, pgx.RowTo[int])
		if err != nil {
			return err
		}
		allowed := map[int]bool{}
		for _, id := range existing {
			allowed[id] = true
		}
		snapshot := []HillScope{}
		for order, sc := range in.Scopes {
			name, color := strings.TrimSpace(*sc.Name), strings.ToLower(*sc.Color)
			var id int
			if sc.ID == nil {
				if err := tx.QueryRow(ctx, `insert into milestone_hill_scopes (milestone_id, name, color, position, sort_order)
					values ($1, $2, $3, $4, $5) returning id`, milestoneID, name, color, *sc.Position, order).Scan(&id); err != nil {
					return err
				}
			} else {
				if !allowed[*sc.ID] {
					return httpErr(400, "A piece of work does not belong to this milestone")
				}
				id = *sc.ID
				if _, err := tx.Exec(ctx, `update milestone_hill_scopes set name = $1, color = $2, position = $3, sort_order = $4
					where id = $5 and milestone_id = $6`, name, color, *sc.Position, order, id, milestoneID); err != nil {
					return err
				}
			}
			snapshot = append(snapshot, HillScope{id, name, color, *sc.Position})
		}
		keep := make([]int, len(snapshot))
		for i, sc := range snapshot {
			keep[i] = sc.ID
		}
		if _, err := tx.Exec(ctx, "delete from milestone_hill_scopes where milestone_id = $1 and id <> all($2::int[])", milestoneID, keep); err != nil {
			return err
		}
		js, _ := json.Marshal(snapshot)
		if _, err := tx.Exec(ctx, "insert into milestone_hill_updates (milestone_id, user_id, note, scopes) values ($1, $2, $3, $4::jsonb)",
			milestoneID, userID, strings.TrimSpace(*in.Note), string(js)); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, "update milestones set hill_revision = hill_revision + 1 where id = $1", milestoneID)
		return err
	})
}

// ---------- saved views ----------

type SavedView struct {
	ID    int    `json:"id"`
	Name  string `json:"name"`
	Query string `json:"query"`
}

func (s *Server) listViews(ctx context.Context, userID int) ([]SavedView, error) {
	rows, err := s.db.Query(ctx, "select id, name, query from saved_views where user_id = $1 order by lower(name), id", userID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[SavedView])
}

// ---------- today ----------

func (s *Server) listTodayIDs(ctx context.Context, userID int) ([]int, error) {
	rows, err := s.db.Query(ctx, `select t.issue_id from today_issues t
		join issues i on i.id = t.issue_id join statuses s on s.id = i.status_id
		where t.user_id = $1 and not s.is_closed and i.deleted_at is null order by t.position, t.issue_id`, userID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[int])
}

func lockUser(ctx context.Context, tx pgx.Tx, userID int) error {
	_, err := tx.Exec(ctx, "select id from users where id = $1 for no key update", userID)
	return err
}

func (s *Server) addToToday(ctx context.Context, userID, issueID int) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockUser(ctx, tx, userID); err != nil {
			return err
		}
		var closed bool
		err := tx.QueryRow(ctx, `select s.is_closed from issues i join statuses s on s.id = i.status_id
			where i.id = $1 and i.deleted_at is null for share of i`, issueID).Scan(&closed)
		if isNoRows(err) {
			return httpErr(404, "Issue not found")
		}
		if err != nil {
			return err
		}
		if closed {
			return httpErr(400, "Reopen this issue before adding it to Today")
		}
		_, err = tx.Exec(ctx, `insert into today_issues (user_id, issue_id, position)
			select $1, $2, coalesce(max(position), -1) + 1 from today_issues where user_id = $1
			on conflict (user_id, issue_id) do nothing`, userID, issueID)
		return err
	})
}

func (s *Server) removeFromToday(ctx context.Context, userID, issueID int) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockUser(ctx, tx, userID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, "delete from today_issues where user_id = $1 and issue_id = $2", userID, issueID)
		return err
	})
}

func (s *Server) reorderToday(ctx context.Context, userID int, ids []int) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockUser(ctx, tx, userID); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `select t.issue_id from today_issues t
			join issues i on i.id = t.issue_id join statuses s on s.id = i.status_id
			where t.user_id = $1 and not s.is_closed and i.deleted_at is null`, userID)
		if err != nil {
			return err
		}
		current, err := pgx.CollectRows(rows, pgx.RowTo[int])
		if err != nil {
			return err
		}
		members := map[int]bool{}
		for _, id := range current {
			members[id] = true
		}
		if len(members) != len(ids) {
			return httpErr(409, "Your Today list changed. Refresh and try again.")
		}
		for _, id := range ids {
			if !members[id] {
				return httpErr(409, "Your Today list changed. Refresh and try again.")
			}
		}
		if len(ids) == 0 {
			return nil
		}
		_, err = tx.Exec(ctx, `update today_issues t set position = ordered.position::int
			from unnest($2::int[]) with ordinality as ordered(issue_id, position)
			where t.user_id = $1 and t.issue_id = ordered.issue_id`, userID, ids)
		return err
	})
}

func (s *Server) listTodayIssues(ctx context.Context, userID int) ([]Issue, error) {
	return s.queryIssues(ctx, "select "+issueColumns+` from today_issues t
		join issues i on i.id = t.issue_id left join apps a on a.id = i.app_id
		join statuses s on s.id = i.status_id
		where t.user_id = $1 and not s.is_closed and i.deleted_at is null
		order by t.position, t.issue_id`, userID)
}

// ---------- dashboard ----------

type firesCount struct {
	Open     int `json:"open"`
	ProdBugs int `json:"prodBugs"`
	Overdue  int `json:"overdue"`
	DueWeek  int `json:"dueWeek"`
	Blocked  int `json:"blocked"`
	Stale    int `json:"stale"`
	Aging    int `json:"aging"`
}

type trendWeek struct {
	Week    string `json:"week"`
	Created int    `json:"created"`
	Closed  int    `json:"closed"`
}

type dashMilestone struct {
	ID           int     `json:"id"`
	AppName      string  `json:"appName"`
	Name         string  `json:"name"`
	DueDate      *string `json:"dueDate"`
	Total        int     `json:"total"`
	Done         int     `json:"done"`
	OpenBugs     int     `json:"openBugs"`
	OpenFeatures int     `json:"openFeatures"`
	OpenOther    int     `json:"openOther"`
}

type dashApp struct {
	ID     int    `json:"id"`
	Name   string `json:"name"`
	Color  string `json:"color"`
	Open   int    `json:"open"`
	Bugs   int    `json:"bugs"`
	Urgent int    `json:"urgent"`
}

// dashboard: "In progress" = open, not the default status, not a status named Blocked.
// "Up next" / "quick wins" = still in the default status and not blocked by an open issue.
func (s *Server) dashboard(ctx context.Context, userID int) (map[string]any, error) {
	from := " from issues i left join apps a on a.id = i.app_id join statuses s on s.id = i.status_id and i.deleted_at is null "
	notStarted := "not s.is_closed and s.is_default and not " + blockedByOpen
	upNext, err := s.queryIssues(ctx, "select "+issueColumns+from+" where "+notStarted+" order by i.priority, i.due_date nulls last, i.id limit 5")
	if err != nil {
		return nil, err
	}
	shown := make([]int, len(upNext))
	for n, i := range upNext {
		shown[n] = i.ID
	}
	inProgress, err := s.queryIssues(ctx, "select "+issueColumns+from+" where not s.is_closed and not s.is_default and not "+blockedStatus+
		" order by s.position, i.priority, i.updated_at desc limit 10")
	if err != nil {
		return nil, err
	}
	quickWins, err := s.queryIssues(ctx, "select "+issueColumns+from+" where "+notStarted+
		" and i.size in ('xs', 's') and i.id <> all($1::int[]) order by i.priority, i.id limit 5", shown)
	if err != nil {
		return nil, err
	}
	shipped, err := s.queryIssues(ctx, "select "+issueColumns+from+" where s.is_closed and i.closed_at > now() - interval '7 days' order by i.closed_at desc limit 10")
	if err != nil {
		return nil, err
	}
	var f firesCount
	err = s.db.QueryRow(ctx, `select count(*)::int,
			(count(*) filter (where i.type = 'bug' and i.environment = 'production' and i.severity in ('critical', 'major')))::int,
			(count(*) filter (where i.due_date < current_date))::int,
			(count(*) filter (where i.due_date between current_date and current_date + 7))::int,
			(count(*) filter (where `+blockedStatus+` or `+blockedByOpen+`))::int,
			(count(*) filter (where i.updated_at < now() - interval '30 days'))::int,
			(count(*) filter (where `+agingBug+`))::int`+from+" where not s.is_closed").
		Scan(&f.Open, &f.ProdBugs, &f.Overdue, &f.DueWeek, &f.Blocked, &f.Stale, &f.Aging)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.Query(ctx, `select w.week::date::text,
			(select count(*)::int from issues i where i.deleted_at is null and i.created_at >= w.week and i.created_at < w.week + interval '1 week'),
			(select count(*)::int from issues i where i.deleted_at is null and i.closed_at >= w.week and i.closed_at < w.week + interval '1 week')
		from generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') as w (week)
		order by w.week`)
	if err != nil {
		return nil, err
	}
	trend, err := pgx.CollectRows(rows, pgx.RowToStructByPos[trendWeek])
	if err != nil {
		return nil, err
	}
	rows, err = s.db.Query(ctx, `select m.id, a.name, m.name, m.due_date::text, count(i.id)::int,
			(count(i.id) filter (where s.is_closed))::int,
			(count(i.id) filter (where not s.is_closed and i.type = 'bug'))::int,
			(count(i.id) filter (where not s.is_closed and i.type = 'feature'))::int,
			(count(i.id) filter (where not s.is_closed and i.type not in ('bug', 'feature')))::int
		from milestones m
		join apps a on a.id = m.app_id
		left join issues i on i.milestone_id = m.id and i.deleted_at is null
		left join statuses s on s.id = i.status_id
		where not m.done group by m.id, a.name order by m.due_date nulls last, lower(m.name)`)
	if err != nil {
		return nil, err
	}
	milestones, err := pgx.CollectRows(rows, pgx.RowToStructByPos[dashMilestone])
	if err != nil {
		return nil, err
	}
	rows, err = s.db.Query(ctx, `select a.id, a.name, a.color,
			(count(i.id) filter (where not s.is_closed))::int,
			(count(i.id) filter (where not s.is_closed and i.type = 'bug'))::int,
			(count(i.id) filter (where not s.is_closed and i.priority <= 1))::int
		from apps a
		left join issues i on i.app_id = a.id and i.deleted_at is null
		left join statuses s on s.id = i.status_id
		where not a.archived group by a.id order by lower(a.name)`)
	if err != nil {
		return nil, err
	}
	perApp, err := pgx.CollectRows(rows, pgx.RowToStructByPos[dashApp])
	if err != nil {
		return nil, err
	}
	today, err := s.listTodayIssues(ctx, userID)
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"inProgress": inProgress, "upNext": upNext, "quickWins": quickWins, "shipped": shipped,
		"fires": f, "trend": trend, "milestones": milestones, "perApp": perApp, "today": today,
	}, nil
}

// ---------- done log ----------

const doneMaxWeeks = 52

// legacyZones maps old IANA names browsers still report to names recent Postgres tzdata knows.
var legacyZones = map[string]string{
	"Asia/Calcutta": "Asia/Kolkata", "Asia/Saigon": "Asia/Ho_Chi_Minh", "Asia/Katmandu": "Asia/Kathmandu",
	"Asia/Rangoon": "Asia/Yangon", "Asia/Dacca": "Asia/Dhaka", "Asia/Thimbu": "Asia/Thimphu",
	"Asia/Ulan_Bator": "Asia/Ulaanbaatar", "Asia/Macao": "Asia/Macau", "Europe/Kiev": "Europe/Kyiv",
	"Europe/Uzhgorod": "Europe/Kyiv", "Europe/Zaporozhye": "Europe/Kyiv",
	"America/Buenos_Aires": "America/Argentina/Buenos_Aires", "America/Indianapolis": "America/Indiana/Indianapolis",
	"America/Louisville": "America/Kentucky/Louisville", "America/Godthab": "America/Nuuk",
	"Atlantic/Faeroe": "Atlantic/Faroe", "Pacific/Truk": "Pacific/Chuuk", "Pacific/Ponape": "Pacific/Pohnpei",
	"Pacific/Enderbury": "Pacific/Kanton",
}

var (
	pgZonesMu sync.Mutex
	pgZones   map[string]bool
)

// pgTimezone returns a zone name the database accepts, or "".
func (s *Server) pgTimezone(ctx context.Context, tz string) string {
	if tz == "" {
		return ""
	}
	pgZonesMu.Lock()
	defer pgZonesMu.Unlock()
	if pgZones == nil {
		rows, err := s.db.Query(ctx, "select name from pg_timezone_names")
		if err != nil {
			return ""
		}
		names, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return ""
		}
		pgZones = map[string]bool{}
		for _, n := range names {
			pgZones[n] = true
		}
	}
	if pgZones[tz] {
		return tz
	}
	if alias := legacyZones[tz]; alias != "" && pgZones[alias] {
		return alias
	}
	return ""
}

func (s *Server) listDone(ctx context.Context, userID, weeks int, app string) (map[string]any, error) {
	var userTZ *string
	_ = s.db.QueryRow(ctx, "select timezone from users where id = $1", userID).Scan(&userTZ)
	b := &sqlb{}
	tz := "current_setting('TimeZone')"
	if userTZ != nil {
		if z := s.pgTimezone(ctx, *userTZ); z != "" {
			tz = b.arg(z)
		}
	}
	start := "(date_trunc('week', now() at time zone " + tz + ") - " + b.arg(weeks-1) + " * interval '1 week')"
	byApp := ""
	if app != "" {
		byApp = " and lower(a.name) = " + b.arg(strings.ToLower(app))
	}
	from := ` from issues i left join apps a on a.id = i.app_id join statuses s on s.id = i.status_id
		where i.deleted_at is null and s.is_closed and i.closed_at is not null` + byApp
	rows, err := s.db.Query(ctx, "select "+issueColumns+", (i.closed_at at time zone "+tz+")::date::text"+from+
		" and (i.closed_at at time zone "+tz+") >= "+start+" order by i.closed_at desc, i.id desc limit 2000", b.args...)
	if err != nil {
		return nil, err
	}
	issues := []DoneIssue{}
	for rows.Next() {
		var d DoneIssue
		if err := rows.Scan(append(issueDest(&d.Issue), &d.ClosedDay)...); err != nil {
			rows.Close()
			return nil, err
		}
		if d.Labels == nil {
			d.Labels = []string{}
		}
		issues = append(issues, d)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	var today string
	var hasOlder bool
	err = s.db.QueryRow(ctx, "select (now() at time zone "+tz+")::date::text, exists (select 1"+from+
		" and (i.closed_at at time zone "+tz+") < "+start+")", b.args...).Scan(&today, &hasOlder)
	if err != nil {
		return nil, err
	}
	var appOut *string
	if app != "" {
		appOut = &app
	}
	return map[string]any{"issues": issues, "today": today, "hasOlder": hasOlder, "weeks": weeks, "app": appOut, "maxWeeks": doneMaxWeeks}, nil
}
