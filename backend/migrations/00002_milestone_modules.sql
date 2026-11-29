-- Milestones become modules of one app (project): each belongs to an app, names are unique per app,
-- and they get a "done when" description and a finish time. Issues can belong to one piece
-- (hill chart scope) of their milestone.
--
-- Production had no milestones when this shipped, so there is no backfill: any milestone without an
-- app is removed (its issues stay, without a milestone).

-- +goose Up
alter table milestones
	add column app_id int references apps (id) on delete restrict,
	add column description text not null default '',
	add column done_at timestamptz;

delete from milestones where app_id is null;
alter table milestones alter column app_id set not null;
update milestones set done_at = now() where done;

drop index if exists milestones_name_lower;
create unique index milestones_app_name_lower on milestones (app_id, lower(name));
create index milestones_app on milestones (app_id);

alter table issues add column scope_id int references milestone_hill_scopes (id) on delete set null;
create index issues_scope on issues (scope_id) where scope_id is not null;

-- +goose Down
drop index if exists issues_scope;
alter table issues drop column if exists scope_id;
drop index if exists milestones_app;
drop index if exists milestones_app_name_lower;
alter table milestones drop column if exists done_at, drop column if exists description, drop column if exists app_id;
create unique index if not exists milestones_name_lower on milestones (lower(name));
