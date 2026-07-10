-- ─────────────────────────────────────────────────────────────────────────────
-- BPE Interval Tracker — schema, roles & row-level security
--
-- Four source tables mirror the spreadsheet's editable sheets (fields, rounds,
-- closures, disruptions). The 730-day "Engine" grid is NOT stored — it is
-- derived on the fly in the browser by src/tracker/engine. Three roles gate
-- who may write what: admin (everything, incl. the field registry), ops (day
-- to day logging: rounds, closures, disruptions), viewer (read only).
-- ─────────────────────────────────────────────────────────────────────────────

create extension if not exists "pgcrypto";

-- ── Roles ────────────────────────────────────────────────────────────────────
do $$ begin
  create type app_role as enum ('admin', 'ops', 'viewer');
exception when duplicate_object then null; end $$;

-- One profile row per auth user, carrying their role. New sign-ups default to
-- 'viewer'; an admin promotes them. The very first user should be set to
-- 'admin' manually (see README).
create table if not exists profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text,
  full_name  text,
  role       app_role not null default 'viewer',
  created_at timestamptz not null default now()
);

-- ── Field registry (was "Field Master") ─────────────────────────────────────
create table if not exists fields (
  id                uuid primary key default gen_random_uuid(),
  name              text not null unique,
  interval_length   integer not null default 14 check (interval_length > 0),
  default_duration  integer not null default 4  check (default_duration >= 0),
  program_end_date  date,
  notes             text,
  sort_order        integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- ── Round Plan overrides ─────────────────────────────────────────────────────
-- Only rows that actually override something need to exist; everything else
-- auto-cascades in the engine. Round 1 must carry a start_override for the
-- field to become active.
create table if not exists rounds (
  id                uuid primary key default gen_random_uuid(),
  field_id          uuid not null references fields (id) on delete cascade,
  round_number      integer not null check (round_number >= 1),
  start_override    date,
  duration_override integer check (duration_override >= 0),
  note              text,
  updated_at        timestamptz not null default now(),
  unique (field_id, round_number)
);

-- ── Company-wide closures (public holidays etc.) ─────────────────────────────
create table if not exists closures (
  id      uuid primary key default gen_random_uuid(),
  date    date not null unique,
  reason  text
);

-- ── Field-specific ad-hoc disruptions ───────────────────────────────────────
create table if not exists disruptions (
  id        uuid primary key default gen_random_uuid(),
  field_id  uuid not null references fields (id) on delete cascade,
  date      date not null,
  reason    text,
  unique (field_id, date)
);

create index if not exists rounds_field_idx on rounds (field_id);
create index if not exists disruptions_field_idx on disruptions (field_id);

-- ── updated_at maintenance ───────────────────────────────────────────────────
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists fields_updated_at on fields;
create trigger fields_updated_at before update on fields
  for each row execute function set_updated_at();

drop trigger if exists rounds_updated_at on rounds;
create trigger rounds_updated_at before update on rounds
  for each row execute function set_updated_at();

-- ── Auto-create a profile when a user signs up ───────────────────────────────
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name')
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ── Role helper (SECURITY DEFINER avoids RLS recursion on profiles) ──────────
create or replace function current_app_role() returns app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

-- ── Row-level security ───────────────────────────────────────────────────────
alter table profiles    enable row level security;
alter table fields      enable row level security;
alter table rounds      enable row level security;
alter table closures    enable row level security;
alter table disruptions enable row level security;

-- profiles: read your own; admins read/manage all.
drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select to authenticated
  using (id = auth.uid() or current_app_role() = 'admin');

drop policy if exists profiles_admin_write on profiles;
create policy profiles_admin_write on profiles for all to authenticated
  using (current_app_role() = 'admin') with check (current_app_role() = 'admin');

-- Everything below is readable by any signed-in user.
drop policy if exists fields_read on fields;
create policy fields_read on fields for select to authenticated using (true);
drop policy if exists rounds_read on rounds;
create policy rounds_read on rounds for select to authenticated using (true);
drop policy if exists closures_read on closures;
create policy closures_read on closures for select to authenticated using (true);
drop policy if exists disruptions_read on disruptions;
create policy disruptions_read on disruptions for select to authenticated using (true);

-- fields: only admins may change the registry.
drop policy if exists fields_admin_write on fields;
create policy fields_admin_write on fields for all to authenticated
  using (current_app_role() = 'admin') with check (current_app_role() = 'admin');

-- rounds / closures / disruptions: admins and ops may write.
drop policy if exists rounds_write on rounds;
create policy rounds_write on rounds for all to authenticated
  using (current_app_role() in ('admin', 'ops'))
  with check (current_app_role() in ('admin', 'ops'));

drop policy if exists closures_write on closures;
create policy closures_write on closures for all to authenticated
  using (current_app_role() in ('admin', 'ops'))
  with check (current_app_role() in ('admin', 'ops'));

drop policy if exists disruptions_write on disruptions;
create policy disruptions_write on disruptions for all to authenticated
  using (current_app_role() in ('admin', 'ops'))
  with check (current_app_role() in ('admin', 'ops'));
