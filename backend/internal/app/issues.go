package app

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type Issue struct {
	ID              int        `json:"id"`
	AppID           *int       `json:"appId"`
	AppName         string     `json:"appName"`
	AppColor        string     `json:"appColor"`
	Type            string     `json:"type"`
	Title           string     `json:"title"`
	Description     string     `json:"description"`
	Stopped         string     `json:"stopped"`
	NextAction      string     `json:"nextAction"`
	StatusID        int        `json:"statusId"`
	Priority        int        `json:"priority"`
	Labels          []string   `json:"labels"`
	Version         *string    `json:"version"`
	FixedIn         *string    `json:"fixedIn"`
	DueDate         *string    `json:"dueDate"`
	MilestoneID     *int       `json:"milestoneId"`
	MilestoneName   *string    `json:"milestoneName"`
	ScopeID         *int       `json:"scopeId"`
	ScopeName       *string    `json:"scopeName"`
	ParentID        *int       `json:"parentId"`
	Size            *string    `json:"size"`
	Severity        *string    `json:"severity"`
	Environment     *string    `json:"environment"`
	Repeat          *string    `json:"repeat"`
	RemindAt        *time.Time `json:"remindAt"`
	CreatedAt       time.Time  `json:"createdAt"`
	UpdatedAt       time.Time  `json:"updatedAt"`
	ClosedAt        *time.Time `json:"closedAt"`
	SubtaskCount    int        `json:"subtaskCount"`
	SubtaskDone     int        `json:"subtaskDone"`
	IsBlocked       bool       `json:"isBlocked"`
	CommentCount    int        `json:"commentCount"`
	AttachmentCount int        `json:"attachmentCount"`
	CreatedByName   *string    `json:"createdByName"`
}

// DoneIssue is a closed issue with its local closing day.
type DoneIssue struct {
	Issue
	ClosedDay string `json:"closedDay"`
}

// blockedByOpen needs `i` (issues) in scope; blockedStatus also needs `s` (its status).
const blockedByOpen = `exists (
	select 1 from issue_relations r join issues b on b.id = r.from_id
	join statuses bs on bs.id = b.status_id
	where r.to_id = i.id and r.kind = 'blocks' and not bs.is_closed and b.deleted_at is null
)`
const blockedStatus = `lower(s.name) = 'blocked'`

// agingBug: an open bug older than its priority allows (urgent 1 day, high 7, normal 30, low never).
// Mirrored in ui/src/lib/aging.ts. Needs the statuses join as s.
const agingBug = `(i.type = 'bug' and not s.is_closed and i.created_at < now() - case i.priority
	when 0 then interval '1 day' when 1 then interval '7 days' when 2 then interval '30 days' end)`

const issueColumns = `
	i.id, i.app_id, coalesce(a.name, 'Inbox') as app_name,
	coalesce(a.color, '#64748b') as app_color, i.type, i.title, i.description, i.stopped, i.next_action,
	i.status_id, i.priority, i.labels, i.version, i.fixed_in, i.due_date::text as due_date,
	i.milestone_id, (select m.name from milestones m where m.id = i.milestone_id) as milestone_name,
	i.scope_id, (select sc.name from milestone_hill_scopes sc where sc.id = i.scope_id) as scope_name,
	i.parent_id, i.size, i.severity, i.environment, i.repeat, i.remind_at,
	i.created_at, i.updated_at, i.closed_at,
	(select count(*)::int from issues c where c.parent_id = i.id and c.deleted_at is null) as subtask_count,
	(select count(*)::int from issues c join statuses cs on cs.id = c.status_id
		where c.parent_id = i.id and cs.is_closed and c.deleted_at is null) as subtask_done,
	` + blockedByOpen + ` as is_blocked,
	(select count(*)::int from issue_events e where e.issue_id = i.id and e.kind = 'comment') as comment_count,
	(select count(*)::int from attachments f where f.issue_id = i.id) as attachment_count,
	(select u.name from users u where u.id = i.created_by) as created_by_name`

func issueDest(i *Issue) []any {
	return []any{&i.ID, &i.AppID, &i.AppName, &i.AppColor, &i.Type, &i.Title, &i.Description, &i.Stopped,
		&i.NextAction, &i.StatusID, &i.Priority, &i.Labels, &i.Version, &i.FixedIn, &i.DueDate,
		&i.MilestoneID, &i.MilestoneName, &i.ScopeID, &i.ScopeName, &i.ParentID, &i.Size, &i.Severity, &i.Environment, &i.Repeat,
		&i.RemindAt, &i.CreatedAt, &i.UpdatedAt, &i.ClosedAt, &i.SubtaskCount, &i.SubtaskDone, &i.IsBlocked,
		&i.CommentCount, &i.AttachmentCount, &i.CreatedByName}
}

func scanIssues(rows pgx.Rows) ([]Issue, error) {
	defer rows.Close()
	out := []Issue{}
	for rows.Next() {
		var i Issue
		if err := rows.Scan(issueDest(&i)...); err != nil {
			return nil, err
		}
		if i.Labels == nil {
			i.Labels = []string{}
		}
		out = append(out, i)
	}
	return out, rows.Err()
}

func (s *Server) queryIssues(ctx context.Context, sql string, args ...any) ([]Issue, error) {
	rows, err := s.db.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	return scanIssues(rows)
}

var tsWordRe = regexp.MustCompile(`[\p{L}\p{N}_]+`)

// prefixTsQuery: "safari crash" → "safari:* & crash:*"; "" without words.
func prefixTsQuery(q string) string {
	words := tsWordRe.FindAllString(strings.ToLower(q), -1)
	for i, w := range words {
		words[i] = w + ":*"
	}
	return strings.Join(words, " & ")
}

// notYetDue: a repeating issue further from its due date than its repeat's lead time.
const notYetDue = `coalesce(i.due_date > current_date +
	(array[2,7,14,30])[array_position(array['weekly','monthly','quarterly','yearly'], i.repeat)], false)`

