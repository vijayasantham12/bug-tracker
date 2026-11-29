# syntax=docker/dockerfile:1

# --- UI: ui/ -> ui/dist ------------------------------------------------------
FROM node:24-alpine AS ui
WORKDIR /src/ui
RUN corepack enable
COPY ui/package.json ui/pnpm-lock.yaml ./
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY ui/ ./
RUN pnpm build

# --- Backend: static Go binary (migrations are embedded) ---------------------
FROM golang:1.27-alpine AS backend
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY backend/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

# --- Runtime -----------------------------------------------------------------
FROM alpine:3.23
# pg_dump for the nightly backup; its major version must be >= the Postgres server's.
RUN apk add --no-cache ca-certificates tzdata postgresql18-client \
 && adduser -D -H -u 10001 app
WORKDIR /app
COPY --from=backend /out/server /app/server
COPY --from=ui /src/ui/dist /app/ui
ENV PORT=8080 \
    UI_DIR=/app/ui
USER app
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" >/dev/null || exit 1
ENTRYPOINT ["/app/server"]
