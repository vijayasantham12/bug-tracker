package app

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/scrypt"
)

const (
	sessionCookie  = "session"
	sessionDays    = 30
	inviteDays     = 7
	minPassword    = 8
	apiTokenPrefix = "bt_"
)

type User struct {
	ID    int    `json:"id"`
	Email string `json:"email"`
	Name  string `json:"name"`
	Role  string `json:"role"`
}

// ---------- passwords: same format as the old Node app, so existing accounts keep working ----------

func hashPassword(password string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	hash, err := scrypt.Key([]byte(password), salt, 16384, 8, 1, 64)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("scrypt$16384$8$1$%s$%s", base64.StdEncoding.EncodeToString(salt), base64.StdEncoding.EncodeToString(hash)), nil
}

func verifyPassword(password, stored string) bool {
	p := strings.Split(stored, "$")
	if len(p) != 6 || p[0] != "scrypt" {
		return false
	}
	n, _ := strconv.Atoi(p[1])
	r, _ := strconv.Atoi(p[2])
	par, _ := strconv.Atoi(p[3])
	salt, err1 := base64.StdEncoding.DecodeString(p[4])
	expected, err2 := base64.StdEncoding.DecodeString(p[5])
	if err1 != nil || err2 != nil || n == 0 || r == 0 || par == 0 {
		return false
	}
	actual, err := scrypt.Key([]byte(password), salt, n, r, par, len(expected))
	return err == nil && subtle.ConstantTimeCompare(actual, expected) == 1
}

// used when the email is unknown so login timing doesn't reveal which emails exist
var dummyHash = func() string { h, _ := hashPassword(newToken()); return h }()

func newToken() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func sha256hex(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:])
}

// ---------- sessions ----------

func (s *Server) createSession(ctx context.Context, userID int) (string, time.Time, error) {
	token := newToken()
	expires := time.Now().Add(sessionDays * 24 * time.Hour)
	_, err := s.db.Exec(ctx, "insert into sessions (id, user_id, expires_at) values ($1, $2, $3)", sha256hex(token), userID, expires)
	return token, expires, err
}

// validateSession returns the user and, when the session was extended, its new expiry.
func (s *Server) validateSession(ctx context.Context, token string) (*User, *time.Time, error) {
	id := sha256hex(token)
	var u User
	var exp time.Time
	err := s.db.QueryRow(ctx, `select u.id, u.email, u.name, u.role, s.expires_at
		from sessions s join users u on u.id = s.user_id where s.id = $1 and s.expires_at > now()`, id).
		Scan(&u.ID, &u.Email, &u.Name, &u.Role, &exp)
	if isNoRows(err) {
		return nil, nil, nil
	}
	if err != nil {
		return nil, nil, err
	}
	// sliding expiry: extend once less than half the lifetime is left
	if time.Until(exp) < sessionDays/2*24*time.Hour {
		next := time.Now().Add(sessionDays * 24 * time.Hour)
		if _, err := s.db.Exec(ctx, "update sessions set expires_at = $1 where id = $2", next, id); err != nil {
			return nil, nil, err
		}
		return &u, &next, nil
	}
	return &u, nil, nil
}

func isHTTPS(r *http.Request) bool {
	return r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}

func setSessionCookie(w http.ResponseWriter, r *http.Request, token string, expires time.Time) {
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: token, Path: "/", HttpOnly: true,
		SameSite: http.SameSiteLaxMode, Secure: isHTTPS(r), Expires: expires})
}

func clearSessionCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: "", Path: "/", HttpOnly: true, MaxAge: -1})
}

// ---------- users ----------

func (s *Server) userCount(ctx context.Context) (int, error) {
	var n int
	err := s.db.QueryRow(ctx, "select count(*)::int from users").Scan(&n)
	return n, err
}

func (s *Server) getUser(ctx context.Context, id int) (*User, error) {
	var u User
	err := s.db.QueryRow(ctx, "select id, email, name, role from users where id = $1", id).Scan(&u.ID, &u.Email, &u.Name, &u.Role)
	return &u, err
}

var emailRe = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)

type accountForm struct {
	Email    string `json:"email"`
	Name     string `json:"name"`
	Password string `json:"password"`
}

func (f *accountForm) validate() error {
	f.Email, f.Name = strings.TrimSpace(f.Email), strings.TrimSpace(f.Name)
	switch {
	case !emailRe.MatchString(f.Email):
		return httpErr(400, "Enter a valid email")
	case f.Name == "":
		return httpErr(400, "Enter your name")
	case len(f.Password) < minPassword:
		return httpErr(400, "Password must be at least %d characters", minPassword)
	}
	return nil
}

// ---------- login throttling (in-memory, per process) ----------

type throttle struct {
	mu sync.Mutex
	m  map[string]struct {
		count int
		until time.Time
	}
}

const maxFailures = 10

func (t *throttle) blocked(key string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	f, ok := t.m[key]
	return ok && f.until.After(time.Now()) && f.count >= maxFailures
}