var sortSQL = map[string]string{
	"id":        "i.id",
	"title":     "lower(i.title)",
	"app":       "lower(a.name)",
	"status":    "s.position",
	"priority":  "i.priority",
	"type":      "i.type",
	"milestone": "(select lower(m.name) from milestones m where m.id = i.milestone_id)",
	"size":      "array_position(array['xs', 's', 'm', 'l', 'xl'], i.size)",
	"updated":   "i.updated_at",
	"created":   "i.created_at",
}

func browsesOpen(f Filters) bool {
	return f.Status != "closed" && f.Q == "" && f.Parent == 0 && !f.Overdue && !f.DueWeek &&
		!(f.DateField == "due" && (f.DateFrom != "" || f.DateTo != ""))
}

var hashIDRe = regexp.MustCompile(`^#?(\d+)$`)

// listIssues returns one page, the total match count, and how many not-yet-due repeating issues match.
func (s *Server) listIssues(ctx context.Context, f Filters) ([]Issue, int, int, error) {
	b := &sqlb{}
	where := []string{"i.deleted_at is null"}
	if f.Inbox {
		where = append(where, "i.app_id is null")
	}
	if len(f.Apps) > 0 {
		lower := make([]string, len(f.Apps))
		for i, a := range f.Apps {
			lower[i] = strings.ToLower(a)
		}
		where = append(where, "lower(a.name) = any("+b.arg(lower)+"::text[])")
	}
	switch f.Status {
	case "open":
		where = append(where, "not s.is_closed")
	case "closed":
		where = append(where, "s.is_closed")
	case "all":
	default:
		ids := []int{}
		for _, p := range strings.Split(f.Status, ",") {
			if n, err := strconv.Atoi(p); err == nil {
				ids = append(ids, n)
			}
		}
		where = append(where, "i.status_id = any("+b.arg(ids)+"::int[])")
	}
	if len(f.Types) > 0 {
		where = append(where, "i.type = any("+b.arg(f.Types)+"::text[])")
	}
	if len(f.Priorities) > 0 {
		where = append(where, "i.priority = any("+b.arg(f.Priorities)+"::int[])")
	}
	if f.Label != "" {
		where = append(where, b.arg(f.Label)+" = any(i.labels)")
	}
	if f.Milestone == "none" {
		where = append(where, "i.milestone_id is null")
	} else if f.Milestone != "" {
		n, _ := strconv.Atoi(f.Milestone)
		where = append(where, "i.milestone_id = "+b.arg(n))
	}
	if len(f.Severities) > 0 {
		where = append(where, "i.severity = any("+b.arg(f.Severities)+"::text[])")
	}
	if len(f.Envs) > 0 {
		where = append(where, "i.environment = any("+b.arg(f.Envs)+"::text[])")
	}
	if f.Parent > 0 {
		where = append(where, "i.parent_id = "+b.arg(f.Parent))
	}
	if len(f.Sizes) > 0 {
		where = append(where, "i.size = any("+b.arg(f.Sizes)+"::text[])")
	}
	if f.Overdue {
		where = append(where, "i.due_date < current_date")
	}
	if f.DueWeek {
		where = append(where, "i.due_date between current_date and current_date + 7")
	}
	dateCol := map[string]string{"created": "i.created_at", "updated": "i.updated_at", "due": "i.due_date", "closed": "i.closed_at"}[f.DateField]
	if f.DateFrom != "" {
		where = append(where, dateCol+" >= "+b.arg(f.DateFrom)+"::date")
	}
	if f.DateTo != "" {
		// half-open upper bound includes the whole To day for timestamps
		where = append(where, dateCol+" < ("+b.arg(f.DateTo)+"::date + 1)")
	}
	if f.Blocked {
		where = append(where, "("+blockedStatus+" or "+blockedByOpen+")")
	}
	if f.Aging {
		where = append(where, agingBug)
	}
	query := ""
	if f.Q != "" {
		like := "%" + strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(f.Q) + "%"
		if m := hashIDRe.FindStringSubmatch(strings.TrimSpace(f.Q)); m != nil {
			id, _ := strconv.Atoi(m[1])
			where = append(where, "(i.id = "+b.arg(id)+" or i.title ilike "+b.arg(like)+")")
		} else if tsq := prefixTsQuery(f.Q); tsq != "" {
			query = "to_tsquery('english', " + b.arg(tsq) + ")"
			where = append(where, "(i.search @@ "+query+" or i.title ilike "+b.arg(like)+
				" or to_tsvector('english'::regconfig, i.stopped || ' ' || i.next_action) @@ "+query+
				" or exists (select 1 from issue_events e where e.issue_id = i.id and e.kind = 'comment'"+
				" and to_tsvector('english'::regconfig, e.body) @@ "+query+"))")
		} else {
			where = append(where, "i.title ilike "+b.arg(like))
		}
	}
	browsing := browsesOpen(f)
	base := and(where)
	cond := base
	if browsing && !f.Upcoming {
		cond = base + " and not " + notYetDue
	}
	dir := "desc"
	if f.Dir == "asc" {
		dir = "asc"
	}
	order := sortSQL[f.Sort] + " " + dir + ", i.id desc"
	if query != "" && f.Sort == "id" && f.Dir == "desc" {
		order = "ts_rank(i.search, " + query + ") desc, i.id desc"
	}
	from := " from issues i left join apps a on a.id = i.app_id join statuses s on s.id = i.status_id "
	limit := f.Limit
	if limit <= 0 {
		limit = pageSize
	}
	sql := "select " + issueColumns + from + " where " + cond + " order by " + order +
		fmt.Sprintf(" limit %d offset %d", limit, (f.Page-1)*limit)
	issues, err := s.queryIssues(ctx, sql, b.args...)
	if err != nil {
		return nil, 0, 0, err
	}
	var total, upcoming int
	if err := s.db.QueryRow(ctx, "select count(*)::int"+from+" where "+cond, b.args...).Scan(&total); err != nil {
		return nil, 0, 0, err
	}
	if browsing {
		if err := s.db.QueryRow(ctx, "select count(*)::int"+from+" where "+base+" and "+notYetDue, b.args...).Scan(&upcoming); err != nil {
			return nil, 0, 0, err
		}
	}
	return issues, total, upcoming, nil
}

