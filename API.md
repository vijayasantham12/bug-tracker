# API contract (Go backend ⇄ React UI)

All JSON, camelCase. Timestamps are ISO-8601 strings, dates are `YYYY-MM-DD`. Types are in
`ui/src/lib/types.ts`. Errors: non-2xx with `{ "message": "…" }`. Mutations return `{ "ok": true }`
unless stated. Auth is the `session` cookie (or `Authorization: Bearer bt_…` for `/api/*`).
In dev, Vite proxies `/api`, `/attachments`, `/healthz` to the backend (`:8080`).

## Auth (public)

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| GET | `/api/auth/state` | | `{ user: User \| null, needsSetup: boolean }` |
| POST | `/api/auth/login` | `{ email, password }` | `{ user }` (sets cookie). 400 wrong creds, 429 throttled |
| POST | `/api/auth/setup` | `{ email, name, password }` | `{ user }`; 409 if users exist |
| POST | `/api/auth/logout` | | `{ ok }` |
| GET | `/api/invite-tokens/:token` | | `{ invite: { email: string\|null, role } \| null, signedInAs: string\|null }` |
| POST | `/api/invite-tokens/:token` | `{ email, name, password }` | `{ user }` (sets cookie) |

## Page data (GET)

| Path | Response type (types.ts) |
| --- | --- |
| `/api/bootstrap` | `Bootstrap` |
| `/api/issues?<list filters, same query string as the page URL>` | `IssueList` |
| `/api/issues/:id` | `IssueDetail` (404 if missing/trashed) |
| `/api/labels` | `{ labels: string[] }` |
| `/api/views` | `{ views: SavedView[] }` |
| `/api/dashboard` | `DashboardData` |
| `/api/done?weeks=4&app=shop` | `DoneData` |
| `/api/milestones/:id` | `MilestoneDetail` |
| `/api/trash?page=1` | `TrashData` |
| `/api/settings` | `SettingsData` |
| `/api/search?q=` | `{ issues: SearchIssue[], total }` (command palette; 8 max; empty q = recently updated) |
| `/api/notifications?before=<id>` | `{ items: InboxNotification[], nextCursor: number\|null, unreadCount }`; `?count=1` → only `{ unreadCount }` |

## Issues

| Method | Path | Body |
| --- | --- | --- |
| POST | `/api/issues` | `{ items: NewIssue[] }` → `{ ids, subtaskIds }` |
| PATCH | `/api/issues` | `{ ids: number[], patch: IssuePatch }` bulk update |
| DELETE | `/api/issues` | `{ ids: number[] }` move to Trash |
| PATCH | `/api/issues/:id` | `IssuePatch` (incl. `remindAt`: ISO or null). A milestone must belong to the issue's app and a piece (`scopeId`) to its milestone (else 400); changing the app drops the milestone, changing the milestone drops the piece, unless the patch sets them too |
| DELETE | `/api/issues/:id` | move to Trash |
| POST | `/api/issues/similar` | `{ titles: string[] }` → `{ results: SimilarIssue[][] }` |
| POST | `/api/issues/:id/comments` | `{ body }` |
| DELETE | `/api/issues/:id/comments` | `{ eventId }` |
| POST | `/api/issues/:id/links` | `{ url, title? }` |
| DELETE | `/api/issues/:id/links` | `{ linkId }` |
| POST | `/api/issues/:id/relations` | `{ kind: RelationKind, otherId }` |
| DELETE | `/api/issues/:id/relations` | `{ relationId }` |
| POST | `/api/issues/:id/attachments` | multipart, one or more `file` fields |
| DELETE | `/api/issues/:id/attachments` | `{ attachmentId }` |
| GET | `/attachments/:id[?download]` | 302 to a 5-minute signed S3 URL |
| POST | `/api/trash` | `{ ids }` restore → `{ ids }` |
| POST | `/api/today` | `{ issueId }` add to Today |
| DELETE | `/api/today` | `{ issueId }` |
| PATCH | `/api/today` | `{ ids }` reorder (409 if list changed) |
| POST | `/api/capture` | `{ text, content?: base64, filename?, app? }` → `{ ids, urls, message, warning? }` |

## Planning / settings

| Method | Path | Body |
| --- | --- | --- |
| POST | `/api/apps` | `{ name, color? }` → `{ ok, name }` |
| PATCH | `/api/apps/:id` | `{ name?, color?, archived? }` |
| DELETE | `/api/apps/:id` | 409 if it has issues |
| POST | `/api/statuses` | `{ name, isClosed? }` |
| PATCH | `/api/statuses/:id` | partial `Status`, or `{ move: -1 \| 1 }` |
| DELETE | `/api/statuses/:id` | 409 if it is the only default |
| POST | `/api/milestones` | `{ appId, name, dueDate?, description? }` → `{ id }`; 409 if the app already has that name |
| PATCH | `/api/milestones/:id` | `{ name?, description?, dueDate?, done? }` |
| POST | `/api/milestones/:id/finish` | `{ moveTo? }` → `{ moved }`: marks done; open issues move to milestone `moveTo` of the same app (created if new) or, without it, leave the milestone |
| DELETE | `/api/milestones/:id` | |
| POST | `/api/milestones/:id/hill` | `{ revision, note, scopes: {id\|null,name,color,position}[] }`; 409 on stale revision |
| POST | `/api/views` | `{ name, query }` (query = `"?…"` or `""`) |
| DELETE | `/api/views/:id` | |
| PATCH | `/api/notifications` | `{ id }` or `{ through }` → `{ unreadCount }` |
| PATCH | `/api/push/prefs` | `{ prefs?: Partial<NotifyPrefs>, timezone? }` |
| POST | `/api/push/subscription` | `{ subscription: PushSubscriptionJSON, device?, timezone? }` |
| DELETE | `/api/push/subscription` | `{ endpoint }` or `{ id }` |
| POST | `/api/push/test` | `{ kind: 'test' \| 'digest' }` |
| POST | `/api/account/password` | `{ current, next }` |
| POST | `/api/tokens` | `{ name }` → `{ token }` (shown once) |
| DELETE | `/api/tokens/:id` | |
| POST | `/api/invites` | `{ email?, role? }` (admin) → `{ url }` |
| DELETE | `/api/invites/:id` | (admin) |
| PATCH | `/api/users/:id` | `{ role }` (admin) |
| DELETE | `/api/users/:id` | (admin) |
| POST | `/api/backup` | (admin) → `BackupInfo` |
| POST | `/api/mcp` | MCP JSON-RPC (Bearer token) |
