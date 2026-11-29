package app

import (
	"fmt"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// ---------- app names: lowercase, no spaces (see ui/src/lib/appname.ts) ----------

const appNameMax = 40

var (
	appNameBad   = regexp.MustCompile(`[^a-z0-9._-]+`)
	appNameDash  = regexp.MustCompile(`-{2,}`)
	appNameLead  = regexp.MustCompile(`^[._-]+`)
	appNameTrail = regexp.MustCompile(`[._-]+$`)
)

// toAppName: "Admin Panel" → "admin-panel"; "" when nothing usable is left.
func toAppName(input string) string {
	name := strings.ToLower(input)
	name = appNameBad.ReplaceAllString(name, "-")
	name = appNameDash.ReplaceAllString(name, "-")
	name = appNameLead.ReplaceAllString(name, "")
	if len(name) > appNameMax {
		name = name[:appNameMax]
	}
	return appNameTrail.ReplaceAllString(name, "")
}

// ---------- enums ----------

var (
	issueTypes   = []string{"bug", "feature", "task", "improvement"}
	sizes        = []string{"xs", "s", "m", "l", "xl"}
	severities   = []string{"critical", "major", "minor", "trivial"}
	environments = []string{"production", "staging", "local"}
	repeats      = []string{"daily", "weekly", "monthly", "quarterly", "yearly"}
	priorityName = []string{"Urgent", "High", "Normal", "Low"}
)

var repeatInterval = map[string]string{
	"daily": "1 day", "weekly": "1 week", "monthly": "1 month", "quarterly": "3 months", "yearly": "1 year",
}

// ---------- quick add (see ui/src/lib/quickadd.ts) ----------

var typePrefix = map[string]string{
	"bug": "bug", "b": "bug", "fix": "bug",
	"feat": "feature", "feature": "feature", "f": "feature",
	"task": "task", "t": "task", "chore": "task",
	"imp": "improvement", "improve": "improvement", "improvement": "improvement", "enh": "improvement",
}

var priorityWord = map[string]int{
	"0": 0, "p0": 0, "u": 0, "urgent": 0,
	"1": 1, "p1": 1, "h": 1, "high": 1,
	"2": 2, "p2": 2, "n": 2, "normal": 2, "med": 2,
	"3": 3, "p3": 3, "l": 3, "low": 3,
}

var (
	bulletRe   = regexp.MustCompile(`^(?:[-*•]|\d+[.)])\s+(?:\[[ xX]\]\s+)?`)
	prefixRe   = regexp.MustCompile(`^(\w+):\s*`)
	appTokRe   = regexp.MustCompile(`^@[\w.-]+$`)
	msTokRe    = regexp.MustCompile(`^\^[\w.-]+$`)
	sizeTokRe  = regexp.MustCompile(`^~(\w+)$`)
	dueTokRe   = regexp.MustCompile(`^\*(\S+)$`)
	labelTokRe = regexp.MustCompile(`^\+[\w./-]+$`)
	prioTokRe  = regexp.MustCompile(`^!(\w+)$`)
)

// NewSubtask is created under each issue made from its parent item.
type NewSubtask struct {
	Title       string   `json:"title"`
	Description string   `json:"description"`
	Type        string   `json:"type,omitempty"`
	Priority    *int     `json:"priority,omitempty"`
	Labels      []string `json:"labels"`
	Size        string   `json:"size,omitempty"`
	DueDate     string   `json:"dueDate,omitempty"`
}

// NewIssue: apps are names (unknown ones are created); none means Inbox.
type NewIssue struct {
	NewSubtask
	Apps      []string     `json:"apps"`
	Milestone string       `json:"milestone,omitempty"`
	ParentID  *int         `json:"parentId,omitempty"`
	StatusID  *int         `json:"statusId,omitempty"`
	Subtasks  []NewSubtask `json:"subtasks,omitempty"`
}

// parseLine parses one quick-add line, e.g. `bug: checkout crashes @shop !high +safari -- only on iOS`.
func parseLine(line string, today time.Time) *NewIssue {
	text := bulletRe.ReplaceAllString(strings.TrimSpace(line), "")
	if text == "" {
		return nil
	}
	description := ""
	if sep := strings.Index(text, " -- "); sep >= 0 {
		description = strings.TrimSpace(text[sep+4:])
		text = text[:sep]
	}
	typ := ""
	if m := prefixRe.FindStringSubmatch(text); m != nil {
		if t, ok := typePrefix[strings.ToLower(m[1])]; ok {
			typ = t
			text = text[len(m[0]):]
		}
	}
	var apps, labels, words []string
	var priority *int
	var milestone, size, due string
	for _, w := range strings.Fields(text) {
		if appTokRe.MatchString(w) {
			if a := toAppName(w[1:]); a != "" {
				if !slices.Contains(apps, a) {
					apps = append(apps, a)
				}
				continue
			}
		}
		if msTokRe.MatchString(w) {
			milestone = w[1:]
			continue
		}
		if m := sizeTokRe.FindStringSubmatch(w); m != nil && slices.Contains(sizes, strings.ToLower(m[1])) {
			size = strings.ToLower(m[1])
			continue
		}
		if m := dueTokRe.FindStringSubmatch(w); m != nil {
			if d := parseDue(m[1], today); d != "" {
				due = d
				continue
			}
		}
		if labelTokRe.MatchString(w) {
			l := strings.ToLower(w[1:])
			if !slices.Contains(labels, l) {
				labels = append(labels, l)
			}
			continue
		}
		if m := prioTokRe.FindStringSubmatch(w); m != nil {
			if p, ok := priorityWord[strings.ToLower(m[1])]; ok {
				priority = &p
				continue
			}
		}
		words = append(words, w)
	}
	title := strings.TrimSpace(strings.Join(words, " "))
	if title == "" {
		return nil
	}
	if labels == nil {
		labels = []string{}
	}
	if apps == nil {
		apps = []string{}
	}
	return &NewIssue{
		NewSubtask: NewSubtask{Title: title, Description: description, Type: typ, Priority: priority,
			Labels: labels, Size: size, DueDate: due},
		Apps:      apps,
		Milestone: milestone,
	}
}

func parseQuickAdd(input string, today time.Time) []NewIssue {
	var out []NewIssue
	for _, line := range strings.Split(input, "\n") {
		if it := parseLine(line, today); it != nil {
			out = append(out, *it)
		}
	}
	return out
}

var (
	weekdays = []string{"sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"}
	months   = []string{"january", "february", "march", "april", "may", "june", "july", "august",
		"september", "october", "november", "december"}
	relDueRe  = regexp.MustCompile(`^(\d{1,3})([dw])$`)
	lettersRe = regexp.MustCompile(`^[a-z]+$`)
	mdRe      = regexp.MustCompile(`^([a-z]+)(\d{1,2})$`)
	dmRe      = regexp.MustCompile(`^(\d{1,2})([a-z]+)$`)
	ymdRe     = regexp.MustCompile(`^(\d{4})-(\d{2})-(\d{2})$`)
)

func nameIndex(names []string, word string) int {
	if len(word) < 3 {
		return -1
	}
	for i, n := range names {
		if strings.HasPrefix(n, word) {
			return i
		}
	}
	return -1
}

func isoDate(t time.Time) string { return t.Format("2006-01-02") }

// parseDue: `today`, `tomorrow`, `3d`, `2w`, `fri` (next one, never today), `nov5`, `5nov`, `2026-11-05`.
func parseDue(token string, today time.Time) string {
	t := strings.ToLower(token)
	y, m, d := today.Date()
	plus := func(days int) string { return isoDate(time.Date(y, m, d+days, 0, 0, 0, 0, time.Local)) }
	switch t {
	case "today", "tod":
		return plus(0)
	case "tomorrow", "tmr", "tom":
		return plus(1)
	}
	if r := relDueRe.FindStringSubmatch(t); r != nil {
		n, _ := strconv.Atoi(r[1])
		if r[2] == "w" {
			n *= 7
		}
		return plus(n)
	}
	if lettersRe.MatchString(t) {
		if wd := nameIndex(weekdays, t); wd >= 0 {
			return plus(((wd-int(today.Weekday())+6)%7 + 1))
		}
	}
	monthName, day := "", 0
	if r := mdRe.FindStringSubmatch(t); r != nil {
		monthName = r[1]
		day, _ = strconv.Atoi(r[2])
	} else if r := dmRe.FindStringSubmatch(t); r != nil {
		monthName = r[2]
		day, _ = strconv.Atoi(r[1])
	}
	if monthName != "" {
		if mi := nameIndex(months, monthName); mi >= 0 {
			month := time.Month(mi + 1)
			valid := func(year int) bool { return time.Date(year, month, day, 0, 0, 0, 0, time.Local).Day() == day }
			if day < 1 || !valid(y) {
				return ""
			}
			cand := time.Date(y, month, day, 0, 0, 0, 0, time.Local)
			if cand.Before(time.Date(y, m, d, 0, 0, 0, 0, time.Local)) {
				cand = time.Date(y+1, month, day, 0, 0, 0, 0, time.Local)
			}
			return isoDate(cand)
		}
	}
	if r := ymdRe.FindStringSubmatch(t); r != nil {
		yy, _ := strconv.Atoi(r[1])
		mm, _ := strconv.Atoi(r[2])
		dd, _ := strconv.Atoi(r[3])
		if time.Date(yy, time.Month(mm), dd, 0, 0, 0, 0, time.Local).Month() == time.Month(mm) {
			return t
		}
	}
	return ""
}

// ---------- validation of untrusted create payloads (see validate.ts) ----------

var dateRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

const maxSubtasks = 50

func cleanFields(it NewSubtask, fallbackType string) NewSubtask {
	it.Title = strings.TrimSpace(it.Title)
	if !slices.Contains(issueTypes, it.Type) {
		it.Type = fallbackType
	}
	if it.Priority != nil && (*it.Priority < 0 || *it.Priority > 3) {
		it.Priority = nil
	}
	labels := []string{}
	for _, l := range it.Labels {
		if l = strings.ToLower(strings.TrimSpace(l)); l != "" {
			labels = append(labels, l)
		}
	}
	it.Labels = labels
	if !dateRe.MatchString(it.DueDate) {
		it.DueDate = ""
	}
	if !slices.Contains(sizes, it.Size) {
		it.Size = ""
	}
	return it
}

// cleanNewIssues: titled items only; an empty app list goes to Inbox.
func cleanNewIssues(items []NewIssue) []NewIssue {
	var out []NewIssue
	for _, it := range items {
		apps := []string{}
		for _, a := range it.Apps {
			if n := toAppName(a); n != "" && !slices.Contains(apps, n) {
				apps = append(apps, n)
			}
		}
		fallback := "task"
		if len(apps) > 0 {
			fallback = "bug"
		}
		it.NewSubtask = cleanFields(it.NewSubtask, fallback)
		it.Apps = apps
		it.Milestone = strings.TrimSpace(it.Milestone)
		if it.ParentID != nil && !validID(*it.ParentID) {
			it.ParentID = nil
		}
		subs := []NewSubtask{}
		for i, s := range it.Subtasks {
			if i >= maxSubtasks {
				break
			}
			if s = cleanFields(s, "task"); s.Title != "" {
				subs = append(subs, s)
			}
		}
		it.Subtasks = subs
		if it.Title != "" {
			out = append(out, it)
		}
	}
	return out
}

// cleanURL: only http(s) URLs; a bare "github.com/x" gets https:// in front.
func cleanURL(input string) string {
	raw := strings.TrimSpace(input)
	if raw == "" {
		return ""
	}
	if !regexp.MustCompile(`(?i)^[a-z][a-z0-9+.-]*:`).MatchString(raw) {
		raw = "https://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return ""
	}
	return u.String()
}

// ---------- list filters (see ui/src/lib/filters.ts) ----------

var sorts = []string{"id", "title", "app", "status", "priority", "type", "milestone", "size", "updated", "created"}

const pageSize = 100

type Filters struct {
	Apps       []string
	Inbox      bool
	DateField  string
	DateFrom   string
	DateTo     string
	Status     string
	Types      []string
	Priorities []int
	Label      string
	Milestone  string
	Severities []string
	Envs       []string
	Parent     int
	Sizes      []string
	Overdue    bool
	DueWeek    bool
	Blocked    bool
	Aging      bool
	Upcoming   bool
	Q          string
	Sort       string
	Dir        string
	Page       int
	Limit      int
}

func filterDate(v string) string {
	if !dateRe.MatchString(v) || strings.HasPrefix(v, "0000") {
		return ""
	}
	t, err := time.Parse("2006-01-02", v)
	if err != nil || t.Format("2006-01-02") != v {
		return ""
	}
	return v
}

func splitList(v string) []string {
	var out []string
	for _, s := range strings.Split(v, ",") {
		if s != "" {
			out = append(out, s)
		}
	}
	return out
}

func filterIn(list []string, allowed []string) []string {
	var out []string
	for _, v := range list {
		if slices.Contains(allowed, v) {
			out = append(out, v)
		}
	}
	return out
}

var msFilterRe = regexp.MustCompile(`^(none|\d+)$`)

func parseFilters(q url.Values) Filters {
	f := Filters{Inbox: q.Get("inbox") == "1"}
	if !f.Inbox {
		f.Apps = splitList(q.Get("app"))
	}
	f.DateFrom, f.DateTo = filterDate(q.Get("from")), filterDate(q.Get("to"))
	if f.DateFrom != "" && f.DateTo != "" && f.DateFrom > f.DateTo {
		f.DateFrom, f.DateTo = f.DateTo, f.DateFrom
	}
	f.DateField = q.Get("date")
	if !slices.Contains([]string{"created", "updated", "due", "closed"}, f.DateField) {
		f.DateField = "created"
	}
	f.Status = q.Get("status")
	if f.Status == "" {
		f.Status = "open"
	}
	f.Types = filterIn(splitList(q.Get("type")), issueTypes)
	for _, p := range splitList(q.Get("p")) {
		if n, err := strconv.Atoi(p); err == nil && n >= 0 && n <= 3 {
			f.Priorities = append(f.Priorities, n)
		}
	}
	f.Label = q.Get("label")
	if msFilterRe.MatchString(q.Get("ms")) {
		f.Milestone = q.Get("ms")
	}
	f.Severities = filterIn(splitList(q.Get("sev")), severities)
	f.Envs = filterIn(splitList(q.Get("env")), environments)
	if p, err := strconv.ParseFloat(q.Get("parent"), 64); err == nil && p > 0 && p <= 2147483647 {
		f.Parent = int(p)
	}
	f.Sizes = filterIn(splitList(q.Get("size")), sizes)
	f.Overdue = q.Get("due") == "overdue"
	f.DueWeek = q.Get("due") == "week"
	f.Blocked = q.Get("blocked") == "1"
	f.Aging = q.Get("aging") == "1"
	f.Upcoming = q.Get("upcoming") == "1"
	f.Q = q.Get("q")
	f.Sort = q.Get("sort")
	if !slices.Contains(sorts, f.Sort) {
		f.Sort = "id"
	}
	f.Dir = "desc"
	if q.Get("dir") == "asc" {
		f.Dir = "asc"
	}
	f.Page = 1
	if n, err := strconv.Atoi(q.Get("page")); err == nil && n > 1 && n <= 100000 {
		f.Page = n
	}
	// bigger pages for the grouped list and board (default pageSize)
	if n, err := strconv.Atoi(q.Get("limit")); err == nil && n > 0 {
		f.Limit = min(n, 500)
	}
	return f
}

func defaultFilters() Filters { return parseFilters(url.Values{}) }

func plural(n int, word string) string {
	if n == 1 {
		return fmt.Sprintf("%d %s", n, word)
	}
	return fmt.Sprintf("%d %ss", n, word)
}