func (s *Server) getIssue(ctx context.Context, id int) (*Issue, error) {
	list, err := s.queryIssues(ctx, "select "+issueColumns+
		" from issues i left join apps a on a.id = i.app_id where i.id = $1 and i.deleted_at is null", id)
	if err != nil || len(list) == 0 {
		return nil, err
	}
	return &list[0], nil
}

func (s *Server) inboxCount(ctx context.Context) (int, error) {
	var n int
	err := s.db.QueryRow(ctx, `select count(*)::int from issues i join statuses s on s.id = i.status_id
		where i.app_id is null and not s.is_closed and i.deleted_at is null`).Scan(&n)
	return n, err
}

type IssueEvent struct {
	ID        int       `json:"id"`
	Kind      string    `json:"kind"`
	Field     *string   `json:"field"`
	OldValue  *string   `json:"oldValue"`
	NewValue  *string   `json:"newValue"`
	Body      *string   `json:"body"`
	UserID    *int      `json:"userId"`
	UserName  *string   `json:"userName"`
	CreatedAt time.Time `json:"createdAt"`
}

func (s *Server) listEvents(ctx context.Context, issueID int) ([]IssueEvent, error) {
	rows, err := s.db.Query(ctx, `select e.id, e.kind, e.field, e.old_value, e.new_value, e.body, e.user_id, u.name, e.created_at
		from issue_events e left join users u on u.id = e.user_id
		where e.issue_id = $1 order by e.created_at, e.id`, issueID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (IssueEvent, error) {
		var e IssueEvent
		err := r.Scan(&e.ID, &e.Kind, &e.Field, &e.OldValue, &e.NewValue, &e.Body, &e.UserID, &e.UserName, &e.CreatedAt)
		return e, err
	})
}

var appColors = []string{"#3b82f6", "#22c55e", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316", "#64748b"}

func ensureApp(ctx context.Context, tx pgx.Tx, raw string) (int, error) {
	name := toAppName(raw)
	if name == "" {
		return 0, httpErr(400, "Invalid app name: %s", raw)
	}
	var n, id int
	if err := tx.QueryRow(ctx, "select count(*)::int from apps").Scan(&n); err != nil {
		return 0, err
	}
	err := tx.QueryRow(ctx, `insert into apps (name, color) values ($1, $2)
		on conflict ((lower(name))) do update set archived = false returning id`,
		name, appColors[n%len(appColors)]).Scan(&id)
	return id, err
}

const milestoneNameMax = 40

func truncRunes(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}

// ensureMilestone finds the app's milestone by name (any case), creating it if new.
func ensureMilestone(ctx context.Context, tx pgx.Tx, appID int, raw string) (int, error) {
	name := truncRunes(strings.TrimSpace(raw), milestoneNameMax)
	if name == "" {
		return 0, httpErr(400, "Milestone name is empty")
	}
	var id int
	err := tx.QueryRow(ctx, `insert into milestones (app_id, name) values ($1, $2)
		on conflict (app_id, (lower(name))) do update set name = milestones.name returning id`, appID, name).Scan(&id)
	return id, mapFKError(err)
}

// checkParent: subtasks are one level deep.
func checkParent(ctx context.Context, tx pgx.Tx, id int, parentID int) error {
	if parentID == id {
		return httpErr(400, "An issue can't be its own parent")
	}
	var pp *int
	err := tx.QueryRow(ctx, "select parent_id from issues where id = $1 and deleted_at is null for update", parentID).Scan(&pp)
	if isNoRows(err) {
		return httpErr(400, "Issue #%d not found", parentID)
	}
	if err != nil {
		return err
	}
	if pp != nil {
		return httpErr(400, "#%d is a subtask itself; subtasks can't have subtasks", parentID)
	}
	if id != 0 {
		var exists bool
		if err := tx.QueryRow(ctx, "select exists(select 1 from issues where parent_id = $1)", id).Scan(&exists); err != nil {
			return err
		}
		if exists {
			return httpErr(400, "#%d has subtasks, so it can't become a subtask", id)
		}
	}
	return nil
}

func nilIfEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func uniqueStrings(in []string) []string {
	out := []string{}
	for _, v := range in {
		if !slices.Contains(out, v) {
			out = append(out, v)
		}
	}
	return out
}

// createIssues makes one issue per (item, app) plus the item's subtasks under each.
// Copies of one item in several apps are related to each other.
func (s *Server) createIssues(ctx context.Context, items []NewIssue, userID int) (ids, subtaskIDs []int, err error) {
	ids, subtaskIDs = []int{}, []int{}
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var def int
		if err := tx.QueryRow(ctx, "select id from statuses order by is_default desc, position limit 1").Scan(&def); err != nil {
			return err
		}
		appIDs := map[string]int{}
		insert := func(appID *int, typ, title, desc string, prio *int, labels []string, ms *int, parent *int, size, due string, status *int) (int, error) {
			st := def
			if status != nil {
				st = *status
			}
			p := 2
			if prio != nil {
				p = *prio
			}
			var id int
			err := tx.QueryRow(ctx, `insert into issues (app_id, type, title, description, status_id, priority, labels,
				milestone_id, parent_id, size, due_date, created_by)
				values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::date, $12) returning id`,
				appID, typ, title, desc, st, p, labels, ms, parent, nilIfEmpty(size), nilIfEmpty(due), userID).Scan(&id)
			return id, err
		}
		for _, item := range items {
			if item.StatusID != nil {
				var ok bool
				if err := tx.QueryRow(ctx, "select exists(select 1 from statuses where id = $1)", *item.StatusID).Scan(&ok); err != nil {
					return err
				}
				if !ok {
					return httpErr(400, "Unknown status")
				}
			}
			if item.ParentID != nil {
				if err := checkParent(ctx, tx, 0, *item.ParentID); err != nil {
					return err
				}
			}
			names := item.Apps
			if len(names) == 0 {
				names = []string{""}
			}
			var copies []int
			for _, name := range names {
				var appID *int
				if name != "" {
					key := strings.ToLower(name)
					if _, ok := appIDs[key]; !ok {
						id, err := ensureApp(ctx, tx, name)
						if err != nil {
							return err
						}
						appIDs[key] = id
					}
					id := appIDs[key]
					appID = &id
				}
				// milestones belong to an app, so each app's copy gets that app's milestone
				var ms *int
				if item.Milestone != "" {
					if appID == nil {
						return httpErr(400, "Pick an app before a milestone: milestones belong to an app")
					}
					id, err := ensureMilestone(ctx, tx, *appID, item.Milestone)
					if err != nil {
						return err
					}
					ms = &id
				}
				typ := item.Type
				if typ == "" {
					typ = "bug"
					if appID == nil {
						typ = "task"
					}
				}
				id, err := insert(appID, typ, item.Title, item.Description, item.Priority, item.Labels, ms, item.ParentID, item.Size, item.DueDate, item.StatusID)
				if err != nil {
					return err
				}
				ids = append(ids, id)
				copies = append(copies, id)
				for _, sub := range item.Subtasks {
					st := sub.Type
					if st == "" {
						st = "task"
					}
					labels := uniqueStrings(append(append([]string{}, item.Labels...), sub.Labels...))
					parent := id
					cid, err := insert(appID, st, sub.Title, sub.Description, sub.Priority, labels, ms, &parent, sub.Size, sub.DueDate, nil)
					if err != nil {
						return err
					}
					subtaskIDs = append(subtaskIDs, cid)
				}
			}
			for n, from := range copies {
				for _, to := range copies[n+1:] {
					if _, err := tx.Exec(ctx, "insert into issue_relations (from_id, to_id, kind) values ($1, $2, 'relates')", from, to); err != nil {
						return err
					}
				}
			}
		}
		return nil
	})
	return ids, subtaskIDs, err
}

