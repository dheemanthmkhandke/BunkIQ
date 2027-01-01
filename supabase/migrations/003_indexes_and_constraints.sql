-- BunkIQ Phase 2 — Migration 003: Indexes & Domain Constraints
-- Target Supabase Project: BunkIQ (jnuyfhqhagfoxobkioor)
--
-- Mirrors TypeScript unions and validation rules in src/types.ts, plus:
--   - Partial unique indexes for idempotent legacy_id / legacy_key migration
--   - Partial unique index preventing duplicate active attendance per (user, date, slot)
--   - Performance indexes for incremental delta sync (updated_at > last_synced_at)

-- ============================================================================
-- Helper to add CHECK constraints idempotently
-- ============================================================================
do $$
begin
  -- user_settings constraints
  if not exists (select 1 from pg_constraint where conname = 'chk_user_settings_target_pct') then
    alter table public.user_settings
      add constraint chk_user_settings_target_pct
      check (default_target_percent between 1 and 100);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_user_settings_theme') then
    alter table public.user_settings
      add constraint chk_user_settings_theme
      check (theme in ('light', 'dark', 'system'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_user_settings_semester_dates') then
    alter table public.user_settings
      add constraint chk_user_settings_semester_dates
      check (semester_end is null or semester_start is null or semester_end >= semester_start);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_user_settings_reminder_time') then
    alter table public.user_settings
      add constraint chk_user_settings_reminder_time
      check (reminder_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  end if;

  -- subjects constraints
  if not exists (select 1 from pg_constraint where conname = 'chk_subjects_name_nonempty') then
    alter table public.subjects
      add constraint chk_subjects_name_nonempty
      check (char_length(btrim(name)) > 0);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_subjects_color_hex') then
    alter table public.subjects
      add constraint chk_subjects_color_hex
      check (color ~ '^#[0-9A-Fa-f]{6}$');
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_subjects_target_pct') then
    alter table public.subjects
      add constraint chk_subjects_target_pct
      check (target_percent is null or (target_percent between 1 and 100));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_subjects_credits_positive') then
    alter table public.subjects
      add constraint chk_subjects_credits_positive
      check (credits is null or credits > 0);
  end if;

  -- timetable constraints
  if not exists (select 1 from pg_constraint where conname = 'chk_timetable_class_type') then
    alter table public.timetable
      add constraint chk_timetable_class_type
      check (class_type in ('lecture', 'lab', 'tutorial', 'seminar', 'other'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_timetable_day_of_week') then
    alter table public.timetable
      add constraint chk_timetable_day_of_week
      check (day_of_week is null or (day_of_week between 0 and 6));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_timetable_extra_consistency') then
    alter table public.timetable
      add constraint chk_timetable_extra_consistency
      check (
        (is_extra = false and day_of_week is not null and specific_date is null)
        or (is_extra = true and specific_date is not null and day_of_week is null)
      );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_timetable_time_format') then
    alter table public.timetable
      add constraint chk_timetable_time_format
      check (
        start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and end_time > start_time
      );
  end if;

  -- attendance constraints
  if not exists (select 1 from pg_constraint where conname = 'chk_attendance_status') then
    alter table public.attendance
      add constraint chk_attendance_status
      check (status in ('present', 'absent', 'excused', 'cancelled'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_attendance_class_type') then
    alter table public.attendance
      add constraint chk_attendance_class_type
      check (class_type in ('lecture', 'lab', 'tutorial', 'seminar', 'other'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_attendance_time_format') then
    alter table public.attendance
      add constraint chk_attendance_time_format
      check (
        start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and end_time > start_time
      );
  end if;

  -- holidays constraints
  if not exists (select 1 from pg_constraint where conname = 'chk_holidays_name_nonempty') then
    alter table public.holidays
      add constraint chk_holidays_name_nonempty
      check (char_length(btrim(name)) > 0);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_holidays_kind') then
    alter table public.holidays
      add constraint chk_holidays_kind
      check (kind in ('holiday', 'exam', 'break'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'chk_holidays_date_range') then
    alter table public.holidays
      add constraint chk_holidays_date_range
      check (end_date >= start_date);
  end if;
end $$;

-- ============================================================================
-- Idempotent migration unique partial indexes (legacy IDs / composite keys)
-- ============================================================================
create unique index if not exists uq_subjects_user_legacy_id
  on public.subjects (user_id, legacy_id)
  where legacy_id is not null;

create unique index if not exists uq_timetable_user_legacy_id
  on public.timetable (user_id, legacy_id)
  where legacy_id is not null;

create unique index if not exists uq_attendance_user_legacy_key
  on public.attendance (user_id, legacy_key)
  where legacy_key is not null;

create unique index if not exists uq_holidays_user_legacy_id
  on public.holidays (user_id, legacy_id)
  where legacy_id is not null;

-- Prevent duplicate active attendance marks for the same date + slot
create unique index if not exists uq_attendance_user_date_slot_active
  on public.attendance (user_id, record_date, timetable_id)
  where timetable_id is not null and deleted_at is null;

-- ============================================================================
-- Sync & query performance indexes
-- ============================================================================
-- Incremental delta sync indexes (WHERE updated_at > last_synced_at)
create index if not exists idx_subjects_user_updated_at
  on public.subjects (user_id, updated_at);

create index if not exists idx_timetable_user_updated_at
  on public.timetable (user_id, updated_at);

create index if not exists idx_attendance_user_updated_at
  on public.attendance (user_id, updated_at);

create index if not exists idx_holidays_user_updated_at
  on public.holidays (user_id, updated_at);

-- Hot query paths for daily schedule, subject reports, and calendar heatmap
create index if not exists idx_timetable_user_day_active
  on public.timetable (user_id, day_of_week)
  where is_extra = false and deleted_at is null;

create index if not exists idx_timetable_user_date_active
  on public.timetable (user_id, specific_date)
  where is_extra = true and deleted_at is null;

create index if not exists idx_timetable_subject_id
  on public.timetable (subject_id);

create index if not exists idx_attendance_subject_id
  on public.attendance (subject_id);

create index if not exists idx_attendance_timetable_id
  on public.attendance (timetable_id);

create index if not exists idx_attendance_user_date_active
  on public.attendance (user_id, record_date)
  where deleted_at is null;

create index if not exists idx_attendance_user_subject_date_active
  on public.attendance (user_id, subject_id, record_date)
  where deleted_at is null;

create index if not exists idx_holidays_user_dates_active
  on public.holidays (user_id, start_date, end_date)
  where deleted_at is null;
