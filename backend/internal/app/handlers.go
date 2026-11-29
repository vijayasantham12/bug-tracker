package app

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

func (s *Server) handleBootstrap(w http.ResponseWriter, r *http.Request) error {
	ctx, u := r.Context(), userFrom(r)
	apps, err := s.listApps(ctx)
	if err != nil {
		return err
	}
	statuses, err := s.listStatuses(ctx)
	if err != nil {
		return err
	}
	milestones, err := s.listMilestones(ctx)
	if err != nil {
		return err
	}
	unread, err := s.unreadCount(ctx, u.ID)
	if err != nil {
		return err
	}
	today, err := s.listTodayIDs(ctx, u.ID)
	if err != nil {
		return err
	}
	inbox, err := s.inboxCount(ctx)
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]any{"user": u, "apps": apps, "statuses": statuses, "milestones": milestones,
		"attachmentsEnabled": s.s3.enabled(), "unreadCount": unread, "inboxCount": inbox, "todayIds": today})
	return nil
}

// ---------- issues ----------

func (s *Server) handleListIssues(w http.ResponseWriter, r *http.Request) error {
	issues, total, upcoming, err := s.listIssues(r.Context(), parseFilters(r.URL.Query()))
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]any{"issues": issues, "total": total, "upcoming": upcoming})
	return nil
}

func (s *Server) handleGetIssue(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	ctx := r.Context()
	issue, err := s.getIssue(ctx, id)
	if err != nil {
		return err
	}
	if issue == nil {
		return httpErr(404, "Issue #%d not found", id)
	}
	events, err := s.listEvents(ctx, id)
	if err != nil {
		return err
	}
	attachments, err := s.listAttachments(ctx, id)
	if err != nil {
		return err
	}
	subtasks, err := s.listSubtasks(ctx, id)
	if err != nil {
		return err
	}
	links, err := s.listLinks(ctx, id)
	if err != nil {
		return err
	}
	relations, err := s.listRelations(ctx, id)
	if err != nil {
		return err
	}
	var parent *IssueRef
	if issue.ParentID != nil {
		if parent, err = s.getIssueRef(ctx, *issue.ParentID); err != nil {
			return err
		}
	}
	writeJSON(w, 200, map[string]any{"issue": issue, "events": events, "attachments": attachments,
		"subtasks": subtasks, "links": links, "relations": relations, "parent": parent})
	return nil
}

func (s *Server) handleCreateIssues(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		Items []NewIssue `json:"items"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	items := cleanNewIssues(body.Items)
	if len(items) == 0 {
		return httpErr(400, "Nothing to add (each issue needs a title)")
	}
	u := userFrom(r)
	ids, subIDs, err := s.createIssues(r.Context(), items, u.ID)
	if err != nil {
		return err
	}
	s.afterIssuesCreated(append(append([]int{}, ids...), subIDs...), u.ID)
	writeJSON(w, 200, map[string]any{"ids": ids, "subtaskIds": subIDs})
	return nil
}

func (s *Server) handleBulkUpdate(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		IDs   []int                      `json:"ids"`
		Patch map[string]json.RawMessage `json:"patch"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	if len(body.IDs) > 500 {
		return httpErr(400, "At most 500 issues at once")
	}
	u := userFrom(r)
	delete(body.Patch, "remindAt")
	for _, id := range body.IDs {
		changes, _, err := s.updateIssue(r.Context(), id, body.Patch, u.ID)
		if err != nil {
			return err
		}
		s.afterIssueChanged(id, changes, u.ID)
	}
	return ok(w)
}