// ---------- updates ----------

type patchField struct {
	key, column, label string
	kind               string // text (kept as typed), str (trimmed, empty → null), int, labels
	allowed            []string
}

var patchFields = []patchField{
	{"title", "title", "title", "text", nil},
	{"description", "description", "description", "text", nil},
	{"stopped", "stopped", "where I stopped", "text", nil},
	{"nextAction", "next_action", "next action", "text", nil},
	{"appId", "app_id", "app", "int", nil},
	{"type", "type", "type", "str", issueTypes},
	{"statusId", "status_id", "status", "int", nil},
	{"priority", "priority", "priority", "int", []string{"0", "1", "2", "3"}},
	{"labels", "labels", "labels", "labels", nil},
	{"version", "version", "version", "str", nil},
	{"fixedIn", "fixed_in", "fixed in", "str", nil},
	{"dueDate", "due_date", "due", "str", nil},
	{"milestoneId", "milestone_id", "milestone", "int", nil},
	{"scopeId", "scope_id", "piece", "int", nil},
	{"parentId", "parent_id", "parent", "int", nil},
	{"size", "size", "size", "str", sizes},
	{"severity", "severity", "severity", "str", severities},
	{"environment", "environment", "environment", "str", environments},
	{"repeat", "repeat", "repeat", "str", repeats},
}

// IssueChange is a field change with raw values (ids, not names): what notifications react to.
type IssueChange struct {
	Field  string
	Before any
	After  any
}

// normalize turns a JSON-decoded patch value into its stored form (nil, string, int64, []string).
func normalize(f patchField, raw json.RawMessage) (any, error) {
	var v any
	if err := json.Unmarshal(raw, &v); err != nil {
		return nil, httpErr(400, "Invalid %s", f.label)
	}
	if v == nil {
		if f.kind == "text" {
			return nil, httpErr(400, "Invalid %s", f.label)
		}
		if f.kind == "labels" {
			return []string{}, nil
		}
		return nil, nil
	}
	switch f.kind {
	case "text":
		s, ok := v.(string)
		if !ok {
			return nil, httpErr(400, "Invalid %s", f.label)
		}
		if (f.key == "stopped" || f.key == "nextAction") && len([]rune(s)) > 20000 {
			return nil, httpErr(400, "%s must be text of at most 20,000 characters", f.label)
		}
		return s, nil
	case "str":
		s, ok := v.(string)
		if !ok {
			return nil, httpErr(400, "Invalid %s", f.label)
		}
		if s = strings.TrimSpace(s); s == "" {
			return nil, nil
		}
		if f.key == "dueDate" && filterDate(s) == "" {
			return nil, httpErr(400, "Invalid due date: %s", s)
		}
		return s, nil
	case "int":
		n, ok := v.(float64)
		if !ok {
			if s, isStr := v.(string); isStr && strings.TrimSpace(s) == "" {
				return nil, nil
			}
			return nil, httpErr(400, "Invalid %s", f.label)
		}
		if n != float64(int64(n)) || n < 0 || n > 2147483647 {
			return nil, httpErr(400, "Invalid %s", f.label)
		}
		return int64(n), nil
	case "labels":
		list, ok := v.([]any)
		if !ok {
			return nil, httpErr(400, "Invalid labels")
		}
		out := []string{}
		for _, l := range list {
			s, _ := l.(string)
			if s = strings.ToLower(strings.TrimSpace(s)); s != "" && !slices.Contains(out, s) {
				out = append(out, s)
			}
		}
		return out, nil
	}
	return v, nil
}

func same(a, b any) bool {
	ja, _ := json.Marshal(a)
	jb, _ := json.Marshal(b)
	return string(ja) == string(jb)
}

func display(ctx context.Context, tx pgx.Tx, key string, v any) (*string, error) {
	if v == nil {
		return nil, nil
	}
	if s, ok := v.(string); ok && s == "" {
		return nil, nil
	}
	lookup := func(sql string) (*string, error) {
		var name *string
		err := tx.QueryRow(ctx, sql, v).Scan(&name)
		if isNoRows(err) {
			return nil, nil
		}
		return name, err
	}
	str := func(s string) (*string, error) { return &s, nil }
	switch key {
	case "statusId":
		return lookup("select name from statuses where id = $1")
	case "appId":
		return lookup("select name from apps where id = $1")
	case "milestoneId":
		return lookup("select name from milestones where id = $1")
	case "scopeId":
		return lookup("select name from milestone_hill_scopes where id = $1")
	case "parentId":
		return str(fmt.Sprintf("#%v", v))
	case "size":
		return str(strings.ToUpper(fmt.Sprint(v)))
	case "priority":
		p := int(v.(int64))
		if p >= 0 && p < len(priorityName) {
			return str(priorityName[p])
		}
		return str(fmt.Sprint(v))
	case "labels":
		l := v.([]string)
		if len(l) == 0 {
			return nil, nil
		}
		return str(strings.Join(l, ", "))
	case "description":
		return nil, nil
	}
	return str(fmt.Sprint(v))
}

