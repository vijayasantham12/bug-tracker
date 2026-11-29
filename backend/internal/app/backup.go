package app

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os/exec"
	"regexp"
	"strings"
	"time"
)

// Nightly `pg_dump --format=custom` into the attachments bucket, one file per UTC day.
// Restore: pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" 2026-10-29.dump

type BackupInfo struct {
	At   string `json:"at"`
	Key  string `json:"key"`
	Size int    `json:"size"`
}

func (s *Server) backupsEnabled() bool { return s.s3.enabled() && s.cfg.BackupKeepDays > 0 }

func (s *Server) backupPrefix() string { return s.cfg.S3Prefix + "backups/" }

func (s *Server) runBackup(ctx context.Context) (*BackupInfo, error) {
	if !s.s3.enabled() {
		return nil, fmt.Errorf("backups need S3 (set S3_BUCKET and its credentials)")
	}
	parts := strings.Fields(s.cfg.PgDump)
	if len(parts) == 0 {
		parts = []string{"pg_dump"}
	}
	args := append(parts[1:], "--format=custom", "--no-owner", "--dbname="+s.cfg.DatabaseURL)
	cmd := exec.CommandContext(ctx, parts[0], args...)
	var out, stderr bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &stderr
	if err := cmd.Run(); err != nil {
		return nil, fmt.Errorf("%s failed: %v: %s", parts[0], err, short(strings.TrimSpace(stderr.String()), 300))
	}
	at := time.Now().UTC()
	info := BackupInfo{At: at.Format(time.RFC3339), Key: s.backupPrefix() + at.Format("2006-01-02") + ".dump", Size: out.Len()}
	if err := s.s3.putObject(ctx, info.Key, out.Bytes(), "application/octet-stream"); err != nil {
		return nil, err
	}
	js, _ := json.Marshal(info)
	if _, err := s.db.Exec(ctx, `insert into app_settings (key, value) values ('last_backup', $1)
		on conflict (key) do update set value = excluded.value`, string(js)); err != nil {
		return nil, err
	}
	_, _ = s.db.Exec(ctx, "delete from app_settings where key = 'backup_error'")
	s.pruneBackups(ctx)
	return &info, nil
}

var backupDayRe = regexp.MustCompile(`(\d{4}-\d{2}-\d{2})\.dump$`)

func (s *Server) pruneBackups(ctx context.Context) {
	cutoff := time.Now().UTC().AddDate(0, 0, -s.cfg.BackupKeepDays).Format("2006-01-02")
	keys, err := s.s3.listKeys(ctx, s.backupPrefix())
	if err != nil {
		return
	}
	var old []string
	for _, k := range keys {
		if m := backupDayRe.FindStringSubmatch(k); m != nil && m[1] < cutoff {
			old = append(old, k)
		}
	}
	s.s3.deleteObjects(ctx, old)
}

func (s *Server) backupStatus(ctx context.Context) (map[string]any, error) {
	rows, err := s.db.Query(ctx, "select key, value from app_settings where key in ('last_backup', 'backup_error')")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var last *BackupInfo
	var errMsg *string
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			return nil, err
		}
		if k == "last_backup" {
			var b BackupInfo
			if json.Unmarshal([]byte(v), &b) == nil {
				last = &b
			}
		} else {
			errMsg = &v
		}
	}
	return map[string]any{"enabled": s.backupsEnabled(), "last": last, "error": errMsg}, rows.Err()
}

// backupIfDue: the first tick of each UTC day claims and runs that day's backup.
// A failure waits until the next day; Settings shows it and "Back up now" retries.
func (s *Server) backupIfDue(ctx context.Context) error {
	if !s.backupsEnabled() {
		return nil
	}
	today := time.Now().UTC().Format("2006-01-02")
	tag, err := s.db.Exec(ctx, `insert into app_settings (key, value) values ('backup_on', $1)
		on conflict (key) do update set value = excluded.value where app_settings.value < excluded.value`, today)
	if err != nil || tag.RowsAffected() == 0 {
		return err
	}
	if _, err := s.runBackup(ctx); err != nil {
		m := time.Now().UTC().Format(time.RFC3339) + ": " + err.Error()
		_, _ = s.db.Exec(ctx, `insert into app_settings (key, value) values ('backup_error', $1)
			on conflict (key) do update set value = excluded.value`, m)
		return err
	}
	return nil
}
