# Bugs v2

The bug tracker rebuilt as **React + shadcn/ui** (`ui/`) and **Go + Postgres** (`backend/`), with
goose migrations. Same features as the SvelteKit app in `../bug-tracker` (see its README for the
feature guide); the API is described in `API.md`.

## Run (dev)

```sh
cd backend && cp .env.example .env    # set DATABASE_URL (and S3_* for attachments)
make run                              # http://localhost:8080, migrations run on start
cd ui && pnpm install && pnpm dev     # http://localhost:5173, proxies /api to :8080
```

## Run (prod)

```sh
cd ui && pnpm build                   # → ui/dist
cd backend && make build && ./server  # serves the API and ui/dist on PORT
```

## Database

- Migrations live in `backend/migrations` (goose, embedded in the binary, applied at startup).
  `make migrate` applies only; `make migration name=foo` creates a new one.
- `00001_init.sql` is the old `schema.sql`, which is idempotent, so you can point `DATABASE_URL`
  at the **existing** database. goose then just records version 1. Users, sessions, API tokens,
  password hashes (scrypt) and VAPID keys are all compatible, so you can still sign in and push
  subscriptions keep working.

## Notes

- The OS share sheet (`/share`) keeps title/text/url; shared files aren't attached any more
  (the old service-worker stash wasn't ported).
- The service worker (`ui/public/sw.js`) only handles Web Push; nothing is cached offline.