func (t *throttle) fail(key string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.m == nil {
		t.m = map[string]struct {
			count int
			until time.Time
		}{}
	}
	f, ok := t.m[key]
	if !ok || f.until.Before(time.Now()) {
		f.count, f.until = 0, time.Now().Add(15*time.Minute)
	}
	f.count++
	t.m[key] = f
}

func (t *throttle) clear(key string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	delete(t.m, key)
}

func (s *Server) clientIP(r *http.Request) string {
	if s.cfg.AddressHeader != "" {
		if v := r.Header.Get(s.cfg.AddressHeader); v != "" {
			return strings.TrimSpace(strings.Split(v, ",")[0])
		}
	}
	host := r.RemoteAddr
	if i := strings.LastIndex(host, ":"); i > 0 {
		host = host[:i]
	}
	return host
}

// ---------- API tokens ----------

func (s *Server) validateAPIToken(ctx context.Context, token string) (*User, error) {
	if !strings.HasPrefix(token, apiTokenPrefix) {
		return nil, nil
	}
	var u User
	err := s.db.QueryRow(ctx, `update api_tokens t set last_used_at = now() from users u
		where t.token_hash = $1 and u.id = t.user_id returning u.id, u.email, u.name, u.role`, sha256hex(token)).
		Scan(&u.ID, &u.Email, &u.Name, &u.Role)
	if isNoRows(err) {
		return nil, nil
	}
	return &u, err
}

// ---------- handlers ----------

func (s *Server) handleAuthState(w http.ResponseWriter, r *http.Request) error {
	u := userFrom(r)
	needsSetup := false
	if u == nil {
		n, err := s.userCount(r.Context())
		if err != nil {
			return err
		}
		needsSetup = n == 0
	}
	writeJSON(w, 200, map[string]any{"user": u, "needsSetup": needsSetup})
	return nil
}

func (s *Server) signIn(w http.ResponseWriter, r *http.Request, userID int) error {
	token, exp, err := s.createSession(r.Context(), userID)
	if err != nil {
		return err
	}
	setSessionCookie(w, r, token, exp)
	u, err := s.getUser(r.Context(), userID)
	if err != nil {
		return err
	}
	writeJSON(w, 200, map[string]any{"user": u})
	return nil
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) error {
	var body struct{ Email, Password string }
	if err := readJSON(r, &body); err != nil {
		return err
	}
	email := strings.TrimSpace(body.Email)
	key := s.clientIP(r) + "|" + strings.ToLower(email)
	if s.throttle.blocked(key) {
		return httpErr(429, "Too many attempts — try again in 15 minutes")
	}
	var id int
	var hash string
	err := s.db.QueryRow(r.Context(), "select id, password_hash from users where lower(email) = lower($1)", email).Scan(&id, &hash)
	if err != nil && !isNoRows(err) {
		return err
	}
	if isNoRows(err) {
		verifyPassword(body.Password, dummyHash)
		id = 0
	} else if !verifyPassword(body.Password, hash) {
		id = 0
	}
	if id == 0 {
		s.throttle.fail(key)
		return httpErr(400, "Wrong email or password")
	}
	s.throttle.clear(key)
	return s.signIn(w, r, id)
}

func (s *Server) handleSetup(w http.ResponseWriter, r *http.Request) error {
	var f accountForm
	if err := readJSON(r, &f); err != nil {
		return err
	}
	if err := f.validate(); err != nil {
		return err
	}
	hash, err := hashPassword(f.Password)
	if err != nil {
		return err
	}
	var id int
	err = s.db.QueryRow(r.Context(), `insert into users (email, name, password_hash, role)
		select $1, $2, $3, 'admin' where not exists (select 1 from users) returning id`, f.Email, f.Name, hash).Scan(&id)
	if isNoRows(err) {
		return httpErr(409, "Setup is already done; sign in instead")
	}
	if err != nil {
		return err
	}
	return s.signIn(w, r, id)
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) error {
	if c, err := r.Cookie(sessionCookie); err == nil {
		if _, err := s.db.Exec(r.Context(), "delete from sessions where id = $1", sha256hex(c.Value)); err != nil {
			return err
		}
	}
	clearSessionCookie(w)
	return ok(w)
}

func (s *Server) handleGetInvite(w http.ResponseWriter, r *http.Request) error {
	var email *string
	var role string
	err := s.db.QueryRow(r.Context(), `select email, role from invites
		where token_hash = $1 and used_at is null and expires_at > now()`, sha256hex(r.PathValue("token"))).Scan(&email, &role)
	var invite any
	if err == nil {
		invite = map[string]any{"email": email, "role": role}
	} else if !isNoRows(err) {
		return err
	}
	var signedInAs *string
	if u := userFrom(r); u != nil {
		signedInAs = &u.Email
	}
	writeJSON(w, 200, map[string]any{"invite": invite, "signedInAs": signedInAs})
	return nil
}