func ptrVal[T any](p *T) any {
	if p == nil {
		return nil
	}
	return *p
}

func intPtrVal(p *int) any {
	if p == nil {
		return nil
	}
	return int64(*p)
}

// updateIssue applies a patch (keys present in the JSON object). Returns the changes made,
// or nil changes and found=false if the issue doesn't exist.
func (s *Server) updateIssue(ctx context.Context, id int, patch map[string]json.RawMessage, userID int) ([]IssueChange, bool, error) {
	var changes []IssueChange
	found := false
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var (
			title, description, stopped, nextAction, typ string
			appID, milestoneID, scopeID, parentID        *int
			statusID, priority                           int
			labels                                       []string
			version, fixedIn, due, size, sev, env, rep   *string
		)
		err := tx.QueryRow(ctx, `select title, description, stopped, next_action, app_id, type, status_id, priority, labels,
			version, fixed_in, due_date::text, milestone_id, scope_id, parent_id, size, severity, environment, repeat
			from issues where id = $1 and deleted_at is null for update`, id).Scan(
			&title, &description, &stopped, &nextAction, &appID, &typ, &statusID, &priority, &labels,
			&version, &fixedIn, &due, &milestoneID, &scopeID, &parentID, &size, &sev, &env, &rep)
		if isNoRows(err) {
			return nil
		}
		if err != nil {
			return err
		}
		found = true
		if labels == nil {
			labels = []string{}
		}
		cur := map[string]any{
			"title": title, "description": description, "stopped": stopped, "nextAction": nextAction,
			"appId": intPtrVal(appID), "type": typ, "statusId": int64(statusID), "priority": int64(priority),
			"labels": labels, "version": ptrVal(version), "fixedIn": ptrVal(fixedIn), "dueDate": ptrVal(due),
			"milestoneId": intPtrVal(milestoneID), "scopeId": intPtrVal(scopeID), "parentId": intPtrVal(parentID),
			"size": ptrVal(size), "severity": ptrVal(sev), "environment": ptrVal(env), "repeat": ptrVal(rep),
		}
		patch, err = planningPatch(ctx, tx, patch, cur)
		if err != nil {
			return err
		}
		b := &sqlb{}
		var sets []string
		type event struct {
			field    string
			old, new *string
		}
		var events []event
		for _, f := range patchFields {
			raw, present := patch[f.key]
			if !present {
				continue
			}
			next, err := normalize(f, raw)
			if err != nil {
				return err
			}
			if f.key == "title" && strings.TrimSpace(fmt.Sprint(next)) == "" {
				continue
			}
			if same(cur[f.key], next) {
				continue
			}
			if next != nil && f.allowed != nil && !slices.Contains(f.allowed, fmt.Sprint(next)) {
				return httpErr(400, "Invalid %s: %v", f.label, next)
			}
			if f.key == "parentId" && next != nil {
				if err := checkParent(ctx, tx, id, int(next.(int64))); err != nil {
					return err
				}
			}
			cast := ""
			if f.key == "dueDate" {
				cast = "::date"
			}
			sets = append(sets, f.column+" = "+b.arg(next)+cast)
			changes = append(changes, IssueChange{Field: f.key, Before: cur[f.key], After: next})
			oldV, err := display(ctx, tx, f.key, cur[f.key])
			if err != nil {
				return err
			}
			newV, err := display(ctx, tx, f.key, next)
			if err != nil {
				return err
			}
			events = append(events, event{f.label, oldV, newV})
		}
		if len(events) == 0 {
			return nil
		}
		if _, err := tx.Exec(ctx, "update issues set "+strings.Join(sets, ", ")+", updated_at = now() where id = "+b.arg(id), b.args...); err != nil {
			return mapFKError(err)
		}
		for _, e := range events {
			if _, err := tx.Exec(ctx, `insert into issue_events (issue_id, user_id, kind, field, old_value, new_value)
				values ($1, $2, 'change', $3, $4, $5)`, id, userID, e.field, e.old, e.new); err != nil {
				return err
			}
		}
		if _, ok := patch["statusId"]; ok && slices.ContainsFunc(changes, func(c IssueChange) bool { return c.Field == "statusId" }) {
			if err := syncClosedAt(ctx, tx, []int{id}); err != nil {
				return err
			}
			if err := spawnRepeat(ctx, tx, id, userID); err != nil {
				return err
			}
		}
		return nil
	})
	return changes, found, err
}

