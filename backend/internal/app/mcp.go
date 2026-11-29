package app

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"maps"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// MCP over "streamable HTTP", stateless: each POST is one JSON-RPC message answered with JSON.
//   claude mcp add --transport http bugs https://<host>/api/mcp --header "Authorization: Bearer <token>"

var mcpVersions = []string{"2025-11-25", "2025-06-18", "2025-03-26"}

const mcpInstructions = `This is the user's own bug tracker. Issues are referred to as #123.
When asked about an issue, call get_issue first: it returns the description, comments, history and attachments (screenshots as images, logs as text).
After fixing something, offer to add_comment with the root cause and fix, or close_issue with that comment.`

type mcpContent map[string]any

func mcpText(t string) []mcpContent { return []mcpContent{{"type": "text", "text": t}} }

type mcpCtx struct {
	user   *User
	origin string
}

type mcpTool struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
	run         func(s *Server, ctx context.Context, args map[string]any, c mcpCtx) ([]mcpContent, error)
}

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  *string         `json:"method,omitempty"`
	Params  map[string]any  `json:"params,omitempty"`
}

func rpcReply(id json.RawMessage, result any) map[string]any {
	return map[string]any{"jsonrpc": "2.0", "id": id, "result": result}
}

func rpcFail(id json.RawMessage, code int, message string) map[string]any {
	if id == nil {
		id = json.RawMessage("null")
	}
	return map[string]any{"jsonrpc": "2.0", "id": id, "error": map[string]any{"code": code, "message": message}}
}

func (s *Server) handleMCP(w http.ResponseWriter, r *http.Request) error {
	var raw json.RawMessage
	if err := readJSON(r, &raw); err != nil {
		writeJSON(w, 400, rpcFail(nil, -32700, "Parse error"))
		return nil
	}
	c := mcpCtx{userFrom(r), s.origin(r)}
	isRequest := func(m rpcRequest) bool { return m.Method != nil && m.ID != nil }
	if strings.HasPrefix(strings.TrimSpace(string(raw)), "[") {
		var batch []rpcRequest
		if json.Unmarshal(raw, &batch) != nil {
			writeJSON(w, 400, rpcFail(nil, -32700, "Parse error"))
			return nil
		}
		var out []any
		for _, m := range batch {
			if isRequest(m) {
				out = append(out, s.mcpHandle(r.Context(), m, c))
			}
		}
		if len(out) == 0 {
			w.WriteHeader(202)
			return nil
		}
		writeJSON(w, 200, out)
		return nil
	}
	var m rpcRequest
	if json.Unmarshal(raw, &m) != nil {
		writeJSON(w, 400, rpcFail(nil, -32700, "Parse error"))
		return nil
	}
	if !isRequest(m) {
		w.WriteHeader(202)
		return nil
	}
	writeJSON(w, 200, s.mcpHandle(r.Context(), m, c))
	return nil
}

func (s *Server) mcpHandle(ctx context.Context, m rpcRequest, c mcpCtx) any {
	if m.Params == nil {
		m.Params = map[string]any{}
	}
	switch *m.Method {
	case "initialize":
		asked, _ := m.Params["protocolVersion"].(string)
		v := mcpVersions[0]
		if slices.Contains(mcpVersions, asked) {
			v = asked
		}
		return rpcReply(m.ID, map[string]any{
			"protocolVersion": v,
			"capabilities":    map[string]any{"tools": map[string]any{"listChanged": false}},
			"serverInfo":      map[string]any{"name": "bugs", "version": "2.0.0"},
			"instructions":    mcpInstructions,
		})
	case "ping":
		return rpcReply(m.ID, map[string]any{})
	case "tools/list":
		return rpcReply(m.ID, map[string]any{"tools": mcpTools})
	case "tools/call":
		name, _ := m.Params["name"].(string)
		idx := slices.IndexFunc(mcpTools, func(t mcpTool) bool { return t.Name == name })
		if idx < 0 {
			return rpcFail(m.ID, -32602, "Unknown tool: "+name)
		}
		args, _ := m.Params["arguments"].(map[string]any)
		if args == nil {
			args = map[string]any{}
		}
		content, err := mcpTools[idx].run(s, ctx, args, c)
		if err != nil {
			// bad input or a missing issue is a tool result the model can react to, not a protocol error
			var he *HTTPError
			if errors.As(err, &he) {
				return rpcReply(m.ID, map[string]any{"content": mcpText(he.Msg), "isError": true})
			}
			log.Printf("mcp %s: %v", name, err)
			return rpcReply(m.ID, map[string]any{"content": mcpText("Failed: " + err.Error()), "isError": true})
		}
		return rpcReply(m.ID, map[string]any{"content": content})
	}
	return rpcFail(m.ID, -32601, "Method not found: "+*m.Method)
}

