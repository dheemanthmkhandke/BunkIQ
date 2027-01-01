-- BunkIQ Phase 2 — Migration 001: Initial Database Schema
-- Target Supabase Project: BunkIQ (jnuyfhqhagfoxobkioor)
-- Based on: docs/CLOUD_MIGRATION_PLAN.md & src/types.ts
--
-- Non-destructive migration: uses IF NOT EXISTS / CREATE OR REPLACE.
-- Preserves:
--   - UUID primary keys on all tables
--   - User ownership via auth.users(id)
--   - Split of UserProfile -> profiles (identity) + user_settings (preferences/rules)
--   - Unified timetable table (TimetableSlot + ExtraClass via is_extra)
--   - Attendance snapshot fields (start_time, end_time, class_type, room, is_extra)
--   - Idempotent migration identifiers (legacy_id, legacy_key)
--   - Soft-delete tombstones (deleted_at) for multi-device sync

create extension if not exists pgcrypto;

-- ============================================================================
-- Helper trigger: maintain server-authoritative updated_at for LWW sync
-- ============================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ============================================================================
-- 1. profiles (identity fields from UserProfile + attachment reference)
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  student_name text not null default '',
  institution text not null default '',
  semester text not null default 'Semester 1',
  roll_number text not null default '',
  attachment_path text null,
  attachment_meta jsonb null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 2. user_settings (rules & preferences from UserProfile)
-- ============================================================================
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  default_target_percent smallint not null default 75,
  semester_start date null,
  semester_end date null,
  excused_counts_as_present boolean not null default true,
  theme text not null default 'light',
  quick_reasons text[] not null default array[
    'Sick / Medical',
    'Overslept',
    'Personal Work',
    'Family Emergency',
    'Travel / Commute',
    'Assignment / Exam Prep',
    'College Event / Duty'
  ]::text[],
  reminder_enabled boolean not null default false,
  reminder_time text not null default '18:00',
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. subjects (from AppData.subjects[])
-- ============================================================================
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  legacy_id text null,
  name text not null,
  code text not null default '',
  color text not null default '#0D9488',
  target_percent smallint null,
  faculty text null,
  room text null,
  credits numeric(3,1) null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz null
);

drop trigger if exists trg_subjects_updated_at on public.subjects;
create trigger trg_subjects_updated_at
  before update on public.subjects
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 4. timetable (unifies AppData.timetable[] and AppData.extraClasses[])
--    is_extra = false -> recurring weekly TimetableSlot (uses day_of_week 0..6)
--    is_extra = true  -> one-off ExtraClass (uses specific_date YYYY-MM-DD)
-- ============================================================================
create table if not exists public.timetable (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  legacy_id text null,
  is_extra boolean not null default false,
  day_of_week smallint null,
  specific_date date null,
  start_time text not null,
  end_time text not null,
  room text null,
  faculty text null,
  class_type text not null default 'lecture',
  note text null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz null
);

drop trigger if exists trg_timetable_updated_at on public.timetable;
create trigger trg_timetable_updated_at
  before update on public.timetable
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 5. attendance (from AppData.records)
--    Snapshot columns protect historical records when timetable/subjects change.
--    ON DELETE SET NULL preserves history if a subject/slot is hard-deleted.
-- ============================================================================
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid null references public.subjects(id) on delete set null,
  timetable_id uuid null references public.timetable(id) on delete set null,
  legacy_key text null,
  record_date date not null,
  start_time text not null,
  end_time text not null,
  class_type text not null default 'lecture',
  room text null,
  status text not null,
  reason text null,
  note text null,
  is_extra boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz null
);

drop trigger if exists trg_attendance_updated_at on public.attendance;
create trigger trg_attendance_updated_at
  before update on public.attendance
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 6. holidays (from AppData.holidays[])
-- ============================================================================
create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  legacy_id text null,
  name text not null,
  start_date date not null,
  end_date date not null,
  kind text not null default 'holiday',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  deleted_at timestamptz null
);

drop trigger if exists trg_holidays_updated_at on public.holidays;
create trigger trg_holidays_updated_at
  before update on public.holidays
  for each row execute function public.set_updated_at();

-- ============================================================================
-- Auto-provision profile + user_settings rows on new auth.users signup
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