// planningPatch keeps app → milestone → piece consistent: a milestone must belong to the issue's app
// and a piece to its milestone. Moving the issue to another app drops its milestone, and changing the
// milestone drops its piece, unless the patch sets them too. Returns a copy of the patch.
func planningPatch(ctx context.Context, tx pgx.Tx, patch map[string]json.RawMessage, cur map[string]any) (map[string]json.RawMessage, error) {
	out := make(map[string]json.RawMessage, len(patch)+2)
	for k, v := range patch {
		out[k] = v
	}
	value := func(key string) (any, error) {
		raw, ok := out[key]
		if !ok {
			return cur[key], nil
		}
		f := patchFields[slices.IndexFunc(patchFields, func(f patchField) bool { return f.key == key })]
		return normalize(f, raw)
	}
	app, err := value("appId")
	if err != nil {
		return nil, err
	}
	appChanged := !same(app, cur["appId"])
	if _, set := out["milestoneId"]; !set && appChanged && cur["milestoneId"] != nil {
		out["milestoneId"] = json.RawMessage("null")
	}
	ms, err := value("milestoneId")
	if err != nil {
		return nil, err
	}
	msChanged := !same(ms, cur["milestoneId"])
	if ms != nil && (msChanged || appChanged) {
		if app == nil {
			return nil, httpErr(400, "Pick an app before a milestone: milestones belong to an app")
		}
		var msApp int
		err := tx.QueryRow(ctx, "select app_id from milestones where id = $1", ms).Scan(&msApp)
		if isNoRows(err) {
			return nil, httpErr(400, "That milestone no longer exists")
		}
		if err != nil {
			return nil, err
		}
		if int64(msApp) != app.(int64) {
			return nil, httpErr(400, "That milestone belongs to another app")
		}
	}
	if _, set := out["scopeId"]; !set && msChanged && cur["scopeId"] != nil {
		out["scopeId"] = json.RawMessage("null")
	}
	scope, err := value("scopeId")
	if err != nil {
		return nil, err
	}
	if scope != nil && (msChanged || !same(scope, cur["scopeId"])) {
		if ms == nil {
			return nil, httpErr(400, "Pick a milestone before a piece of work")
		}
		var scopeMs int
		err := tx.QueryRow(ctx, "select milestone_id from milestone_hill_scopes where id = $1", scope).Scan(&scopeMs)
		if isNoRows(err) {
			return nil, httpErr(400, "That piece of work no longer exists")
		}
		if err != nil {
			return nil, err
		}
		if int64(scopeMs) != ms.(int64) {
			return nil, httpErr(400, "That piece of work belongs to another milestone")
		}
	}
	return out, nil
}

// mapFKError turns a foreign-key violation (unknown status/app/milestone id) into a 400.
func mapFKError(err error) error {
	if err != nil && strings.Contains(err.Error(), "SQLSTATE 23503") {
		return httpErr(400, "That status, app, milestone or parent no longer exists")
	}
	return err
}

// spawnRepeat: a repeating issue that was just closed hands its repeat on to a fresh copy,
// due one interval after the old due date (or today), skipping intervals already past.
func spawnRepeat(ctx context.Context, tx pgx.Tx, id, userID int) error {
	var rep string
	err := tx.QueryRow(ctx, `select i.repeat from issues i join statuses s on s.id = i.status_id
		where i.id = $1 and s.is_closed and i.repeat is not null`, id).Scan(&rep)
	if isNoRows(err) {
		return nil
	}
	if err != nil {
		return err
	}
	step := repeatInterval[rep]
	var def, next int
	if err := tx.QueryRow(ctx, "select id from statuses order by is_default desc, position limit 1").Scan(&def); err != nil {
		return err
	}
	err = tx.QueryRow(ctx, `insert into issues (app_id, type, title, description, status_id, priority, labels, size,
			severity, environment, parent_id, repeat, due_date, created_by)
		select app_id, type, title, description, $2, priority, labels, size,
			severity, environment, parent_id, repeat,
			(select max(d)::date from generate_series(
				coalesce(due_date, current_date) + $3::interval,
				greatest(coalesce(due_date, current_date), current_date) + $3::interval,
				$3::interval) d),
			$4
		from issues where id = $1 returning id`, id, def, step, userID).Scan(&next)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, "update issues set repeat = null where id = $1", id); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `insert into issue_events (issue_id, user_id, kind, field, old_value, new_value) values
		($1, $3, 'change', 'repeat', $4, $5), ($2, $3, 'change', 'repeat', null, $6)`,
		id, next, userID, rep, fmt.Sprintf("next is #%d", next), fmt.Sprintf("%s, after #%d", rep, id))
	return err
}

func syncClosedAt(ctx context.Context, tx pgx.Tx, ids []int) error {
	if _, err := tx.Exec(ctx, `update issues i
		set closed_at = case when s.is_closed then coalesce(i.closed_at, now()) else null end
		from statuses s where s.id = i.status_id and i.id = any($1::int[])`, ids); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `delete from today_issues t using issues i, statuses s
		where t.issue_id = i.id and i.status_id = s.id and s.is_closed and i.id = any($1::int[])`, ids)
	return err
}

// lockIssue locks the live issue so a concurrent move to Trash cannot lose related records.
func lockIssue(ctx context.Context, tx pgx.Tx, id int) error {
	var x int
	err := tx.QueryRow(ctx, "select id from issues where id = $1 and deleted_at is null for update", id).Scan(&x)
	if isNoRows(err) {
		return httpErr(404, "Issue not found")
	}
	return err
}

func logChange(ctx context.Context, tx pgx.Tx, issueID, userID int, field string, oldV, newV *string) error {
	if _, err := tx.Exec(ctx, `insert into issue_events (issue_id, user_id, kind, field, old_value, new_value)
		values ($1, $2, 'change', $3, $4, $5)`, issueID, userID, field, oldV, newV); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, "update issues set updated_at = now() where id = $1", issueID)
	return err
}

func sp(s string) *string { return &s }

// ---------- attachments ----------

type Attachment struct {
	ID        int       `json:"id"`
	Filename  string    `json:"filename"`
	Mime      string    `json:"mime"`
	Size      int       `json:"size"`
	CreatedAt time.Time `json:"createdAt"`
}

func (s *Server) listAttachments(ctx context.Context, issueID int) ([]Attachment, error) {
	rows, err := s.db.Query(ctx, `select id, filename, mime, size, created_at from attachments
		where issue_id = $1 order by created_at, id`, issueID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Attachment])
}

type storedFile struct {
	Key, Filename, Mime string
	Size                int
}

func (s *Server) getAttachment(ctx context.Context, id int) (*storedFile, error) {
	var f storedFile
	err := s.db.QueryRow(ctx, `select f.key, f.filename, f.mime, f.size from attachments f
		join issues i on i.id = f.issue_id where f.id = $1 and i.deleted_at is null`, id).Scan(&f.Key, &f.Filename, &f.Mime, &f.Size)
	if isNoRows(err) {
		return nil, nil
	}
	return &f, err
}