// ---------- argument helpers ----------

func argStr(args map[string]any, k string) string {
	v, _ := args[k].(string)
	return strings.TrimSpace(v)
}

func argLabels(v any) []string {
	switch t := v.(type) {
	case []any:
		out := []string{}
		for _, x := range t {
			out = append(out, fmt.Sprint(x))
		}
		return out
	case string:
		return strings.Split(t, ",")
	}
	return nil
}

func argPriority(v any) (*int, error) {
	if v == nil || v == "" {
		return nil, nil
	}
	str := strings.TrimPrefix(strings.ToLower(fmt.Sprint(v)), "p")
	n := -1
	if len(str) == 1 && str[0] >= '0' && str[0] <= '9' {
		n = int(str[0] - '0')
	} else {
		for i, name := range priorityName {
			if strings.ToLower(name) == str {
				n = i
			}
		}
	}
	if n < 0 || n > 3 {
		return nil, httpErr(400, "Unknown priority: %v (use 0-3 or urgent/high/normal/low)", v)
	}
	return &n, nil
}

func argIssueID(args map[string]any) (int, error) {
	id, err := strconv.Atoi(strings.TrimPrefix(fmt.Sprint(args["id"]), "#"))
	if err != nil || !validID(id) {
		if f, ok := args["id"].(float64); ok && validID(int(f)) && f == float64(int(f)) {
			return int(f), nil
		}
		return 0, httpErr(400, "Pass the issue number as id, e.g. 123")
	}
	return id, nil
}

func (s *Server) statusByName(ctx context.Context, name string) (*Status, error) {
	statuses, err := s.listStatuses(ctx)
	if err != nil {
		return nil, err
	}
	var names []string
	for _, st := range statuses {
		if strings.EqualFold(st.Name, strings.TrimSpace(name)) {
			return &st, nil
		}
		names = append(names, st.Name)
	}
	return nil, httpErr(400, "Unknown status %q. Statuses: %s", name, strings.Join(names, ", "))
}

func (s *Server) requireIssue(ctx context.Context, id int) (*Issue, error) {
	i, err := s.getIssue(ctx, id)
	if err != nil {
		return nil, err
	}
	if i == nil {
		return nil, httpErr(404, "Issue #%d not found", id)
	}
	return i, nil
}

func stamp(t time.Time) string { return t.UTC().Format("2006-01-02 15:04") }

func rawPatch(m map[string]any) map[string]json.RawMessage {
	out := map[string]json.RawMessage{}
	for k, v := range m {
		js, _ := json.Marshal(v)
		out[k] = js
	}
	return out
}

func fileSize(n int) string {
	switch {
	case n < 1024:
		return fmt.Sprintf("%d B", n)
	case n < 1024*1024:
		return fmt.Sprintf("%.0f KB", float64(n)/1024)
	}
	return fmt.Sprintf("%.1f MB", float64(n)/1024/1024)
}

func summaryLine(i Issue, statusName string) string {
	var extra []string
	if i.DueDate != nil {
		extra = append(extra, "due "+*i.DueDate)
	}
	if i.IsBlocked {
		extra = append(extra, "blocked")
	}
	if i.NextAction != "" {
		extra = append(extra, "next: "+short(strings.Join(strings.Fields(i.NextAction), " "), 160))
	}
	if i.Severity != nil {
		extra = append(extra, *i.Severity)
	}
	if i.Environment != nil {
		extra = append(extra, *i.Environment)
	}
	if len(i.Labels) > 0 {
		extra = append(extra, "+"+strings.Join(i.Labels, " +"))
	}
	if i.MilestoneName != nil {
		extra = append(extra, "^"+*i.MilestoneName)
	}
	if i.AttachmentCount > 0 {
		extra = append(extra, plural(i.AttachmentCount, "attachment"))
	}
	if i.CommentCount > 0 {
		extra = append(extra, plural(i.CommentCount, "comment"))
	}
	line := fmt.Sprintf("#%d [%s · P%d · %s] @%s — %s", i.ID, i.Type, i.Priority, statusName, i.AppName, i.Title)
	if len(extra) > 0 {
		line += " (" + strings.Join(extra, ", ") + ")"
	}
	return line
}

