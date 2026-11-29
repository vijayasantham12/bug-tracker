package app

import (
	"context"
	"fmt"
	"strings"
	"time"
)

// Milestone tools for MCP. A milestone is a module of one app: its description holds the spec
// (first line = the "done when" sentence) and its pieces (hill chart scopes) group its issues.

// hillColors matches HILL_COLORS in ui/src/lib/hill.ts.
var hillColors = []string{"#2563eb", "#d97706", "#7c3aed", "#059669", "#db2777", "#0891b2"}

func milestoneTools() []mcpTool {
	ref := map[string]any{
		"milestone": map[string]any{"type": "string", "description": "Milestone name"},
		"app":       map[string]any{"type": "string", "description": "App name; needed only when several apps have a milestone with that name"},
	}
	with := func(extra map[string]any) map[string]any {
		out := map[string]any{}
		for k, v := range ref {
			out[k] = v
		}
		for k, v := range extra {
			out[k] = v
		}
		return out
	}
	return []mcpTool{
		{
			Name:        "get_milestone",
			Description: "Read a milestone: its description (the module spec; first line is the \"done when\" sentence), progress, its pieces (hill chart scopes) and its issues grouped by piece.",
			InputSchema: map[string]any{"type": "object", "properties": ref, "required": []string{"milestone"}},
			run:         mcpGetMilestone,
		},
		{
			Name:        "create_milestone",
			Description: "Create a milestone (a module of one app). Put the one-sentence \"done when\" on the first line of the description and the spec below it.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{
				"app":         map[string]any{"type": "string", "description": "Existing app name"},
				"name":        map[string]any{"type": "string"},
				"description": map[string]any{"type": "string", "description": "Markdown; first line is the \"done when\" sentence"},
				"due_date":    map[string]any{"type": "string", "description": "YYYY-MM-DD"},
			}, "required": []string{"app", "name"}},
			run: mcpCreateMilestone,
		},
		{
			Name:        "update_milestone",
			Description: "Rename a milestone or change its description or due date. Finishing a milestone stays in the app, where open issues are moved on.",
			InputSchema: map[string]any{"type": "object", "properties": with(map[string]any{
				"name":        map[string]any{"type": "string", "description": "New name"},
				"description": map[string]any{"type": "string", "description": "Replaces the description (Markdown; first line is the \"done when\" sentence)"},
				"due_date":    map[string]any{"type": "string", "description": "YYYY-MM-DD, or an empty string to clear"},
			}), "required": []string{"milestone"}},
			run: mcpUpdateMilestone,
		},
		{
			Name:        "add_pieces",
			Description: fmt.Sprintf("Add pieces of work (hill chart scopes) to a milestone; names it already has are skipped. A milestone has at most %d. Put issues into a piece with update_issue or create_issue.", hillScopeLimit),
			InputSchema: map[string]any{"type": "object", "properties": with(map[string]any{
				"pieces": map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "Names, up to 80 characters each"},
			}), "required": []string{"milestone", "pieces"}},
			run: mcpAddPieces,
		},
	}
}

// findMilestone resolves a milestone by name; app picks between same-named milestones of different apps.
func (s *Server) findMilestone(ctx context.Context, name, app string) (*Milestone, string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil, "", httpErr(400, "Pass the milestone name")
	}
	list, err := s.listMilestones(ctx)
	if err != nil {
		return nil, "", err
	}
	apps, err := s.listApps(ctx)
	if err != nil {
		return nil, "", err
	}
	appName := map[int]string{}
	for _, a := range apps {
		appName[a.ID] = a.Name
	}
	var matches []Milestone
	for _, m := range list {
		if strings.EqualFold(m.Name, name) && (app == "" || strings.EqualFold(appName[m.AppID], app)) {
			matches = append(matches, m)
		}
	}
	switch len(matches) {
	case 0:
		if app != "" {
			return nil, "", httpErr(404, "App %q has no milestone named %q", app, name)
		}
		return nil, "", httpErr(404, "No milestone named %q", name)
	case 1:
		return &matches[0], appName[matches[0].AppID], nil
	}
	var in []string
	for _, m := range matches {
		in = append(in, appName[m.AppID])
	}
	return nil, "", httpErr(400, "Several apps have a milestone named %q (%s). Pass app too.", name, strings.Join(in, ", "))
}