func (s *Server) addAttachments(ctx context.Context, issueID int, files []storedFile, userID int) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockIssue(ctx, tx, issueID); err != nil {
			return err
		}
		for _, f := range files {
			if _, err := tx.Exec(ctx, "insert into attachments (issue_id, filename, mime, size, key) values ($1, $2, $3, $4, $5)",
				issueID, f.Filename, f.Mime, f.Size, f.Key); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `insert into issue_events (issue_id, user_id, kind, field, new_value)
				values ($1, $2, 'change', 'attachment', $3)`, issueID, userID, f.Filename); err != nil {
				return err
			}
		}
		_, err := tx.Exec(ctx, "update issues set updated_at = now() where id = $1", issueID)
		return err
	})
}

func (s *Server) deleteAttachment(ctx context.Context, issueID, id, userID int) error {
	var key string
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockIssue(ctx, tx, issueID); err != nil {
			return err
		}
		var filename string
		err := tx.QueryRow(ctx, "delete from attachments where id = $1 and issue_id = $2 returning key, filename", id, issueID).Scan(&key, &filename)
		if isNoRows(err) {
			return nil
		}
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `insert into issue_events (issue_id, user_id, kind, field, old_value)
			values ($1, $2, 'change', 'attachment', $3)`, issueID, userID, filename)
		return err
	})
	if err == nil && key != "" {
		s.s3.deleteObjects(ctx, []string{key})
	}
	return err
}

// ---------- comments ----------

func (s *Server) addComment(ctx context.Context, issueID int, body string, userID int) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockIssue(ctx, tx, issueID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "insert into issue_events (issue_id, user_id, kind, body) values ($1, $2, 'comment', $3)", issueID, userID, body); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, "update issues set updated_at = now() where id = $1", issueID)
		return err
	})
}

// deleteComment: authors can delete their own comments; admins can delete any.
func (s *Server) deleteComment(ctx context.Context, issueID, eventID int, u *User) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockIssue(ctx, tx, issueID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `delete from issue_events where id = $1 and issue_id = $2 and kind = 'comment'
			and ($3 or user_id = $4)`, eventID, issueID, u.Role == "admin", u.ID)
		return err
	})
}

func (s *Server) listLabels(ctx context.Context) ([]string, error) {
	rows, err := s.db.Query(ctx, "select distinct unnest(labels) as label from issues where deleted_at is null order by 1")
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// ---------- reminders ----------

func (s *Server) setReminder(ctx context.Context, id int, at *time.Time, userID int) error {
	var uid *int
	if at != nil {
		uid = &userID
	}
	_, err := s.db.Exec(ctx, "update issues set remind_at = $1, remind_user_id = $2 where id = $3 and deleted_at is null", at, uid, id)
	return err
}

type dueReminder struct {
	ID     int
	Title  string
	UserID *int
}

// takeDueReminders claims every due reminder (clearing it, so it is sent once).
func (s *Server) takeDueReminders(ctx context.Context) ([]dueReminder, error) {
	rows, err := s.db.Query(ctx, `update issues i set remind_at = null, remind_user_id = null
		from (select id, remind_user_id from issues where remind_at <= now() and deleted_at is null for update skip locked) due
		where i.id = due.id returning i.id, i.title, due.remind_user_id`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[dueReminder])
}

// ---------- subtasks, links, relations ----------

type IssueRef struct {
	ID       int    `json:"id"`
	Title    string `json:"title"`
	StatusID int    `json:"statusId"`
	IsClosed bool   `json:"isClosed"`
}

func (s *Server) getIssueRef(ctx context.Context, id int) (*IssueRef, error) {
	var r IssueRef
	err := s.db.QueryRow(ctx, `select i.id, i.title, i.status_id, s.is_closed
		from issues i join statuses s on s.id = i.status_id where i.id = $1 and i.deleted_at is null`, id).Scan(&r.ID, &r.Title, &r.StatusID, &r.IsClosed)
	if isNoRows(err) {
		return nil, nil
	}
	return &r, err
}

func (s *Server) listSubtasks(ctx context.Context, parentID int) ([]IssueRef, error) {
	rows, err := s.db.Query(ctx, `select i.id, i.title, i.status_id, s.is_closed
		from issues i join statuses s on s.id = i.status_id
		where i.parent_id = $1 and i.deleted_at is null order by s.is_closed, s.position, i.id`, parentID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[IssueRef])
}

type IssueLink struct {
	ID    int     `json:"id"`
	URL   string  `json:"url"`
	Title *string `json:"title"`
}

func (s *Server) listLinks(ctx context.Context, issueID int) ([]IssueLink, error) {
	rows, err := s.db.Query(ctx, "select id, url, title from issue_links where issue_id = $1 order by id", issueID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[IssueLink])
}

func (s *Server) addLink(ctx context.Context, issueID int, url string, title *string, userID int) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockIssue(ctx, tx, issueID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "insert into issue_links (issue_id, url, title) values ($1, $2, $3)", issueID, url, title); err != nil {
			return err
		}
		label := url
		if title != nil {
			label = *title
		}
		return logChange(ctx, tx, issueID, userID, "link", nil, &label)
	})
}

func (s *Server) deleteLink(ctx context.Context, issueID, linkID, userID int) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockIssue(ctx, tx, issueID); err != nil {
			return err
		}
		var url string
		var title *string
		err := tx.QueryRow(ctx, "delete from issue_links where id = $1 and issue_id = $2 returning url, title", linkID, issueID).Scan(&url, &title)
		if isNoRows(err) {
			return nil
		}
		if err != nil {
			return err
		}
		label := url
		if title != nil && *title != "" {
			label = *title
		}
		return logChange(ctx, tx, issueID, userID, "link", &label, nil)
	})
}

var relationLabel = map[string]string{
	"relates": "related to", "blocks": "blocks", "blocked_by": "blocked by",
	"duplicates": "duplicates", "duplicated_by": "duplicated by",
}

var inverseRelation = map[string]string{
	"relates": "relates", "blocks": "blocked_by", "blocked_by": "blocks",
	"duplicates": "duplicated_by", "duplicated_by": "duplicates",
}