var (
	imageTypes = []string{"image/png", "image/jpeg", "image/gif", "image/webp"}
	textExtRe  = regexp.MustCompile(`(?i)\.(txt|log|md|csv|tsv|json|ndjson|ya?ml|xml|har|html?|css|js|mjs|ts|tsx|jsx|svelte|py|rb|go|rs|java|kt|swift|sql|sh|env|ini|toml|conf|diff|patch|svg|trace|stack)$`)
	textMimeRe = regexp.MustCompile(`json|xml|yaml|javascript|svg`)
)

const (
	maxImageBytes = 3.5 * 1024 * 1024
	maxImages     = 10
	maxTextChars  = 100_000
)

func isTextFile(mime, name string) bool {
	return strings.HasPrefix(mime, "text/") || textMimeRe.MatchString(mime) || textExtRe.MatchString(name)
}

// ---------- tools ----------

var mcpTools []mcpTool

func init() {
	typeEnum := map[string]any{"type": "string", "enum": issueTypes}
	mcpTools = []mcpTool{
		{
			Name:        "list_issues",
			Description: "Search or list issues in the bug tracker. Defaults to open issues, most recently updated first. Use get_issue for full details of one issue.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{
				"query":     map[string]any{"type": "string", "description": `Full-text search over title, description, resume notes and comments, or "#123"`},
				"app":       map[string]any{"type": "string", "description": `App name, e.g. "shop"`},
				"status":    map[string]any{"type": "string", "description": `"open" (default), "closed", "all", or a status name like "In Progress"`},
				"type":      typeEnum,
				"priority":  map[string]any{"type": "string", "description": "Only this priority: 0-3 or urgent/high/normal/low"},
				"label":     map[string]any{"type": "string"},
				"milestone": map[string]any{"type": "string", "description": "Milestone name"},
				"aging":     map[string]any{"type": "boolean", "description": "Only open bugs older than their priority allows (urgent 1 day, high 7, normal 30)"},
				"sort":      map[string]any{"type": "string", "enum": []string{"updated", "priority", "created", "id"}},
				"limit":     map[string]any{"type": "number", "description": "Max results, default 30, at most 100"},
			}},
			run: mcpListIssues,
		},
		{
			Name:        "get_issue",
			Description: "Read one issue completely: fields, description, resume notes, comments, change history, links, related issues, subtasks, and its attachments (screenshots are returned as images, logs and other text files as text). Use this before investigating or fixing an issue.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{
				"id":          map[string]any{"type": "number", "description": "Issue number, e.g. 123"},
				"attachments": map[string]any{"type": "boolean", "description": "Include attachment contents (default true)"},
			}, "required": []string{"id"}},
			run: mcpGetIssue,
		},
		{
			Name:        "create_issue",
			Description: `File a new issue. The title may use quick-add tokens: "bug:"/"feat:"/"task:"/"imp:" prefix, @app, !high, +label, ^milestone, ~size, *fri (due). Without an app it goes to Inbox.`,
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{
				"title":       map[string]any{"type": "string"},
				"description": map[string]any{"type": "string", "description": "Markdown"},
				"app":         map[string]any{"type": "string", "description": "App name; created if new"},
				"type":        typeEnum,
				"priority":    map[string]any{"type": "string", "description": "0-3 or urgent/high/normal/low (default normal)"},
				"labels":      map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
				"milestone":   map[string]any{"type": "string", "description": "Milestone of the issue's app; created if new"},
				"piece":       map[string]any{"type": "string", "description": "Piece (hill chart scope) of that milestone"},
				"parent_id":   map[string]any{"type": "number", "description": "Make it a subtask of this issue"},
				"severity":    map[string]any{"type": "string", "enum": severities},
				"environment": map[string]any{"type": "string", "enum": environments},
			}, "required": []string{"title"}},
			run: mcpCreateIssue,
		},
		{
			Name:        "update_issue",
			Description: "Change fields of an issue, including resume notes. Use stopped and next_action to record where work paused and the next concrete step; pass an empty string to clear a note.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{
				"id":          map[string]any{"type": "number"},
				"status":      map[string]any{"type": "string", "description": `Status name, e.g. "In Progress"`},
				"priority":    map[string]any{"type": "string", "description": "0-3 or urgent/high/normal/low"},
				"labels":      map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "Replaces all labels"},
				"fixed_in":    map[string]any{"type": "string"},
				"title":       map[string]any{"type": "string"},
				"description": map[string]any{"type": "string", "description": "Replaces the description (Markdown)"},
				"milestone":   map[string]any{"type": "string", "description": "Milestone of the issue's app, or an empty string to remove it (also removes the piece)"},
				"piece":       map[string]any{"type": "string", "description": "Piece (hill chart scope) of the issue's milestone, or an empty string to remove it"},
				"stopped":     map[string]any{"type": "string", "maxLength": 20000, "description": "Where work stopped: findings, attempts and context"},
				"next_action": map[string]any{"type": "string", "maxLength": 20000, "description": "First concrete step when work resumes"},
			}, "required": []string{"id"}},
			run: mcpUpdateIssue,
		},
		{
			Name:        "add_comment",
			Description: "Add a Markdown comment to an issue, e.g. the root cause you found or what you changed.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{
				"id": map[string]any{"type": "number"}, "body": map[string]any{"type": "string"},
			}, "required": []string{"id", "body"}},
			run: mcpAddComment,
		},
		{
			Name:        "close_issue",
			Description: "Close an issue, optionally with a closing comment (what was fixed and how) and the version it is fixed in.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{
				"id":       map[string]any{"type": "number"},
				"comment":  map[string]any{"type": "string", "description": "Markdown, e.g. the root cause and the fix"},
				"fixed_in": map[string]any{"type": "string", "description": "Version or commit"},
				"status":   map[string]any{"type": "string", "description": `A closed status name, e.g. "Won't Fix"; defaults to the first closed status (Done)`},
			}, "required": []string{"id"}},
			run: mcpCloseIssue,
		},
		{
			Name:        "list_trash",
			Description: fmt.Sprintf("List deleted issues recoverable within %d days. Use restore_issue to recover one with its original context.", trashDays),
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{"page": map[string]any{"type": "integer", "minimum": 1}}},
			run:         mcpListTrash,
		},
		{
			Name:        "restore_issue",
			Description: "Restore a deleted issue with its history, attachments, links, and resume notes. Restoring a parent also restores subtasks moved with it. Does not add it back to Today.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{"id": map[string]any{"type": "number"}}, "required": []string{"id"}},
			run:         mcpRestoreIssue,
		},
	}
	mcpTools = append(mcpTools, milestoneTools()...)
}

