-include .env
export

run:            ## run the API (applies migrations first)
	go run ./cmd/server

build:
	go build -o server ./cmd/server

migrate:        ## apply migrations only
	go run ./cmd/server migrate

migration:      ## make migration name=add_foo
	goose -dir migrations create $(name) sql

status:
	goose -dir migrations postgres "$(DATABASE_URL)" status