type Relation struct {
	ID          int    `json:"id"`
	Kind        string `json:"kind"`
	OtherID     int    `json:"otherId"`
	OtherTitle  string `json:"otherTitle"`
	OtherClosed bool   `json:"otherClosed"`
}

// listRelations phrases relations from this issue's side ("blocked by #12").
func (s *Server) listRelations(ctx context.Context, id int) ([]Relation, error) {
	rows, err := s.db.Query(ctx, `select r.id,
			case when r.kind = 'relates' or r.from_id = $1 then r.kind
				when r.kind = 'blocks' then 'blocked_by' else 'duplicated_by' end as kind,
			o.id, o.title, s.is_closed
		from issue_relations r
		join issues o on o.id = case when r.from_id = $1 then r.to_id else r.from_id end
		join statuses s on s.id = o.status_id
		where (r.from_id = $1 or r.to_id = $1) and o.deleted_at is null
		order by r.kind, o.id`, id)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Relation])
}

func lockBoth(ctx context.Context, tx pgx.Tx, a, b int) error {
	var n int
	rows, err := tx.Query(ctx, "select id from issues where id = any($1::int[]) and deleted_at is null order by id for update", []int{a, b})
	if err != nil {
		return err
	}
	for rows.Next() {
		n++
	}
	rows.Close()
	if n != 2 {
		return httpErr(404, "Issue not found")
	}
	return rows.Err()
}

// addRelation: addRelation(5, "blocked_by", 3) stores "3 blocks 5". Logged on both issues.
func (s *Server) addRelation(ctx context.Context, id int, kind string, otherID, userID int) error {
	if _, ok := inverseRelation[kind]; !ok {
		return httpErr(400, "Unknown relation: %s", kind)
	}
	if id == otherID {
		return httpErr(400, "An issue can't be related to itself")
	}
	if !validID(otherID) {
		return httpErr(404, "Issue not found")
	}
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockBoth(ctx, tx, id, otherID); err != nil {
			return err
		}
		from, to, stored := id, otherID, kind
		if kind == "blocked_by" {
			from, to, stored = otherID, id, "blocks"
		} else if kind == "duplicated_by" {
			from, to, stored = otherID, id, "duplicates"
		}
		if stored == "relates" {
			var exists bool
			if err := tx.QueryRow(ctx, `select exists(select 1 from issue_relations where kind = 'relates'
				and ((from_id = $1 and to_id = $2) or (from_id = $2 and to_id = $1)))`, id, otherID).Scan(&exists); err != nil {
				return err
			}
			if exists {
				return nil
			}
		}
		tag, err := tx.Exec(ctx, "insert into issue_relations (from_id, to_id, kind) values ($1, $2, $3) on conflict do nothing", from, to, stored)
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		if err := logChange(ctx, tx, id, userID, "relation", nil, sp(fmt.Sprintf("%s #%d", relationLabel[kind], otherID))); err != nil {
			return err
		}
		return logChange(ctx, tx, otherID, userID, "relation", nil, sp(fmt.Sprintf("%s #%d", relationLabel[inverseRelation[kind]], id)))
	})
}

func (s *Server) deleteRelation(ctx context.Context, id, relationID, userID int) error {
	rels, err := s.listRelations(ctx, id)
	if err != nil {
		return err
	}
	idx := slices.IndexFunc(rels, func(r Relation) bool { return r.ID == relationID })
	if idx < 0 {
		return nil
	}
	rel := rels[idx]
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockBoth(ctx, tx, id, rel.OtherID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "delete from issue_relations where id = $1", relationID); err != nil {
			return err
		}
		if err := logChange(ctx, tx, id, userID, "relation", sp(fmt.Sprintf("%s #%d", relationLabel[rel.Kind], rel.OtherID)), nil); err != nil {
			return err
		}
		return logChange(ctx, tx, rel.OtherID, userID, "relation", sp(fmt.Sprintf("%s #%d", relationLabel[inverseRelation[rel.Kind]], id)), nil)
	})
}

// ---------- duplicate hints ----------

var stopwords = func() map[string]bool {
	m := map[string]bool{}
	for _, w := range strings.Fields("the and for with when not does from into this that are was has have should can cant wont dont after before on in of to is it a an add fix bug issue error page") {
		m[w] = true
	}
	return m
}()

var titleWordRe = regexp.MustCompile(`[a-z0-9]{3,}`)

func titleWords(title string) []string {
	var out []string
	for _, w := range titleWordRe.FindAllString(strings.ToLower(title), -1) {
		if !stopwords[w] && !slices.Contains(out, w) {
			out = append(out, w)
		}
	}
	return out
}

type SimilarIssue struct {
	ID         int    `json:"id"`
	Title      string `json:"title"`
	StatusName string `json:"statusName"`
}

// similarIssues: open issues sharing most meaningful title words (≥2 and ≥ half). Best 3.
func (s *Server) similarIssues(ctx context.Context, title string) ([]SimilarIssue, error) {
	words := titleWords(title)
	if len(words) < 2 {
		return []SimilarIssue{}, nil
	}
	patterns := make([]string, len(words))
	for i, w := range words {
		patterns[i] = "%" + w + "%"
	}
	rows, err := s.db.Query(ctx, `select i.id, i.title, s.name from issues i join statuses s on s.id = i.status_id
		where i.deleted_at is null and not s.is_closed and i.title ilike any($1::text[])
		order by i.updated_at desc limit 300`, patterns)
	if err != nil {
		return nil, err
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[SimilarIssue])
	if err != nil {
		return nil, err
	}
	need := max(2, (len(words)+1)/2)
	type scored struct {
		r      SimilarIssue
		shared int
	}
	var hits []scored
	for _, r := range list {
		theirs := titleWords(r.Title)
		n := 0
		for _, w := range words {
			if slices.Contains(theirs, w) {
				n++
			}
		}
		if n >= need {
			hits = append(hits, scored{r, n})
		}
	}
	slices.SortStableFunc(hits, func(a, b scored) int { return b.shared - a.shared })
	out := []SimilarIssue{}
	for i := 0; i < len(hits) && i < 3; i++ {
		out = append(out, hits[i].r)
	}
	return out, nil
}