func mcpListIssues(s *Server, ctx context.Context, args map[string]any, _ mcpCtx) ([]mcpContent, error) {
	f := defaultFilters()
	f.Upcoming = true
	if a := argStr(args, "app"); a != "" {
		f.Apps = []string{a}
	}
	status := strings.ToLower(argStr(args, "status"))
	if status == "" {
		status = "open"
	}
	if slices.Contains([]string{"open", "closed", "all"}, status) {
		f.Status = status
	} else {
		st, err := s.statusByName(ctx, status)
		if err != nil {
			return nil, err
		}
		f.Status = strconv.Itoa(st.ID)
	}
	if t := argStr(args, "type"); t != "" {
		f.Types = []string{t}
	}
	p, err := argPriority(args["priority"])
	if err != nil {
		return nil, err
	}
	if p != nil {
		f.Priorities = []int{*p}
	}
	f.Label = strings.ToLower(argStr(args, "label"))
	if ms := argStr(args, "milestone"); ms != "" {
		m, _, err := s.findMilestone(ctx, ms, argStr(args, "app"))
		if err != nil {
			return nil, err
		}
		f.Milestone = strconv.Itoa(m.ID)
	}
	f.Aging, _ = args["aging"].(bool)
	f.Q = argStr(args, "query")
	f.Sort = argStr(args, "sort")
	if f.Sort == "" {
		f.Sort = "updated"
		if f.Q != "" {
			f.Sort = "id"
		}
	}
	if !slices.Contains(sorts, f.Sort) {
		f.Sort = "updated"
	}
	f.Dir = "desc"
	if f.Sort == "priority" {
		f.Dir = "asc"
	}
	limit, _ := args["limit"].(float64)
	f.Limit = min(100, max(1, int(limit)))
	if limit == 0 {
		f.Limit = 30
	}
	issues, total, _, err := s.listIssues(ctx, f)
	if err != nil {
		return nil, err
	}
	if len(issues) == 0 {
		return mcpText("No matching issues."), nil
	}
	statuses, err := s.listStatuses(ctx)
	if err != nil {
		return nil, err
	}
	names := map[int]string{}
	for _, st := range statuses {
		names[st.ID] = st.Name
	}
	var lines []string
	for _, i := range issues {
		lines = append(lines, summaryLine(i, names[i.StatusID]))
	}
	if total > len(issues) {
		lines = append(lines, fmt.Sprintf("… %d more; narrow the search or raise limit.", total-len(issues)))
	}
	return mcpText(strings.Join(lines, "\n")), nil
}

