package app

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

const signedURLSeconds = 300

// Store wraps an S3-compatible bucket for attachments and backups. A nil client means disabled.
type Store struct {
	client *minio.Client
	bucket string
	prefix string
}

func newStore(c Config) (*Store, error) {
	st := &Store{bucket: c.S3Bucket, prefix: c.S3Prefix}
	if c.S3Bucket == "" || c.S3AccessKeyID == "" || c.S3SecretAccessKey == "" {
		return st, nil
	}
	endpoint, secure, lookup := "s3."+c.S3Region+".amazonaws.com", true, minio.BucketLookupDNS
	if c.S3Endpoint != "" {
		// path-style for custom endpoints (R2, MinIO, RustFS, B2…)
		u, err := url.Parse(c.S3Endpoint)
		if err != nil || u.Host == "" {
			return nil, fmt.Errorf("invalid S3_ENDPOINT %q", c.S3Endpoint)
		}
		endpoint, secure, lookup = u.Host, u.Scheme == "https", minio.BucketLookupPath
	}
	client, err := minio.New(endpoint, &minio.Options{
		Creds:        credentials.NewStaticV4(c.S3AccessKeyID, c.S3SecretAccessKey, ""),
		Secure:       secure,
		Region:       c.S3Region,
		BucketLookup: lookup,
	})
	if err != nil {
		return nil, err
	}
	st.client = client
	return st, nil
}

func (st *Store) enabled() bool { return st.client != nil }

var unsafeKeyChars = regexp.MustCompile(`[^\w.-]+`)

func (st *Store) attachmentKey(issueID int, filename string) string {
	safe := unsafeKeyChars.ReplaceAllString(filename, "_")
	if len(safe) > 120 {
		safe = safe[len(safe)-120:]
	}
	if safe == "" {
		safe = "file"
	}
	return fmt.Sprintf("%sissues/%d/%s/%s", st.prefix, issueID, uuid.NewString(), safe)
}

func (st *Store) putObject(ctx context.Context, key string, data []byte, contentType string) error {
	if !st.enabled() {
		return fmt.Errorf("S3 is not configured (set S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)")
	}
	_, err := st.client.PutObject(ctx, st.bucket, key, bytes.NewReader(data), int64(len(data)),
		minio.PutObjectOptions{ContentType: contentType})
	if err != nil {
		return fmt.Errorf("S3 upload failed: %w", err)
	}
	return nil
}

// deleteObjects is best effort: a missing object is not an error.
func (st *Store) deleteObjects(ctx context.Context, keys []string) {
	if !st.enabled() {
		return
	}
	for _, k := range keys {
		_ = st.client.RemoveObject(ctx, st.bucket, k, minio.RemoveObjectOptions{})
	}
}

// deleteObject is the checked variant for the retryable Trash cleanup queue.
func (st *Store) deleteObject(ctx context.Context, key string) error {
	err := st.client.RemoveObject(ctx, st.bucket, key, minio.RemoveObjectOptions{})
	if err != nil && minio.ToErrorResponse(err).StatusCode == 404 {
		return nil
	}
	return err
}

// signedURL is a short-lived GET URL; inline lets the browser display images/PDFs.
func (st *Store) signedURL(ctx context.Context, key, filename string, inline bool) (string, error) {
	disp := "attachment"
	if inline {
		disp = "inline"
	}
	params := url.Values{}
	params.Set("response-content-disposition", fmt.Sprintf("%s; filename*=UTF-8''%s", disp, url.PathEscape(filename)))
	u, err := st.client.PresignedGetObject(ctx, st.bucket, key, signedURLSeconds*time.Second, params)
	if err != nil {
		return "", err
	}
	return u.String(), nil
}

// getObject returns the object body, or nil if it doesn't exist.
func (st *Store) getObject(ctx context.Context, key string) ([]byte, error) {
	obj, err := st.client.GetObject(ctx, st.bucket, key, minio.GetObjectOptions{})
	if err != nil {
		return nil, err
	}
	defer obj.Close()
	data, err := io.ReadAll(obj)
	if err != nil {
		if minio.ToErrorResponse(err).StatusCode == 404 {
			return nil, nil
		}
		return nil, err
	}
	return data, nil
}

func (st *Store) listKeys(ctx context.Context, prefix string) ([]string, error) {
	var keys []string
	for obj := range st.client.ListObjects(ctx, st.bucket, minio.ListObjectsOptions{Prefix: prefix, Recursive: true}) {
		if obj.Err != nil {
			return nil, obj.Err
		}
		keys = append(keys, obj.Key)
	}
	return keys, nil
}

// ---------- attachments ----------

var mimeByExt = map[string]string{
	"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp",
	"avif": "image/avif", "heic": "image/heic", "svg": "image/svg+xml", "mp4": "video/mp4", "m4v": "video/mp4",
	"webm": "video/webm", "mov": "video/quicktime", "pdf": "application/pdf", "txt": "text/plain",
	"log": "text/plain", "json": "application/json",
}

// mimeFor: browsers (and curl) often send no type or octet-stream for less common extensions.
func mimeFor(name, typ string) string {
	if typ != "" && typ != "application/octet-stream" {
		return typ
	}
	ext := ""
	if i := strings.LastIndex(name, "."); i >= 0 {
		ext = strings.ToLower(name[i+1:])
	}
	if m, ok := mimeByExt[ext]; ok {
		return m
	}
	return "application/octet-stream"
}

type upload struct {
	Name, Type string
	Data       []byte
}

// storeAttachments puts files in S3 and records them; removes the objects if the DB write fails.
func (s *Server) storeAttachments(ctx context.Context, issueID int, files []upload, userID int) error {
	if !s.s3.enabled() {
		return httpErr(503, "Attachments are disabled: S3 is not configured")
	}
	maxBytes := int(s.cfg.AttachmentMaxMB * 1024 * 1024)
	for _, f := range files {
		if len(f.Data) > maxBytes {
			return httpErr(413, "%s is larger than %v MB", f.Name, s.cfg.AttachmentMaxMB)
		}
	}
	var stored []storedFile
	for _, f := range files {
		name := f.Name
		if name == "" {
			name = "file"
		}
		mime := mimeFor(name, f.Type)
		key := s.s3.attachmentKey(issueID, name)
		if err := s.s3.putObject(ctx, key, f.Data, mime); err != nil {
			s.s3.deleteObjects(ctx, keysOf(stored))
			return httpErr(502, "%s", err.Error())
		}
		stored = append(stored, storedFile{Key: key, Filename: name, Mime: mime, Size: len(f.Data)})
	}
	if err := s.addAttachments(ctx, issueID, stored, userID); err != nil {
		s.s3.deleteObjects(ctx, keysOf(stored))
		return err
	}
	return nil
}

func keysOf(files []storedFile) []string {
	keys := make([]string, len(files))
	for i, f := range files {
		keys[i] = f.Key
	}
	return keys
}