// findPiece resolves a piece of the milestone by name.
func (s *Server) findPiece(ctx context.Context, milestoneID int, name string) (int, error) {
	scopes, err := s.listHillScopes(ctx, milestoneID)
	if err != nil {
		return 0, err
	}
	var names []string
	for _, sc := range scopes {
		if strings.EqualFold(sc.Name, strings.TrimSpace(name)) {
			return sc.ID, nil
		}
		names = append(names, sc.Name)
	}
	if len(names) == 0 {
		return 0, httpErr(400, "The milestone has no pieces yet; add them with add_pieces")
	}
	return 0, httpErr(400, "No piece named %q. Pieces: %s", name, strings.Join(names, ", "))
}

func mcpGetMilestone(s *Server, ctx context.Context, args map[string]any, _ mcpCtx) ([]mcpContent, error) {
	m, appName, err := s.findMilestone(ctx, argStr(args, "milestone"), argStr(args, "app"))
	if err != nil {
		return nil, err
	}
	issues, err := s.milestoneIssues(ctx, m.ID)
	if err != nil {
		return nil, err
	}
	statuses, err := s.listStatuses(ctx)
	if err != nil {
		return nil, err
	}
	statusName := map[int]string{}
	for _, st := range statuses {
		statusName[st.ID] = st.Name
	}

	state := "open"
	if m.Done {
		state = "done"
	}
	facts := []string{state, fmt.Sprintf("%d/%d issues closed", m.TotalCount-m.OpenCount, m.TotalCount)}
	if m.DueDate != nil {
		facts = append(facts, "due "+*m.DueDate)
	}
	facts = append(facts, "started "+plural(int(time.Since(m.CreatedAt).Hours()/24), "day")+" ago")
	var b strings.Builder
	fmt.Fprintf(&b, "# ^%s @%s\n%s\n\n## Description\n", m.Name, appName, strings.Join(facts, " · "))
	if strings.TrimSpace(m.Description) == "" {
		b.WriteString("(none; the first line should say when this milestone is done)\n")
	} else {
		b.WriteString(strings.TrimSpace(m.Description) + "\n")
	}

	byPiece := map[int][]Issue{}
	var loose []Issue
	for _, i := range issues {
		if i.ScopeID == nil {
			loose = append(loose, i)
		} else {
			byPiece[*i.ScopeID] = append(byPiece[*i.ScopeID], i)
		}
	}
	b.WriteString("\n## Issues by piece\n")
	if len(issues) == 0 && len(m.Scopes) == 0 {
		b.WriteString("No pieces or issues yet.\n")
	}
	section := func(title string, list []Issue) {
		fmt.Fprintf(&b, "\n### %s\n", title)
		if len(list) == 0 {
			b.WriteString("(no issues)\n")
		}
		for _, i := range list {
			b.WriteString(summaryLine(i, statusName[i.StatusID]) + "\n")
		}
	}
	for _, sc := range m.Scopes {
		section(fmt.Sprintf("%s (%d/%d closed)", sc.Name, sc.TotalCount-sc.OpenCount, sc.TotalCount), byPiece[sc.ID])
	}
	if len(loose) > 0 {
		section("No piece", loose)
	}
	return mcpText(b.String()), nil
}

func mcpCreateMilestone(s *Server, ctx context.Context, args map[string]any, c mcpCtx) ([]mcpContent, error) {
	app := argStr(args, "app")
	apps, err := s.listApps(ctx)
	if err != nil {
		return nil, err
	}
	appID := 0
	var names []string
	for _, a := range apps {
		if strings.EqualFold(a.Name, app) {
			appID = a.ID
		}
		names = append(names, a.Name)
	}
	if appID == 0 {
		return nil, httpErr(400, "No app named %q. Apps: %s", app, strings.Join(names, ", "))
	}
	name := truncRunes(argStr(args, "name"), milestoneNameMax)
	if name == "" {
		return nil, httpErr(400, "Milestone name is empty")
	}
	desc, _ := args["description"].(string)
	if len([]rune(desc)) > milestoneDescriptionMax {
		return nil, httpErr(400, "Keep the description to 20,000 characters")
	}
	var due *string
	if v := argStr(args, "due_date"); v != "" {
		if filterDate(v) == "" {
			return nil, httpErr(400, "Pass due_date as YYYY-MM-DD")
		}
		due = &v
	}
	id, err := s.createMilestone(ctx, appID, name, due, desc)
	if err != nil {
		return nil, err
	}
	return mcpText(fmt.Sprintf("Created milestone ^%s in @%s: %s/milestones/%d", name, app, c.origin, id)), nil
}