func mcpGetIssue(s *Server, ctx context.Context, args map[string]any, c mcpCtx) ([]mcpContent, error) {
	id, err := argIssueID(args)
	if err != nil {
		return nil, err
	}
	issue, err := s.requireIssue(ctx, id)
	if err != nil {
		return nil, err
	}
	statuses, err := s.listStatuses(ctx)
	if err != nil {
		return nil, err
	}
	events, err := s.listEvents(ctx, id)
	if err != nil {
		return nil, err
	}
	links, _ := s.listLinks(ctx, id)
	relations, _ := s.listRelations(ctx, id)
	subtasks, _ := s.listSubtasks(ctx, id)
	files, _ := s.listAttachments(ctx, id)
	var status Status
	for _, st := range statuses {
		if st.ID == issue.StatusID {
			status = st
		}
	}
	facts := []string{issue.Type, fmt.Sprintf("P%d %s", issue.Priority, priorityName[issue.Priority])}
	closed := ""
	if status.IsClosed {
		closed = " (closed)"
	}
	facts = append(facts, "status "+status.Name+closed, "app "+issue.AppName)
	add := func(cond bool, s string) {
		if cond {
			facts = append(facts, s)
		}
	}
	deref := func(p *string) string {
		if p == nil {
			return ""
		}
		return *p
	}
	add(issue.MilestoneName != nil, "milestone "+deref(issue.MilestoneName))
	add(issue.ScopeName != nil, "piece "+deref(issue.ScopeName))
	add(issue.Size != nil, "size "+strings.ToUpper(deref(issue.Size)))
	add(issue.Severity != nil, "severity "+deref(issue.Severity))
	add(issue.Environment != nil, "environment "+deref(issue.Environment))
	add(issue.Version != nil, "found in "+deref(issue.Version))
	add(issue.FixedIn != nil, "fixed in "+deref(issue.FixedIn))
	add(issue.DueDate != nil, "due "+deref(issue.DueDate))
	add(issue.Repeat != nil, "repeats "+deref(issue.Repeat))
	add(issue.IsBlocked, "BLOCKED by an open issue")
	add(len(issue.Labels) > 0, "labels "+strings.Join(issue.Labels, ", "))

	created := "Created " + stamp(issue.CreatedAt)
	if issue.CreatedByName != nil {
		created += " by " + *issue.CreatedByName
	}
	created += " · updated " + stamp(issue.UpdatedAt)
	if issue.ClosedAt != nil {
		created += " · closed " + stamp(*issue.ClosedAt)
	}
	out := []string{fmt.Sprintf("# #%d %s", issue.ID, issue.Title), strings.Join(facts, " · "), created, fmt.Sprintf("%s/issues/%d", c.origin, issue.ID)}
	if issue.ParentID != nil {
		if p, _ := s.getIssue(ctx, *issue.ParentID); p != nil {
			out = append(out, fmt.Sprintf("Parent: #%d %s", p.ID, p.Title))
		}
	}
	if len(subtasks) > 0 {
		out = append(out, "", "## Subtasks")
		for _, st := range subtasks {
			box := " "
			if st.IsClosed {
				box = "x"
			}
			out = append(out, fmt.Sprintf("- [%s] #%d %s", box, st.ID, st.Title))
		}
	}
	if len(relations) > 0 {
		out = append(out, "", "## Related issues")
		for _, r := range relations {
			cl := ""
			if r.OtherClosed {
				cl = " (closed)"
			}
			out = append(out, fmt.Sprintf("- %s #%d %s%s", relationLabel[r.Kind], r.OtherID, r.OtherTitle, cl))
		}
	}
	if len(links) > 0 {
		out = append(out, "", "## Links")
		for _, l := range links {
			t := ""
			if l.Title != nil {
				t = *l.Title + ": "
			}
			out = append(out, "- "+t+l.URL)
		}
	}
	desc := strings.TrimSpace(issue.Description)
	if desc == "" {
		desc = "(none)"
	}
	out = append(out, "", "## Description", desc)
	if issue.Stopped != "" || issue.NextAction != "" {
		or := func(s string) string {
			if s == "" {
				return "(none)"
			}
			return s
		}
		out = append(out, "", "## Resume work", "### Where I stopped", or(issue.Stopped), "### Next action", or(issue.NextAction))
	}
	var activity []string
	for _, e := range events {
		if e.Kind != "comment" && e.Field != nil && *e.Field == "description" {
			continue
		}
		who := "someone"
		if e.UserName != nil {
			who = *e.UserName
		}
		if e.Kind == "comment" {
			body := ""
			if e.Body != nil {
				body = "  " + strings.ReplaceAll(*e.Body, "\n", "\n  ")
			}
			activity = append(activity, fmt.Sprintf("- %s %s commented:\n%s", stamp(e.CreatedAt), who, body))
			continue
		}
		var change string
		switch {
		case e.OldValue != nil && e.NewValue != nil:
			change = *e.OldValue + " → " + *e.NewValue
		case e.NewValue != nil:
			change = "+ " + *e.NewValue
		default:
			change = "− " + deref(e.OldValue)
		}
		activity = append(activity, fmt.Sprintf("- %s %s: %s %s", stamp(e.CreatedAt), who, deref(e.Field), change))
	}
	if len(activity) > 0 {
		out = append(out, "", "## Activity (oldest first)")
		out = append(out, activity...)
	}
	var content []mcpContent
	if len(files) > 0 {
		out = append(out, "", fmt.Sprintf("## Attachments (%d)", len(files)))
		include := args["attachments"] != false && s.s3.enabled()
		images := 0
		for n, f := range files {
			label := fmt.Sprintf("%d. %s (%s, %s)", n+1, f.Filename, f.Mime, fileSize(f.Size))
			if !include {
				out = append(out, label)
				continue
			}
			textual := isTextFile(f.Mime, f.Filename)
			image := slices.Contains(imageTypes, f.Mime)
			row, _ := s.getAttachment(ctx, f.ID)
			if row != nil && ((image && f.Size <= maxImageBytes && images < maxImages) || textual) {
				body, _ := s.s3.getObject(ctx, row.Key)
				if body != nil && image {
					images++
					out = append(out, label+": image below")
					content = append(content, mcpContent{"type": "text", "text": fmt.Sprintf("Attachment %d: %s", n+1, f.Filename)},
						mcpContent{"type": "image", "data": base64.StdEncoding.EncodeToString(body), "mimeType": f.Mime})
					continue
				}
				if body != nil && textual {
					t := strings.ToValidUTF8(string(body), "�")
					cut := utf8.RuneCountInString(t) > maxTextChars
					if cut {
						r := []rune(t)
						t = string(r[len(r)-maxTextChars:])
					}
					note := ""
					if cut {
						note = fmt.Sprintf(" (last %d characters)", maxTextChars)
					}
					out = append(out, label+": contents below")
					content = append(content, mcpContent{"type": "text", "text": fmt.Sprintf("Attachment %d: %s%s\n```\n%s\n```", n+1, f.Filename, note, t)})
					continue
				}
			}
			// videos, PDFs, HEIC, huge images: a short-lived link
			if row != nil {
				if u, err := s.s3.signedURL(ctx, row.Key, f.Filename, false); err == nil {
					label += ": not inlined; download within 5 minutes from " + u
				}
			}
			out = append(out, label)
		}
	}
	return append([]mcpContent{{"type": "text", "text": strings.Join(out, "\n")}}, content...), nil
}

