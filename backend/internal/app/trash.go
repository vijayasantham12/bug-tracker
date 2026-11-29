package app

import (
	"context"
	"log"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	trashDays     = 30
	trashPageSize = 50
	recoverable   = "i.deleted_at > now() - 30 * interval '1 day'"
	trashLock     = "select pg_advisory_xact_lock(hashtext('bug-tracker:trash'))"
)

type TrashedIssue struct {
	ID                int       `json:"id"`
	Title             string    `json:"title"`
	AppName           string    `json:"appName"`
	Description       string    `json:"description"`
	Stopped           string    `json:"stopped"`
	NextAction        string    `json:"nextAction"`
	DeletedAt         time.Time `json:"deletedAt"`
	ExpiresAt         time.Time `json:"expiresAt"`
	ParentID          *int      `json:"parentId"`
	DeletedWithParent *int      `json:"deletedWithParent"`
	TrashedParentID   *int      `json:"trashedParentId"`
}

func (s *Server) listTrash(ctx context.Context, page int) ([]TrashedIssue, int, error) {
	rows, err := s.db.Query(ctx, `select i.id, i.title, coalesce(a.name, 'Inbox'), i.description, i.stopped, i.next_action,
			i.deleted_at, i.deleted_at + 30 * interval '1 day', i.parent_id, i.deleted_with_parent,
			(select p.id from issues p where p.id = i.parent_id and p.deleted_at > now() - 30 * interval '1 day')
		from issues i left join apps a on a.id = i.app_id
		where `+recoverable+` order by i.deleted_at desc, i.id limit $1 offset $2`, trashPageSize, (page-1)*trashPageSize)
	if err != nil {
		return nil, 0, err
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[TrashedIssue])
	if err != nil {
		return nil, 0, err
	}
	var total int
	err = s.db.QueryRow(ctx, "select count(*)::int from issues i where "+recoverable).Scan(&total)
	return list, total, err
}

// trashIssues keeps all context in place; subtasks move along with their parent.
func (s *Server) trashIssues(ctx context.Context, ids []int, userID int) ([]int, error) {
	var moved []int
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, trashLock); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, "select id from issues where id = any($1::int[]) and deleted_at is null order by id for update", ids)
		if err != nil {
			return err
		}
		roots, err := pgx.CollectRows(rows, pgx.RowTo[int])
		if err != nil || len(roots) == 0 {
			return err
		}
		rows, err = tx.Query(ctx, `update issues set deleted_at = now(), updated_at = now(),
				deleted_with_parent = case when parent_id = any($1::int[]) then parent_id else null end
			where deleted_at is null and (id = any($1::int[]) or parent_id = any($1::int[])) returning id`, roots)
		if err != nil {
			return err
		}
		if moved, err = pgx.CollectRows(rows, pgx.RowTo[int]); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "delete from today_issues where issue_id = any($1::int[])", moved); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `insert into issue_events (issue_id, user_id, kind, field, new_value)
			select unnest($1::int[]), $2, 'change', 'trash', 'Moved to Trash'`, moved, userID)
		return err
	})
	return moved, err
}

// restoreIssues: a parent brings back only the subtasks trashed along with it.
func (s *Server) restoreIssues(ctx context.Context, ids []int, userID int) ([]int, error) {
	var restoring []int
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, trashLock); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, "select i.id from issues i where i.id = any($1::int[]) and "+recoverable+" order by i.id for update", ids)
		if err != nil {
			return err
		}
		requested, err := pgx.CollectRows(rows, pgx.RowTo[int])
		if err != nil {
			return err
		}
		if len(requested) != len(ids) {
			return httpErr(404, "An issue is no longer in Trash or its recovery period has expired")
		}
		rows, err = tx.Query(ctx, `select i.id, i.parent_id from issues i
			where `+recoverable+` and (i.id = any($1::int[]) or i.deleted_with_parent = any($1::int[])) order by i.id for update`, ids)
		if err != nil {
			return err
		}
		var parents []int
		for rows.Next() {
			var id int
			var parent *int
			if err := rows.Scan(&id, &parent); err != nil {
				rows.Close()
				return err
			}
			restoring = append(restoring, id)
			if parent != nil {
				parents = append(parents, *parent)
			}
		}
		rows.Close()
		var blocked int
		err = tx.QueryRow(ctx, `select id from issues where id = any($1::int[]) and deleted_at > now() - 30 * interval '1 day'
			and id <> all($2::int[]) limit 1`, parents, restoring).Scan(&blocked)
		if err == nil {
			return httpErr(409, "Restore parent #%d first", blocked)
		}
		if !isNoRows(err) {
			return err
		}
		// a separately deleted child can still be recovered after its parent's window expired
		if _, err := tx.Exec(ctx, `update issues c set parent_id = null where c.id = any($1::int[])
			and exists (select 1 from issues p where p.id = c.parent_id and p.deleted_at <= now() - 30 * interval '1 day')`, restoring); err != nil {
			return err
		}
		// old reminders should not fire as soon as an issue is restored
		if _, err := tx.Exec(ctx, `update issues set deleted_at = null, deleted_with_parent = null, updated_at = now(),
			remind_user_id = case when remind_at <= now() then null else remind_user_id end,
			remind_at = case when remind_at <= now() then null else remind_at end
			where id = any($1::int[])`, restoring); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `insert into issue_events (issue_id, user_id, kind, field, old_value, new_value)
			select unnest($1::int[]), $2, 'change', 'trash', 'In Trash', 'Restored'`, restoring, userID)
		return err
	})
	return restoring, err
}

// pruneTrash runs hourly; file cleanup is queued atomically with expiry so failed deletes retry.
func (s *Server) pruneTrash(ctx context.Context) error {
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, trashLock); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `select id from issues where deleted_at <= now() - 30 * interval '1 day'
			order by deleted_at, id limit 500 for update`)
		if err != nil {
			return err
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[int])
		if err != nil || len(ids) == 0 {
			return err
		}
		if _, err := tx.Exec(ctx, `insert into trash_object_cleanup (key)
			select key from attachments where issue_id = any($1::int[]) on conflict do nothing`, ids); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "update issues set parent_id = null, deleted_with_parent = null where parent_id = any($1::int[])", ids); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, "delete from issues where id = any($1::int[])", ids)
		return err
	})
	if err != nil || !s.s3.enabled() {
		return err
	}
	rows, err := s.db.Query(ctx, "select key from trash_object_cleanup order by key limit 100")
	if err != nil {
		return err
	}
	keys, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	for _, k := range keys {
		if err := s.s3.deleteObject(ctx, k); err != nil {
			log.Printf("trash cleanup %s: %v", k, err)
			continue
		}
		_, _ = s.db.Exec(ctx, "delete from trash_object_cleanup where key = $1", k)
	}
	return nil
}
