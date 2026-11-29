package app

import (
	"fmt"
	"os"
	"strconv"
	"strings"
)

// Config comes from the environment (a .env file is loaded first if present).
type Config struct {
	DatabaseURL string
	Port        string
	// Directory with the built UI (ui/dist). Empty or missing: API only (use Vite in dev).
	UIDir string
	// e.g. X-Forwarded-For behind a proxy, so login throttling sees real client IPs.
	AddressHeader string
	// Public origin like https://bugs.example.com; derived from the request when empty.
	PublicURL string

	S3Bucket          string
	S3Region          string
	S3Endpoint        string
	S3AccessKeyID     string
	S3SecretAccessKey string
	S3Prefix          string
	AttachmentMaxMB   float64

	BackupKeepDays int
	PgDump         string

	VapidSubject string
}

func env(key, def string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return def
}

func LoadConfig() (Config, error) {
	c := Config{
		DatabaseURL:       os.Getenv("DATABASE_URL"),
		Port:              env("PORT", "8080"),
		UIDir:             env("UI_DIR", "../ui/dist"),
		AddressHeader:     os.Getenv("ADDRESS_HEADER"),
		PublicURL:         strings.TrimRight(os.Getenv("PUBLIC_URL"), "/"),
		S3Bucket:          os.Getenv("S3_BUCKET"),
		S3Region:          env("S3_REGION", "us-east-1"),
		S3Endpoint:        os.Getenv("S3_ENDPOINT"),
		S3AccessKeyID:     os.Getenv("S3_ACCESS_KEY_ID"),
		S3SecretAccessKey: os.Getenv("S3_SECRET_ACCESS_KEY"),
		PgDump:            env("PG_DUMP", "pg_dump"),
		VapidSubject:      env("VAPID_SUBJECT", "mailto:admin@localhost"),
	}
	if c.DatabaseURL == "" {
		return c, fmt.Errorf("DATABASE_URL is required, e.g. postgres://user:pass@localhost:5432/bugtracker")
	}
	if v, ok := os.LookupEnv("S3_PREFIX"); ok {
		c.S3Prefix = v
	} else {
		c.S3Prefix = "bug-tracker/"
	}
	mb, err := strconv.ParseFloat(env("ATTACHMENT_MAX_MB", "25"), 64)
	if err != nil || mb <= 0 {
		return c, fmt.Errorf("ATTACHMENT_MAX_MB must be a positive number")
	}
	c.AttachmentMaxMB = mb
	days, err := strconv.Atoi(env("BACKUP_KEEP_DAYS", "30"))
	if err != nil || days < 0 {
		return c, fmt.Errorf("BACKUP_KEEP_DAYS must be 0 or more")
	}
	c.BackupKeepDays = days
	return c, nil
}