func (s *Server) handleAcceptInvite(w http.ResponseWriter, r *http.Request) error {
	var f accountForm
	if err := readJSON(r, &f); err != nil {
		return err
	}
	ctx := r.Context()
	token := sha256hex(r.PathValue("token"))
	var lockedEmail *string
	err := s.db.QueryRow(ctx, "select email from invites where token_hash = $1 and used_at is null and expires_at > now()", token).Scan(&lockedEmail)
	if isNoRows(err) {
		return httpErr(410, "This invite is no longer valid")
	}
	if err != nil {
		return err
	}
	// an invite made for a specific email can only be used with that email
	if lockedEmail != nil {
		f.Email = *lockedEmail
	}
	if err := f.validate(); err != nil {
		return err
	}
	hash, err := hashPassword(f.Password)
	if err != nil {
		return err
	}
	var userID int
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var role string
		err := tx.QueryRow(ctx, `update invites set used_at = now()
			where token_hash = $1 and used_at is null and expires_at > now() returning role`, token).Scan(&role)
		if isNoRows(err) {
			return httpErr(400, "That email already has an account, or the invite was just used")
		}
		if err != nil {
			return err
		}
		var taken bool
		if err := tx.QueryRow(ctx, "select exists(select 1 from users where lower(email) = lower($1))", f.Email).Scan(&taken); err != nil {
			return err
		}
		if taken {
			return httpErr(400, "That email already has an account, or the invite was just used")
		}
		return tx.QueryRow(ctx, "insert into users (email, name, password_hash, role) values ($1, $2, $3, $4) returning id",
			f.Email, f.Name, hash, role).Scan(&userID)
	})
	if err != nil {
		return err
	}
	return s.signIn(w, r, userID)
}

func (s *Server) handleChangePassword(w http.ResponseWriter, r *http.Request) error {
	var body struct{ Current, Next string }
	if err := readJSON(r, &body); err != nil {
		return err
	}
	if len(body.Next) < minPassword {
		return httpErr(400, "New password must be at least %d characters", minPassword)
	}
	u := userFrom(r)
	var hash string
	if err := s.db.QueryRow(r.Context(), "select password_hash from users where id = $1", u.ID).Scan(&hash); err != nil {
		return err
	}
	if !verifyPassword(body.Current, hash) {
		return httpErr(400, "Current password is wrong")
	}
	next, err := hashPassword(body.Next)
	if err != nil {
		return err
	}
	if _, err := s.db.Exec(r.Context(), "update users set password_hash = $1 where id = $2", next, u.ID); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleCreateToken(w http.ResponseWriter, r *http.Request) error {
	var body struct{ Name string }
	if err := readJSON(r, &body); err != nil {
		return err
	}
	name := truncRunes(strings.TrimSpace(body.Name), 60)
	if name == "" {
		return httpErr(400, `Give the token a name, e.g. "iPhone shortcut"`)
	}
	token := apiTokenPrefix + newToken()
	if _, err := s.db.Exec(r.Context(), "insert into api_tokens (user_id, name, token_hash) values ($1, $2, $3)",
		userFrom(r).ID, name, sha256hex(token)); err != nil {
		return err
	}
	writeJSON(w, 200, map[string]string{"token": token})
	return nil
}

func (s *Server) handleDeleteToken(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	if _, err := s.db.Exec(r.Context(), "delete from api_tokens where id = $1 and user_id = $2", id, userFrom(r).ID); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleCreateInvite(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		Email *string `json:"email"`
		Role  string  `json:"role"`
	}
	if err := readJSON(r, &body); err != nil {
		return err
	}
	var email *string
	if body.Email != nil && strings.TrimSpace(*body.Email) != "" {
		e := strings.TrimSpace(*body.Email)
		if !emailRe.MatchString(e) {
			return httpErr(400, "Invalid email")
		}
		email = &e
	}
	role := "member"
	if body.Role == "admin" {
		role = "admin"
	}
	token := newToken()
	if _, err := s.db.Exec(r.Context(), `insert into invites (token_hash, email, role, created_by, expires_at)
		values ($1, $2, $3, $4, now() + make_interval(days => $5))`, sha256hex(token), email, role, userFrom(r).ID, inviteDays); err != nil {
		return err
	}
	writeJSON(w, 200, map[string]string{"url": s.origin(r) + "/invite/" + token})
	return nil
}

func (s *Server) handleDeleteInvite(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	if _, err := s.db.Exec(r.Context(), "delete from invites where id = $1", id); err != nil {
		return err
	}
	return ok(w)
}

// admins can't demote or remove themselves, so there is always at least one admin
func (s *Server) handleSetRole(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	if id == userFrom(r).ID {
		return httpErr(400, "You can't change your own role")
	}
	var body struct{ Role string }
	if err := readJSON(r, &body); err != nil {
		return err
	}
	role := "member"
	if body.Role == "admin" {
		role = "admin"
	}
	if _, err := s.db.Exec(r.Context(), "update users set role = $1 where id = $2", role, id); err != nil {
		return err
	}
	return ok(w)
}

func (s *Server) handleDeleteUser(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r, "id")
	if err != nil {
		return err
	}
	if id == userFrom(r).ID {
		return httpErr(400, "You can't remove yourself")
	}
	if _, err := s.db.Exec(r.Context(), "delete from users where id = $1", id); err != nil {
		return err
	}
	return ok(w)
}