func (s *Server) handleBulkTrash(w http.ResponseWriter, r *http.Request) error {
	ids, err := readIDs(r)
	if err != nil {
		return err
	}
	if _, err := s.trashIssues(r.Context(), ids, userFrom(r).ID); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleUpdateIssue(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var patch map[string]json.RawMessage
	if err := readJSON(r, &patch); err != nil {
		return err
	}
	u := userFrom(r)
	if raw, ok := patch["remindAt"]; ok {
		delete(patch, "remindAt")
		var v *string
		if json.Unmarshal(raw, &v) != nil {
			return httpErr(400, "Invalid reminder time")
		}
		var at *time.Time
		if v != nil && *v != "" {
			t, err := time.Parse(time.RFC3339, *v)
			if err != nil {
				return httpErr(400, "Invalid reminder time")
			}
			at = &t
		}
		if issue, err := s.getIssue(r.Context(), id); err != nil {
			return err
		} else if issue == nil {
			return httpErr(404, "Issue not found")
		}
		if err := s.setReminder(r.Context(), id, at, u.ID); err != nil {
			return err
		}
	}
	changes, found, err := s.updateIssue(r.Context(), id, patch, u.ID)
	if err != nil {
		return err
	}
	if !found {
		return httpErr(404, "Issue not found")
	}
	s.afterIssueChanged(id, changes, u.ID)
	return ok(w)
}

func (s *Server) handleTrashIssue(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	if _, err := s.trashIssues(r.Context(), []int{id}, userFrom(r).ID); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleSimilar(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		Titles []string `json:"titles"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	if len(body.Titles) > 40 {
		body.Titles = body.Titles[:40]
	}
	results := [][]SimilarIssue{}
	for _, t := range body.Titles {
		list, err := s.similarIssues(r.Context(), t)
		if err != nil {
			return err
		}
		results = append(results, list)
	}
	writeJSON(w, 200, map[string]any{"results": results})
	return nil
}

func (s *Server) handleAddComment(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var body struct{ Body string }
	if err := readJSON(r, &body); err != nil {
		return err
	}
	text := strings.TrimSpace(body.Body)
	if text == "" {
		return httpErr(400, "Empty comment")
	}
	u := userFrom(r)
	if err := s.addComment(r.Context(), id, text, u.ID); err != nil {
		return err
	}
	s.afterComment(id, text, u)
	return ok(w)
}

func (s *Server) handleDeleteComment(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var body struct {
		EventID int `json:"eventId"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	if err := s.deleteComment(r.Context(), id, body.EventID, userFrom(r)); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleAddLink(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var body struct {
		URL   string  `json:"url"`
		Title *string `json:"title"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	clean := cleanURL(body.URL)
	if clean == "" {
		return httpErr(400, "Enter an http(s) URL")
	}
	var title *string
	if body.Title != nil && strings.TrimSpace(*body.Title) != "" {
		t := strings.TrimSpace(*body.Title)
		title = &t
	}
	if err := s.addLink(r.Context(), id, clean, title, userFrom(r).ID); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleDeleteLink(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var body struct {
		LinkID int `json:"linkId"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	if err := s.deleteLink(r.Context(), id, body.LinkID, userFrom(r).ID); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleAddRelation(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var body struct {
		Kind    string `json:"kind"`
		OtherID any    `json:"otherId"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	other, _ := strconv.Atoi(strings.TrimPrefix(fmt.Sprint(body.OtherID), "#"))
	if f, ok := body.OtherID.(float64); ok {
		other = int(f)
	}
	if err := s.addRelation(r.Context(), id, body.Kind, other, userFrom(r).ID); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleDeleteRelation(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var body struct {
		RelationID int `json:"relationId"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	if err := s.deleteRelation(r.Context(), id, body.RelationID, userFrom(r).ID); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleUpload(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	if issue, err := s.getIssue(r.Context(), id); err != nil {
		return err
	} else if issue == nil {
		return httpErr(404, "Issue not found")
	}
	r.Body = http.MaxBytesReader(w, r.Body, int64(s.cfg.AttachmentMaxMB*1024*1024)*10+(1<<20))
	if err := r.ParseMultipartForm(32 << 20); err != nil {
		return httpErr(413, "Upload too large or malformed")
	}
	var files []upload
	for _, fh := range r.MultipartForm.File["file"] {
		f, err := fh.Open()
		if err != nil {
			return err
		}
		data, err := io.ReadAll(f)
		f.Close()
		if err != nil {
			return err
		}
		files = append(files, upload{Name: fh.Filename, Type: fh.Header.Get("Content-Type"), Data: data})
	}
	if len(files) == 0 {
		return httpErr(400, "No files")
	}
	if err := s.storeAttachments(r.Context(), id, files, userFrom(r).ID); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleDeleteAttachment(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var body struct {
		AttachmentID int `json:"attachmentId"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	if err := s.deleteAttachment(r.Context(), id, body.AttachmentID, userFrom(r).ID); err != nil {
		return err
	}
	return ok(w)
}

var inlineMime = regexp.MustCompile(`^(image/|video/|audio/|application/pdf$|text/plain$)`)

// handleAttachment redirects to a short-lived signed URL; ?download forces a download.
func (s *Server) handleAttachment(w http.ResponseWriter, r *http.Request) error {
	if !s.s3.enabled() {
		return httpErr(503, "S3 is not configured")
	}
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	f, err := s.getAttachment(r.Context(), id)
	if err != nil {
		return err
	}
	if f == nil {
		return httpErr(404, "Attachment not found")
	}
	_, download := r.URL.Query()["download"]
	u, err := s.s3.signedURL(r.Context(), f.Key, f.Filename, !download && inlineMime.MatchString(f.Mime))
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", fmt.Sprintf("private, max-age=%d", signedURLSeconds-60))
	http.Redirect(w, r, u, http.StatusFound)
	return nil
}

func (s *Server) handleLabels(w http.ResponseWriter, r *http.Request) error {
	labels, err := s.listLabels(r.Context())
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]any{"labels": labels})
	return nil
}

type SearchIssue struct {
	ID         int    `json:"id"`
	Title      string `json:"title"`
	AppName    string `json:"appName"`
	AppColor   string `json:"appColor"`
	StatusName string `json:"statusName"`
	IsClosed   bool   `json:"isClosed"`
	NextAction string `json:"nextAction"`
}

var exactIDRe = regexp.MustCompile(`^#?\d+$`)

// handleSearch: every app and status, no Trash. An empty query shows recently updated issues.
func (s *Server) handleSearch(w http.ResponseWriter, r *http.Request) error {
	ctx := r.Context()
	q := truncRunes(strings.TrimSpace(r.URL.Query().Get("q")), 200)
	var issues []Issue
	total := 0
	if exactIDRe.MatchString(q) {
		id, _ := strconv.Atoi(strings.TrimPrefix(q, "#"))
		if validID(id) {
			if i, err := s.getIssue(ctx, id); err != nil {
				return err
			} else if i != nil {
				issues, total = []Issue{*i}, 1
			}
		}
	} else {
		f := defaultFilters()
		f.Q, f.Status, f.Upcoming, f.Limit = q, "all", true, 8
		if q == "" {
			f.Sort = "updated"
		}
		var err error
		if issues, total, _, err = s.listIssues(ctx, f); err != nil {
			return err
		}
	}
	statuses, err := s.listStatuses(ctx)
	if err != nil {
		return err
	}
	byID := map[int]Status{}
	for _, st := range statuses {
		byID[st.ID] = st
	}
	out := []SearchIssue{}
	for _, i := range issues {
		st, ok := byID[i.StatusID]
		name := "Unknown"
		if ok {
			name = st.Name
		}
		out = append(out, SearchIssue{i.ID, i.Title, i.AppName, i.AppColor, name, st.IsClosed, truncRunes(i.NextAction, 200)})
	}
	writeJSON(w, 200, map[string]any{"issues": out, "total": total})
	return nil
}

var imageMagic = []struct {
	mime string
	sig  []byte
	at   int
}{
	{"image/png", []byte{0x89, 0x50, 0x4e, 0x47}, 0},
	{"image/jpeg", []byte{0xff, 0xd8, 0xff}, 0},
	{"image/gif", []byte{0x47, 0x49, 0x46}, 0},
	{"image/webp", []byte{0x57, 0x45, 0x42, 0x50}, 8},
	{"image/heic", []byte{0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69}, 4},
}

var imageExt = map[string]string{"image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/heic": "heic"}

func imageType(b []byte) string {
	for _, m := range imageMagic {
		if len(b) >= m.at+len(m.sig) && bytes.Equal(b[m.at:m.at+len(m.sig)], m.sig) {
			return m.mime
		}
	}
	return ""
}

// handleCapture: one-shot capture for scripts and the iOS Shortcut.
func (s *Server) handleCapture(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		Text     string `json:"text"`
		Content  string `json:"content"`
		Filename string `json:"filename"`
		App      string `json:"app"`
	}
	if err := readJSON(r, &body); err != nil {
		return httpErr(400, `Send JSON: { "text": "…", "content": "<base64>" }`)
	}
	var data []byte
	if body.Content != "" {
		var err error
		if data, err = base64.StdEncoding.DecodeString(body.Content); err != nil {
			if data, err = base64.RawStdEncoding.DecodeString(body.Content); err != nil {
				return httpErr(400, "content must be base64")
			}
		}
	}
	mime := ""
	if len(data) > 0 {
		mime = imageType(data)
	}
	sharedText, sharedURL := "", ""
	if len(data) > 0 && mime == "" {
		sharedText = strings.TrimSpace(strings.ToValidUTF8(string(data), ""))
		if fields := strings.Fields(sharedText); len(fields) > 0 {
			sharedURL = cleanURL(fields[0])
			if !strings.Contains(fields[0], ".") {
				sharedURL = ""
			}
		}
	}
	text := strings.TrimSpace(body.Text)
	if text == "" {
		if mime != "" {
			text = "Shared screenshot"
		} else {
			text = truncRunes(strings.SplitN(sharedText, "\n", 2)[0], 120)
		}
	}
	if text == "" {
		return httpErr(400, "Nothing to add: send some text or an image")
	}
	app := strings.TrimSpace(body.App)
	parsed := parseQuickAdd(text, time.Now())
	for i := range parsed {
		if len(parsed[i].Apps) == 0 && app != "" {
			parsed[i].Apps = []string{app}
		}
		if sharedText != "" && sharedURL == "" {
			if parsed[i].Description != "" {
				parsed[i].Description += "\n\n" + sharedText
			} else {
				parsed[i].Description = sharedText
			}
		}
	}
	items := cleanNewIssues(parsed)
	if len(items) == 0 {
		return httpErr(400, "Nothing to add (each issue needs a title)")
	}
	u := userFrom(r)
	ids, _, err := s.createIssues(r.Context(), items, u.ID)
	if err != nil {
		return err
	}
	s.afterIssuesCreated(ids, u.ID)
	origin := s.origin(r)
	urls := []string{}
	for _, id := range ids {
		urls = append(urls, fmt.Sprintf("%s/issues/%d", origin, id))
		if sharedURL != "" {
			if err := s.addLink(r.Context(), id, sharedURL, nil, u.ID); err != nil {
				return err
			}
		}
		if mime != "" && s.s3.enabled() {
			name := body.Filename
			if name == "" {
				name = "capture." + imageExt[mime]
			}
			if err := s.storeAttachments(r.Context(), id, []upload{{name, mime, data}}, u.ID); err != nil {
				return err
			}
		}
	}
	message := fmt.Sprintf("Added %d issues", len(ids))
	if len(ids) == 1 {
		message = fmt.Sprintf("Added #%d", ids[0])
	}
	res := map[string]any{"ids": ids, "urls": urls, "message": message}
	if mime != "" && !s.s3.enabled() {
		res["warning"] = "Image not attached: S3 is not configured"
	}
	writeJSON(w, 200, res)
	return nil
}

// ---------- views, today, trash, dashboard, done ----------

func (s *Server) handleListViews(w http.ResponseWriter, r *http.Request) error {
	views, err := s.listViews(r.Context(), userFrom(r).ID)
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]any{"views": views})
	return nil
}

func (s *Server) handleSaveView(w http.ResponseWriter, r *http.Request) error {
	var body struct{ Name, Query string }
	if err := readJSON(r, &body); err != nil {
		return err
	}
	name := truncRunes(strings.TrimSpace(body.Name), 40)
	if name == "" {
		return httpErr(400, "Give the view a name")
	}
	if body.Query != "" && !strings.HasPrefix(body.Query, "?") {
		return httpErr(400, "Invalid view query")
	}
	_, err := s.db.Exec(r.Context(), `insert into saved_views (user_id, name, query) values ($1, $2, $3)
		on conflict (user_id, lower(name)) do update set query = excluded.query`, userFrom(r).ID, name, body.Query)
	if err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleDeleteView(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	if _, err := s.db.Exec(r.Context(), "delete from saved_views where id = $1 and user_id = $2", id, userFrom(r).ID); err != nil {
		return err
	}
	return ok(w)
}

func readIssueID(r *http.Request) (int, error) {
	var body struct {
		IssueID int `json:"issueId"`
	}
	if err := readJSON(r, &body); err != nil {
		return 0, err
	}
	if !validID(body.IssueID) {
		return 0, httpErr(400, "Invalid issue ID")
	}
	return body.IssueID, nil
}

func (s *Server) handleTodayAdd(w http.ResponseWriter, r *http.Request) error {
	id, err := readIssueID(r)
	if err != nil {
		return err
	}
	if err := s.addToToday(r.Context(), userFrom(r).ID, id); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleTodayRemove(w http.ResponseWriter, r *http.Request) error {
	id, err := readIssueID(r)
	if err != nil {
		return err
	}
	if err := s.removeFromToday(r.Context(), userFrom(r).ID, id); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleTodayReorder(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		IDs []int `json:"ids"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	seen := map[int]bool{}
	for _, id := range body.IDs {
		if !validID(id) || seen[id] {
			return httpErr(400, "Expected a list of unique issue IDs")
		}
		seen[id] = true
	}
	if err := s.reorderToday(r.Context(), userFrom(r).ID, body.IDs); err != nil {
		return err
	}
	return ok(w)
}

func queryInt(r *http.Request, key string, def, maxV int) int {
	n, err := strconv.Atoi(r.URL.Query().Get(key))
	if err != nil || n <= 0 {
		return def
	}
	return min(n, maxV)
}

func (s *Server) handleListTrash(w http.ResponseWriter, r *http.Request) error {
	page := queryInt(r, "page", 1, 1_000_000)
	list, total, err := s.listTrash(r.Context(), page)
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]any{"issues": list, "total": total, "page": page, "pageSize": trashPageSize, "retentionDays": trashDays})
	return nil
}

func (s *Server) handleRestore(w http.ResponseWriter, r *http.Request) error {
	ids, err := readIDs(r)
	if err != nil {
		return err
	}
	restored, err := s.restoreIssues(r.Context(), ids, userFrom(r).ID)
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]any{"ids": restored})
	return nil
}

func (s *Server) handleDashboard(w http.ResponseWriter, r *http.Request) error {
	data, err := s.dashboard(r.Context(), userFrom(r).ID)
	if err != nil {
		return err
	}
	writeJSON(w, 200, data)
	return nil
}

func (s *Server) handleDone(w http.ResponseWriter, r *http.Request) error {
	weeks := queryInt(r, "weeks", 4, doneMaxWeeks)
	data, err := s.listDone(r.Context(), userFrom(r).ID, weeks, strings.TrimSpace(r.URL.Query().Get("app")))
	if err != nil {
		return err
	}
	writeJSON(w, 200, data)
	return nil
}

// ---------- apps, statuses, milestones ----------

func (s *Server) handleCreateApp(w http.ResponseWriter, r *http.Request) error {
	var body struct{ Name, Color string }
	if err := readJSON(r, &body); err != nil {
		return err
	}
	name := toAppName(body.Name)
	if name == "" {
		return httpErr(400, "App names use a–z, 0–9, dot, dash or underscore")
	}
	if err := s.createApp(r.Context(), name, body.Color); err != nil {
		return err
	}
	writeJSON(w, 200, map[string]any{"ok": true, "name": name})
	return nil
}

func (s *Server) handleUpdateApp(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var patch map[string]json.RawMessage
	if err := readJSON(r, &patch); err != nil {
		return err
	}
	if err := s.updateApp(r.Context(), id, patch); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleDeleteApp(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	deleted, err := s.deleteApp(r.Context(), id)
	if err != nil {
		return err
	}
	if !deleted {
		return httpErr(409, "App still has issues or milestones — archive it instead")
	}
	return ok(w)
}

func (s *Server) handleCreateStatus(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		Name     string `json:"name"`
		IsClosed bool   `json:"isClosed"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	if strings.TrimSpace(body.Name) == "" {
		return httpErr(400, "Name required")
	}
	if err := s.createStatus(r.Context(), strings.TrimSpace(body.Name), body.IsClosed); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleUpdateStatus(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var patch map[string]json.RawMessage
	if err := readJSON(r, &patch); err != nil {
		return err
	}
	if raw, has := patch["move"]; has {
		var d int
		if json.Unmarshal(raw, &d) != nil || (d != 1 && d != -1) {
			return httpErr(400, "move must be -1 or 1")
		}
		if err := s.moveStatus(r.Context(), id, d); err != nil {
			return err
		}
		return ok(w)
	}
	if err := s.updateStatus(r.Context(), id, patch); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleDeleteStatus(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	deleted, err := s.deleteStatus(r.Context(), id)
	if err != nil {
		return err
	}
	if !deleted {
		return httpErr(409, "Pick another default status before deleting this one")
	}
	return ok(w)
}

func (s *Server) handleCreateMilestone(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		AppID       int     `json:"appId"`
		Name        string  `json:"name"`
		DueDate     *string `json:"dueDate"`
		Description string  `json:"description"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	if !validID(body.AppID) {
		return httpErr(400, "Pick the app this milestone belongs to")
	}
	name := truncRunes(strings.TrimSpace(body.Name), milestoneNameMax)
	if name == "" {
		return httpErr(400, "Milestone name is empty")
	}
	if len([]rune(body.Description)) > milestoneDescriptionMax {
		return httpErr(400, "Keep the description to 20,000 characters")
	}
	if body.DueDate != nil && filterDate(*body.DueDate) == "" {
		body.DueDate = nil
	}
	id, err := s.createMilestone(r.Context(), body.AppID, name, body.DueDate, body.Description)
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]int{"id": id})
	return nil
}

func (s *Server) handleGetMilestone(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	m, err := s.getMilestone(r.Context(), id)
	if err != nil {
		return err
	}
	if m == nil {
		return httpErr(404, "Milestone not found")
	}
	scopes, err := s.listHillScopes(r.Context(), id)
	if err != nil {
		return err
	}
	updates, err := s.listHillUpdates(r.Context(), id)
	if err != nil {
		return err
	}
	issues, err := s.milestoneIssues(r.Context(), id)
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]any{"milestone": m, "scopes": scopes, "updates": updates, "issues": issues})
	return nil
}

// handleFinishMilestone marks a milestone done; its open issues move to `moveTo` (a milestone name in
// the same app, created if new) or leave the milestone when it's empty.
func (s *Server) handleFinishMilestone(w http.ResponseWriter, r *http.Request) error {
	u := userFrom(r)
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var body struct {
		MoveTo string `json:"moveTo"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	moved, err := s.finishMilestone(r.Context(), id, body.MoveTo, u.ID)
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]int{"moved": moved})
	return nil
}

func (s *Server) handleUpdateMilestone(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var patch map[string]json.RawMessage
	if err := readJSON(r, &patch); err != nil {
		return err
	}
	if err := s.updateMilestone(r.Context(), id, patch); err != nil {
		return err
	}
	return ok(w)
}

// handleDeleteMilestone: issues keep existing, just without a milestone.
func (s *Server) handleDeleteMilestone(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	if _, err := s.db.Exec(r.Context(), "delete from milestones where id = $1", id); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleSaveHill(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	var in hillInput
	if err := readJSON(r, &in); err != nil {
		return httpErr(400, "Invalid Hill Chart update")
	}
	if err := s.saveHillUpdate(r.Context(), id, in, userFrom(r).ID); err != nil {
		return err
	}
	return ok(w)
}

// ---------- settings, notifications, push ----------

func (s *Server) handleSettings(w http.ResponseWriter, r *http.Request) error {
	ctx, u := r.Context(), userFrom(r)
	rows, err := s.db.Query(ctx, "select id, name, created_at, last_used_at from api_tokens where user_id = $1 order by created_at desc", u.ID)
	if err != nil {
		return err
	}
	type token struct {
		ID         int        `json:"id"`
		Name       string     `json:"name"`
		CreatedAt  time.Time  `json:"createdAt"`
		LastUsedAt *time.Time `json:"lastUsedAt"`
	}
	tokens := []token{}
	for rows.Next() {
		var t token
		if err := rows.Scan(&t.ID, &t.Name, &t.CreatedAt, &t.LastUsedAt); err != nil {
			rows.Close()
			return err
		}
		tokens = append(tokens, t)
	}
	rows.Close()
	notify, err := s.getPrefs(ctx, u.ID)
	if err != nil {
		return err
	}
	devices, err := s.listDevices(ctx, u.ID)
	if err != nil {
		return err
	}
	keys, err := s.vapid(ctx)
	if err != nil {
		return err
	}
	origin := s.origin(r)
	res := map[string]any{"tokens": tokens, "captureUrl": origin + "/api/capture", "mcpUrl": origin + "/api/mcp",
		"notify": notify, "devices": devices, "pushKey": keys.PublicKey, "users": []any{}, "invites": []any{}, "backup": nil}
	if u.Role == "admin" {
		type userRow struct {
			User
			CreatedAt time.Time `json:"createdAt"`
		}
		users := []userRow{}
		rows, err := s.db.Query(ctx, "select id, email, name, role, created_at from users order by created_at")
		if err != nil {
			return err
		}
		for rows.Next() {
			var x userRow
			if err := rows.Scan(&x.ID, &x.Email, &x.Name, &x.Role, &x.CreatedAt); err != nil {
				rows.Close()
				return err
			}
			users = append(users, x)
		}
		rows.Close()
		type invite struct {
			ID        int       `json:"id"`
			Email     *string   `json:"email"`
			Role      string    `json:"role"`
			CreatedAt time.Time `json:"createdAt"`
			ExpiresAt time.Time `json:"expiresAt"`
		}
		invites := []invite{}
		rows, err = s.db.Query(ctx, `select id, email, role, created_at, expires_at from invites
			where used_at is null and expires_at > now() order by created_at desc`)
		if err != nil {
			return err
		}
		for rows.Next() {
			var x invite
			if err := rows.Scan(&x.ID, &x.Email, &x.Role, &x.CreatedAt, &x.ExpiresAt); err != nil {
				rows.Close()
				return err
			}
			invites = append(invites, x)
		}
		rows.Close()
		backup, err := s.backupStatus(ctx)
		if err != nil {
			return err
		}
		res["users"], res["invites"], res["backup"] = users, invites, backup
	}
	writeJSON(w, 200, res)
	return nil
}

func (s *Server) handleNotifications(w http.ResponseWriter, r *http.Request) error {
	u := userFrom(r)
	before := 0
	if raw := r.URL.Query().Get("before"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || !validID(n) {
			return httpErr(400, "Invalid notification cursor")
		}
		before = n
	}
	unread, err := s.unreadCount(r.Context(), u.ID)
	if err != nil {
		return err
	}
	if r.URL.Query().Get("count") == "1" {
		writeJSON(w, 200, map[string]any{"unreadCount": unread})
		return nil
	}
	items, next, err := s.listNotifications(r.Context(), u.ID, before)
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]any{"items": items, "nextCursor": next, "unreadCount": unread})
	return nil
}

func (s *Server) handleMarkRead(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		ID      *int `json:"id"`
		Through *int `json:"through"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	if (body.ID == nil) == (body.Through == nil) {
		return httpErr(400, "Provide id or through")
	}
	u := userFrom(r)
	cond, v := "id = $2", body.ID
	if body.Through != nil {
		cond, v = "id <= $2", body.Through
	}
	if !validID(*v) {
		return httpErr(400, "Invalid notification id")
	}
	if _, err := s.db.Exec(r.Context(), `update notifications set read_at = now()
		where user_id = $1 and read_at is null and created_at >= now() - interval '30 days' and `+cond, u.ID, *v); err != nil {
		return err
	}
	unread, err := s.unreadCount(r.Context(), u.ID)
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]int{"unreadCount": unread})
	return nil
}

func (s *Server) handlePushPrefs(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		Prefs    map[string]json.RawMessage `json:"prefs"`
		Timezone string                     `json:"timezone"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	if err := s.savePrefs(r.Context(), userFrom(r).ID, body.Prefs, body.Timezone); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleSubscribe(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		Subscription struct {
			Endpoint string `json:"endpoint"`
			Keys     struct {
				P256dh string `json:"p256dh"`
				Auth   string `json:"auth"`
			} `json:"keys"`
		} `json:"subscription"`
		Device   string `json:"device"`
		Timezone string `json:"timezone"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	sub := body.Subscription
	if !strings.HasPrefix(sub.Endpoint, "https://") || sub.Keys.P256dh == "" || sub.Keys.Auth == "" {
		return httpErr(400, "Invalid push subscription")
	}
	u := userFrom(r)
	var device *string
	if d := body.Device; d != "" {
		if utf8.RuneCountInString(d) > 80 {
			d = truncRunes(d, 80)
		}
		device = &d
	}
	if _, err := s.db.Exec(r.Context(), `insert into push_subscriptions (user_id, endpoint, p256dh, auth, device)
		values ($1, $2, $3, $4, $5) on conflict (endpoint) do update
		set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device`,
		u.ID, sub.Endpoint, sub.Keys.P256dh, sub.Keys.Auth, device); err != nil {
		return err
	}
	if isTimezone(body.Timezone) {
		if err := s.savePrefs(r.Context(), u.ID, nil, body.Timezone); err != nil {
			return err
		}
	}
	return ok(w)
}

func (s *Server) handleUnsubscribe(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		Endpoint string `json:"endpoint"`
		ID       int    `json:"id"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	u := userFrom(r)
	var err error
	if body.Endpoint != "" {
		_, err = s.db.Exec(r.Context(), "delete from push_subscriptions where user_id = $1 and endpoint = $2", u.ID, body.Endpoint)
	} else if body.ID > 0 {
		_, err = s.db.Exec(r.Context(), "delete from push_subscriptions where user_id = $1 and id = $2", u.ID, body.ID)
	}
	if err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handlePushTest(w http.ResponseWriter, r *http.Request) error {
	var body struct{ Kind string }
	_ = readJSON(r, &body)
	u := userFrom(r)
	ctx := r.Context()
	var p PushPayload
	if body.Kind == "digest" {
		var tz *string
		_ = s.db.QueryRow(ctx, "select timezone from users where id = $1", u.ID).Scan(&tz)
		zone := "UTC"
		if tz != nil {
			zone = *tz
		}
		date, _ := localNow(zone, time.Now())
		d, err := s.digestFor(ctx, date)
		if err != nil {
			return err
		}
		if d != nil {
			p = *d
		} else {
			p = PushPayload{"☀️ Today", "Nothing due, overdue or on fire. (A real digest is skipped on days like this.)", "/dashboard", "digest"}
		}
	} else {
		p = PushPayload{"🐞 Notifications work", fmt.Sprintf("This device will get your reminders and alerts, %s.", u.Name), "/settings", "test"}
	}
	if err := s.notifyUsers(ctx, []int{u.ID}, "", p); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleBackup(w http.ResponseWriter, r *http.Request) error {
	info, err := s.runBackup(r.Context())
	if err != nil {
		return httpErr(500, "%s", err.Error())
	}
	writeJSON(w, 200, info)
	return nil
}
