package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strconv"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// HTTPError is an error with a status code and a message meant for the user.
type HTTPError struct {
	Status int
	Msg    string
}

func (e *HTTPError) Error() string { return e.Msg }

func httpErr(status int, format string, a ...any) *HTTPError {
	return &HTTPError{Status: status, Msg: fmt.Sprintf(format, a...)}
}

func isUniqueViolation(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "23505"
}

func isNoRows(err error) bool { return errors.Is(err, pgx.ErrNoRows) }

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "private, no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func ok(w http.ResponseWriter) error {
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	return nil
}

func msg(w http.ResponseWriter, status int, m string) {
	writeJSON(w, status, map[string]string{"message": m})
}

type handlerFunc func(w http.ResponseWriter, r *http.Request) error

// h adapts a handler that returns an error: HTTPErrors become their status, others a logged 500.
func h(fn handlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		err := fn(w, r)
		if err == nil {
			return
		}
		var he *HTTPError
		if errors.As(err, &he) {
			msg(w, he.Status, he.Msg)
			return
		}
		if errors.Is(err, context.Canceled) {
			return
		}
		log.Printf("%s %s: %v", r.Method, r.URL.Path, err)
		msg(w, http.StatusInternalServerError, "Internal error")
	}
}

// readJSON decodes the body into v; a missing or invalid body is a 400.
func readJSON(r *http.Request, v any) error {
	body, err := io.ReadAll(io.LimitReader(r.Body, 50<<20))
	if err != nil {
		return httpErr(400, "Could not read request")
	}
	if err := json.Unmarshal(body, v); err != nil {
		return httpErr(400, "Invalid JSON")
	}
	return nil
}

func pathID(r *http.Request, name string) (int, error) {
	id, err := strconv.Atoi(r.PathValue(name))
	if err != nil || id <= 0 || id > 2147483647 {
		return 0, httpErr(404, "Not found")
	}
	return id, nil
}

func validID(v int) bool { return v > 0 && v <= 2147483647 }

// readIDs reads {"ids": [...]}: 1–500 unique valid ids.
func readIDs(r *http.Request) ([]int, error) {
	var body struct {
		IDs []int `json:"ids"`
	}
	if err := readJSON(r, &body); err != nil {
		return nil, err
	}
	seen := map[int]bool{}
	for _, id := range body.IDs {
		if !validID(id) || seen[id] {
			return nil, httpErr(400, "Expected 1–500 unique issue IDs")
		}
		seen[id] = true
	}
	if len(body.IDs) == 0 || len(body.IDs) > 500 {
		return nil, httpErr(400, "Expected 1–500 unique issue IDs")
	}
	return body.IDs, nil
}