func mcpCreateIssue(s *Server, ctx context.Context, args map[string]any, c mcpCtx) ([]mcpContent, error) {
	titleArg, _ := args["title"].(string)
	parsed := parseLine(strings.Split(titleArg, "\n")[0], time.Now())
	if parsed == nil {
		return nil, httpErr(400, "The title is empty")
	}
	item := *parsed
	if a := argStr(args, "app"); a != "" {
		item.Apps = []string{a}
	}
	if d := argStr(args, "description"); d != "" {
		if item.Description != "" {
			item.Description += "\n\n" + d
		} else {
			item.Description = d
		}
	}
	if t := argStr(args, "type"); t != "" {
		item.Type = t
	}
	p, err := argPriority(args["priority"])
	if err != nil {
		return nil, err
	}
	if p != nil {
		item.Priority = p
	}
	item.Labels = append(item.Labels, argLabels(args["labels"])...)
	if ms := argStr(args, "milestone"); ms != "" {
		item.Milestone = ms
	}
	if pid, ok := args["parent_id"].(float64); ok && pid > 0 {
		n := int(pid)
		item.ParentID = &n
	}
	items := cleanNewIssues([]NewIssue{item})
	if len(items) == 0 {
		return nil, httpErr(400, "The title is empty")
	}
	ids, _, err := s.createIssues(ctx, items, c.user.ID)
	if err != nil {
		return nil, err
	}
	patch := map[string]any{}
	if v := argStr(args, "severity"); v != "" {
		patch["severity"] = v
	}
	if v := argStr(args, "environment"); v != "" {
		patch["environment"] = v
	}
	piece := argStr(args, "piece")
	if len(patch) > 0 || piece != "" {
		for _, id := range ids {
			p := maps.Clone(patch)
			if piece != "" {
				issue, err := s.requireIssue(ctx, id)
				if err != nil {
					return nil, err
				}
				if p["scopeId"], err = s.pieceIDFor(ctx, issue.MilestoneID, piece); err != nil {
					return nil, httpErr(400, "Created #%d, but could not set the piece: %s", id, err.Error())
				}
			}
			if _, _, err := s.updateIssue(ctx, id, rawPatch(p), c.user.ID); err != nil {
				return nil, err
			}
		}
	}
	s.afterIssuesCreated(ids, c.user.ID)
	var lines []string
	for _, id := range ids {
		lines = append(lines, fmt.Sprintf("Created #%d: %s/issues/%d", id, c.origin, id))
	}
	return mcpText(strings.Join(lines, "\n")), nil
}