func mcpUpdateMilestone(s *Server, ctx context.Context, args map[string]any, _ mcpCtx) ([]mcpContent, error) {
	m, _, err := s.findMilestone(ctx, argStr(args, "milestone"), argStr(args, "app"))
	if err != nil {
		return nil, err
	}
	patch := map[string]any{}
	var fields []string
	if v := argStr(args, "name"); v != "" {
		patch["name"] = v
		fields = append(fields, "name")
	}
	if v, ok := args["description"].(string); ok {
		patch["description"] = v
		fields = append(fields, "description")
	}
	if v, ok := args["due_date"].(string); ok {
		v = strings.TrimSpace(v)
		switch {
		case v == "":
			patch["dueDate"] = nil
		case filterDate(v) == "":
			return nil, httpErr(400, "Pass due_date as YYYY-MM-DD, or an empty string to clear it")
		default:
			patch["dueDate"] = v
		}
		fields = append(fields, "due date")
	}
	if len(patch) == 0 {
		return mcpText(fmt.Sprintf("^%s unchanged", m.Name)), nil
	}
	if err := s.updateMilestone(ctx, m.ID, rawPatch(patch)); err != nil {
		return nil, err
	}
	return mcpText(fmt.Sprintf("Updated ^%s: %s", m.Name, strings.Join(fields, ", "))), nil
}

func mcpAddPieces(s *Server, ctx context.Context, args map[string]any, c mcpCtx) ([]mcpContent, error) {
	m, _, err := s.findMilestone(ctx, argStr(args, "milestone"), argStr(args, "app"))
	if err != nil {
		return nil, err
	}
	existing, err := s.listHillScopes(ctx, m.ID)
	if err != nil {
		return nil, err
	}
	in := hillInput{Revision: &m.HillRevision}
	type scope = struct {
		ID       *int    `json:"id"`
		Name     *string `json:"name"`
		Color    *string `json:"color"`
		Position *int    `json:"position"`
	}
	have := map[string]bool{}
	for _, sc := range existing {
		sc := sc
		in.Scopes = append(in.Scopes, scope{&sc.ID, &sc.Name, &sc.Color, &sc.Position})
		have[strings.ToLower(sc.Name)] = true
	}
	var added, skipped []string
	for _, raw := range argLabels(args["pieces"]) {
		name := strings.TrimSpace(raw)
		if name == "" {
			continue
		}
		if have[strings.ToLower(name)] {
			skipped = append(skipped, name)
			continue
		}
		have[strings.ToLower(name)] = true
		color, pos := hillColors[len(in.Scopes)%len(hillColors)], 0
		in.Scopes = append(in.Scopes, scope{nil, &name, &color, &pos})
		added = append(added, name)
	}
	if len(added) == 0 {
		return mcpText(fmt.Sprintf("^%s already has those pieces", m.Name)), nil
	}
	note := "Added " + strings.Join(added, ", ")
	in.Note = &note
	if err := s.saveHillUpdate(ctx, m.ID, in, c.user.ID); err != nil {
		return nil, err
	}
	out := fmt.Sprintf("Added to ^%s: %s", m.Name, strings.Join(added, ", "))
	if len(skipped) > 0 {
		out += "\nAlready there: " + strings.Join(skipped, ", ")
	}
	return mcpText(out), nil
}

// pieceIDFor resolves the piece argument for an issue in milestoneID: "" clears the piece (nil).
func (s *Server) pieceIDFor(ctx context.Context, milestoneID *int, piece string) (any, error) {
	if piece == "" {
		return nil, nil
	}
	if milestoneID == nil {
		return nil, httpErr(400, "Put the issue in a milestone before picking a piece")
	}
	return s.findPiece(ctx, *milestoneID, piece)
}
