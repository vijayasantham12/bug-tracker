package app

import (
	"context"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Server struct {
	db       *pgxpool.Pool
	cfg      Config
	s3       *Store
	throttle throttle
}

func New(db *pgxpool.Pool, cfg Config) (*Server, error) {
	st, err := newStore(cfg)
	if err != nil {
		return nil, err
	}
	return &Server{db: db, cfg: cfg, s3: st}, nil
}

type ctxKey struct{}

func userFrom(r *http.Request) *User {
	u, _ := r.Context().Value(ctxKey{}).(*User)
	return u
}

// origin is the public origin: PUBLIC_URL, else derived from the (proxied) request.
func (s *Server) origin(r *http.Request) string {
	if s.cfg.PublicURL != "" {
		return s.cfg.PublicURL
	}
	scheme := "http"
	if isHTTPS(r) {
		scheme = "https"
	}
	host := r.Header.Get("X-Forwarded-Host")
	if host == "" {
		host = r.Host
	}
	return scheme + "://" + host
}

var bearerRe = regexp.MustCompile(`^Bearer (\S+)$`)

func isPublic(path string) bool {
	return path == "/healthz" || strings.HasPrefix(path, "/api/auth/") || strings.HasPrefix(path, "/api/invite-tokens/")
}

// withAuth resolves the session cookie (or, for /api/*, a Bearer API token) and guards everything
// that isn't public. Cookie-authenticated writes must come from our own origin (CSRF).
func (s *Server) withAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.Path
		isAPI := strings.HasPrefix(path, "/api/") || strings.HasPrefix(path, "/attachments/")
		if !isAPI && path != "/healthz" {
			next.ServeHTTP(w, r) // SPA files and the share-target redirect; the UI handles sign-in
			return
		}
		var user *User
		viaCookie := false
		if c, err := r.Cookie(sessionCookie); err == nil && c.Value != "" {
			u, extended, err := s.validateSession(r.Context(), c.Value)
			if err != nil {
				h(func(http.ResponseWriter, *http.Request) error { return err })(w, r)
				return
			}
			if u != nil {
				user, viaCookie = u, true
				if extended != nil {
					setSessionCookie(w, r, c.Value, *extended)
				}
			} else {
				clearSessionCookie(w)
			}
		}
		if user == nil && strings.HasPrefix(path, "/api/") {
			if m := bearerRe.FindStringSubmatch(r.Header.Get("Authorization")); m != nil {
				u, err := s.validateAPIToken(r.Context(), m[1])
				if err != nil {
					h(func(http.ResponseWriter, *http.Request) error { return err })(w, r)
					return
				}
				if u == nil {
					msg(w, 401, "Invalid API token")
					return
				}
				user = u
			}
		}
		if (viaCookie || isPublic(path)) && r.Method != http.MethodGet && r.Method != http.MethodHead {
			if o := r.Header.Get("Origin"); o != "" {
				if u, err := url.Parse(o); err != nil || (u.Host != r.Host && u.Host != r.Header.Get("X-Forwarded-Host") &&
					!strings.EqualFold(o, s.cfg.PublicURL)) {
					msg(w, 403, "Cross-site request blocked")
					return
				}
			}
		}
		if user == nil && !isPublic(path) {
			msg(w, 401, "Not signed in")
			return
		}
		if user != nil {
			r = r.WithContext(context.WithValue(r.Context(), ctxKey{}, user))
		}
		next.ServeHTTP(w, r)
	})
}

func adminOnly(fn handlerFunc) handlerFunc {
	return func(w http.ResponseWriter, r *http.Request) error {
		if u := userFrom(r); u == nil || u.Role != "admin" {
			return httpErr(403, "Admins only")
		}
		return fn(w, r)
	}
}