func mcpUpdateIssue(s *Server, ctx context.Context, args map[string]any, c mcpCtx) ([]mcpContent, error) {
	id, err := argIssueID(args)
	if err != nil {
		return nil, err
	}
	issue, err := s.requireIssue(ctx, id)
	if err != nil {
		return nil, err
	}
	patch := map[string]any{}
	milestoneID := issue.MilestoneID
	if v, ok := args["milestone"].(string); ok {
		milestoneID = nil
		if v = strings.TrimSpace(v); v != "" {
			if issue.AppID == nil {
				return nil, httpErr(400, "#%d has no app; milestones belong to an app", id)
			}
			m, _, err := s.findMilestone(ctx, v, issue.AppName)
			if err != nil {
				return nil, err
			}
			milestoneID = &m.ID
		}
		patch["milestoneId"] = milestoneID
	}
	if v, ok := args["piece"].(string); ok {
		piece, err := s.pieceIDFor(ctx, milestoneID, strings.TrimSpace(v))
		if err != nil {
			return nil, err
		}
		patch["scopeId"] = piece
	}
	if v := argStr(args, "status"); v != "" {
		st, err := s.statusByName(ctx, v)
		if err != nil {
			return nil, err
		}
		patch["statusId"] = st.ID
	}
	p, err := argPriority(args["priority"])
	if err != nil {
		return nil, err
	}
	if p != nil {
		patch["priority"] = *p
	}
	if l := argLabels(args["labels"]); l != nil {
		patch["labels"] = l
	}
	if v := argStr(args, "fixed_in"); v != "" {
		patch["fixedIn"] = v
	}
	if v := argStr(args, "title"); v != "" {
		patch["title"] = v
	}
	if v, ok := args["stopped"].(string); ok {
		patch["stopped"] = v
	}
	if v, ok := args["next_action"].(string); ok {
		patch["nextAction"] = v
	}
	if v, ok := args["description"].(string); ok {
		patch["description"] = v
	}
	changes, _, err := s.updateIssue(ctx, id, rawPatch(patch), c.user.ID)
	if err != nil {
		return nil, err
	}
	s.afterIssueChanged(id, changes, c.user.ID)
	if len(changes) == 0 {
		return mcpText(fmt.Sprintf("#%d unchanged", id)), nil
	}
	var fields []string
	for _, ch := range changes {
		fields = append(fields, ch.Field)
	}
	return mcpText(fmt.Sprintf("Updated #%d: %s", id, strings.Join(fields, ", "))), nil
}

func mcpAddComment(s *Server, ctx context.Context, args map[string]any, c mcpCtx) ([]mcpContent, error) {
	id, err := argIssueID(args)
	if err != nil {
		return nil, err
	}
	if _, err := s.requireIssue(ctx, id); err != nil {
		return nil, err
	}
	body := argStr(args, "body")
	if body == "" {
		return nil, httpErr(400, "The comment is empty")
	}
	if err := s.addComment(ctx, id, body, c.user.ID); err != nil {
		return nil, err
	}
	s.afterComment(id, body, c.user)
	return mcpText(fmt.Sprintf("Commented on #%d", id)), nil
}

func mcpCloseIssue(s *Server, ctx context.Context, args map[string]any, c mcpCtx) ([]mcpContent, error) {
	id, err := argIssueID(args)
	if err != nil {
		return nil, err
	}
	issue, err := s.requireIssue(ctx, id)
	if err != nil {
		return nil, err
	}
	statuses, err := s.listStatuses(ctx)
	if err != nil {
		return nil, err
	}
	var target *Status
	if v := argStr(args, "status"); v != "" {
		if target, err = s.statusByName(ctx, v); err != nil {
			return nil, err
		}
	} else {
		for _, st := range statuses {
			if st.IsClosed {
				target = &st
				break
			}
		}
	}
	if target == nil || !target.IsClosed {
		name := argStr(args, "status")
		if target != nil {
			name = target.Name
		}
		return nil, httpErr(400, "%q is not a closed status", name)
	}
	comment := argStr(args, "comment")
	if comment != "" {
		if err := s.addComment(ctx, id, comment, c.user.ID); err != nil {
			return nil, err
		}
		s.afterComment(id, comment, c.user)
	}
	patch := map[string]any{"statusId": target.ID}
	if v := argStr(args, "fixed_in"); v != "" {
		patch["fixedIn"] = v
	}
	changes, _, err := s.updateIssue(ctx, id, rawPatch(patch), c.user.ID)
	if err != nil {
		return nil, err
	}
	s.afterIssueChanged(id, changes, c.user.ID)
	for _, st := range statuses {
		if st.ID == issue.StatusID && st.IsClosed && st.ID == target.ID {
			extra := ""
			if comment != "" {
				extra = "; comment added"
			}
			return mcpText(fmt.Sprintf("#%d was already %s%s", id, target.Name, extra)), nil
		}
	}
	extra := ""
	if issue.Repeat != nil {
		extra = fmt.Sprintf(" (repeats %s: the next one was created)", *issue.Repeat)
	}
	return mcpText(fmt.Sprintf("Closed #%d as %s%s", id, target.Name, extra)), nil
}

func mcpListTrash(s *Server, ctx context.Context, args map[string]any, _ mcpCtx) ([]mcpContent, error) {
	page := 1
	if p, ok := args["page"].(float64); ok {
		page = int(p)
	}
	if page < 1 || page > 1_000_000 {
		return nil, httpErr(400, "Invalid page")
	}
	list, total, err := s.listTrash(ctx, page)
	if err != nil {
		return nil, err
	}
	if len(list) == 0 {
		return mcpText("No issues on this Trash page."), nil
	}
	var lines []string
	for _, i := range list {
		extra := ""
		if i.TrashedParentID != nil {
			extra = fmt.Sprintf("; restore parent #%d first", *i.TrashedParentID)
		}
		lines = append(lines, fmt.Sprintf("#%d @%s — %s (recover before %s UTC%s)", i.ID, i.AppName, i.Title, stamp(i.ExpiresAt), extra))
	}
	lines = append(lines, fmt.Sprintf("%d recoverable issue(s); page %d.", total, page))
	return mcpText(strings.Join(lines, "\n")), nil
}

func mcpRestoreIssue(s *Server, ctx context.Context, args map[string]any, c mcpCtx) ([]mcpContent, error) {
	id, err := argIssueID(args)
	if err != nil {
		return nil, err
	}
	ids, err := s.restoreIssues(ctx, []int{id}, c.user.ID)
	if err != nil {
		return nil, err
	}
	var refs []string
	for _, i := range ids {
		refs = append(refs, fmt.Sprintf("#%d", i))
	}
	return mcpText(fmt.Sprintf("Restored %s: %s/issues/%d", strings.Join(refs, ", "), c.origin, id)), nil
}