// Handler returns the HTTP handler: the JSON API plus (optionally) the built UI.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	route := func(pattern string, fn handlerFunc) { mux.Handle(pattern, h(fn)) }

	route("GET /healthz", s.handleHealth)

	route("GET /api/auth/state", s.handleAuthState)
	route("POST /api/auth/login", s.handleLogin)
	route("POST /api/auth/setup", s.handleSetup)
	route("POST /api/auth/logout", s.handleLogout)
	route("GET /api/invite-tokens/{token}", s.handleGetInvite)
	route("POST /api/invite-tokens/{token}", s.handleAcceptInvite)

	route("GET /api/bootstrap", s.handleBootstrap)
	route("GET /api/issues", s.handleListIssues)
	route("POST /api/issues", s.handleCreateIssues)
	route("PATCH /api/issues", s.handleBulkUpdate)
	route("DELETE /api/issues", s.handleBulkTrash)
	route("POST /api/issues/similar", s.handleSimilar)
	route("GET /api/issues/{id}", s.handleGetIssue)
	route("PATCH /api/issues/{id}", s.handleUpdateIssue)
	route("DELETE /api/issues/{id}", s.handleTrashIssue)
	route("POST /api/issues/{id}/comments", s.handleAddComment)
	route("DELETE /api/issues/{id}/comments", s.handleDeleteComment)
	route("POST /api/issues/{id}/links", s.handleAddLink)
	route("DELETE /api/issues/{id}/links", s.handleDeleteLink)
	route("POST /api/issues/{id}/relations", s.handleAddRelation)
	route("DELETE /api/issues/{id}/relations", s.handleDeleteRelation)
	route("POST /api/issues/{id}/attachments", s.handleUpload)
	route("DELETE /api/issues/{id}/attachments", s.handleDeleteAttachment)
	route("GET /attachments/{id}", s.handleAttachment)
	route("GET /api/labels", s.handleLabels)
	route("GET /api/search", s.handleSearch)
	route("POST /api/capture", s.handleCapture)

	route("GET /api/views", s.handleListViews)
	route("POST /api/views", s.handleSaveView)
	route("DELETE /api/views/{id}", s.handleDeleteView)
	route("POST /api/today", s.handleTodayAdd)
	route("DELETE /api/today", s.handleTodayRemove)
	route("PATCH /api/today", s.handleTodayReorder)
	route("GET /api/trash", s.handleListTrash)
	route("POST /api/trash", s.handleRestore)
	route("GET /api/dashboard", s.handleDashboard)
	route("GET /api/done", s.handleDone)

	route("POST /api/apps", s.handleCreateApp)
	route("PATCH /api/apps/{id}", s.handleUpdateApp)
	route("DELETE /api/apps/{id}", s.handleDeleteApp)
	route("POST /api/statuses", s.handleCreateStatus)
	route("PATCH /api/statuses/{id}", s.handleUpdateStatus)
	route("DELETE /api/statuses/{id}", s.handleDeleteStatus)
	route("POST /api/milestones", s.handleCreateMilestone)
	route("GET /api/milestones/{id}", s.handleGetMilestone)
	route("PATCH /api/milestones/{id}", s.handleUpdateMilestone)
	route("DELETE /api/milestones/{id}", s.handleDeleteMilestone)
	route("POST /api/milestones/{id}/hill", s.handleSaveHill)
	route("POST /api/milestones/{id}/finish", s.handleFinishMilestone)

	route("GET /api/settings", s.handleSettings)
	route("GET /api/notifications", s.handleNotifications)
	route("PATCH /api/notifications", s.handleMarkRead)
	route("PATCH /api/push/prefs", s.handlePushPrefs)
	route("POST /api/push/subscription", s.handleSubscribe)
	route("DELETE /api/push/subscription", s.handleUnsubscribe)
	route("POST /api/push/test", s.handlePushTest)
	route("POST /api/account/password", s.handleChangePassword)
	route("POST /api/tokens", s.handleCreateToken)
	route("DELETE /api/tokens/{id}", s.handleDeleteToken)
	route("POST /api/invites", adminOnly(s.handleCreateInvite))
	route("DELETE /api/invites/{id}", adminOnly(s.handleDeleteInvite))
	route("PATCH /api/users/{id}", adminOnly(s.handleSetRole))
	route("DELETE /api/users/{id}", adminOnly(s.handleDeleteUser))
	route("POST /api/backup", adminOnly(s.handleBackup))
	route("POST /api/mcp", s.handleMCP)
	mux.HandleFunc("GET /api/mcp", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Allow", "POST")
		w.WriteHeader(405)
	})
	mux.HandleFunc("DELETE /api/mcp", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Allow", "POST")
		w.WriteHeader(405)
	})
	// OS share sheet (manifest share_target) posts here: keep the text, show the share page
	route("POST /share", s.handleShare)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) { msg(w, 404, "Not found") })
	mux.Handle("/", s.spa())
	return s.withAuth(mux)
}

// spa serves the built UI from UI_DIR, falling back to index.html for client-side routes.
func (s *Server) spa() http.Handler {
	dir := s.cfg.UIDir
	index := filepath.Join(dir, "index.html")
	files := http.FileServer(http.Dir(dir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, err := os.Stat(index); err != nil {
			http.Error(w, "UI not built: run `pnpm build` in ui/ (or use the Vite dev server)", 404)
			return
		}
		clean := filepath.Clean("/" + r.URL.Path)
		if fi, err := os.Stat(filepath.Join(dir, clean)); err == nil && !fi.IsDir() {
			if strings.HasPrefix(clean, "/assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			} else if clean == "/sw.js" {
				w.Header().Set("Cache-Control", "no-cache")
			}
			files.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeFile(w, r, index)
	})
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) error {
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	if err := s.db.Ping(ctx); err != nil {
		http.Error(w, "db unavailable", 503)
		return nil
	}
	_, _ = w.Write([]byte("ok"))
	return nil
}

func (s *Server) handleShare(w http.ResponseWriter, r *http.Request) error {
	_ = r.ParseMultipartForm(32 << 20)
	q := url.Values{}
	for _, k := range []string{"title", "text", "url"} {
		if v := r.FormValue(k); v != "" {
			q.Set(k, v)
		}
	}
	http.Redirect(w, r, "/share?"+q.Encode(), http.StatusSeeOther)
	return nil
}
