-- BunkIQ Phase 2 — Migration 002: Strict Row Level Security & Storage Policies
-- Target Supabase Project: BunkIQ (jnuyfhqhagfoxobkioor)
--
-- Enforces strict single-owner isolation on every table and private file storage.
-- Uses (select auth.uid()) for optimal PostgreSQL RLS initPlan caching.
-- Zero anonymous (anon) read/write access is granted.

-- ============================================================================
-- Enable RLS on all application tables
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.subjects enable row level security;
alter table public.timetable enable row level security;
alter table public.attendance enable row level security;
alter table public.holidays enable row level security;

-- Explicit Data API privileges: authenticated only (RLS enforces per-row ownership).
revoke all on public.profiles, public.user_settings, public.subjects, public.timetable, public.attendance, public.holidays from anon;
grant select, insert, update on public.profiles, public.user_settings to authenticated;
grant select, insert, update, delete on public.subjects, public.timetable, public.attendance, public.holidays to authenticated;

-- ============================================================================
-- 1. profiles (owner id = auth.uid())
-- ============================================================================
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- ============================================================================
-- 2. user_settings (owner user_id = auth.uid())
-- ============================================================================
drop policy if exists "user_settings_select_own" on public.user_settings;
create policy "user_settings_select_own"
  on public.user_settings for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_settings_insert_own" on public.user_settings;
create policy "user_settings_insert_own"
  on public.user_settings for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_settings_update_own" on public.user_settings;
create policy "user_settings_update_own"
  on public.user_settings for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ============================================================================
-- 3. subjects (owner user_id = auth.uid())
-- ============================================================================
drop policy if exists "subjects_select_own" on public.subjects;
create policy "subjects_select_own"
  on public.subjects for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "subjects_insert_own" on public.subjects;
create policy "subjects_insert_own"
  on public.subjects for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "subjects_update_own" on public.subjects;
create policy "subjects_update_own"
  on public.subjects for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "subjects_delete_own" on public.subjects;
create policy "subjects_delete_own"
  on public.subjects for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 4. timetable (owner user_id = auth.uid(), plus subject ownership check)
-- ============================================================================
drop policy if exists "timetable_select_own" on public.timetable;
create policy "timetable_select_own"
  on public.timetable for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "timetable_insert_own" on public.timetable;
create policy "timetable_insert_own"
  on public.timetable for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.subjects s
      where s.id = subject_id and s.user_id = (select auth.uid())
    )
  );

drop policy if exists "timetable_update_own" on public.timetable;
create policy "timetable_update_own"
  on public.timetable for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.subjects s
      where s.id = subject_id and s.user_id = (select auth.uid())
    )
  );

drop policy if exists "timetable_delete_own" on public.timetable;
create policy "timetable_delete_own"
  on public.timetable for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 5. attendance (owner user_id = auth.uid(), optional FK ownership checks)
-- ============================================================================
drop policy if exists "attendance_select_own" on public.attendance;
create policy "attendance_select_own"
  on public.attendance for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "attendance_insert_own" on public.attendance;
create policy "attendance_insert_own"
  on public.attendance for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      subject_id is null
      or exists (
        select 1 from public.subjects s
        where s.id = subject_id and s.user_id = (select auth.uid())
      )
    )
    and (
      timetable_id is null
      or exists (
        select 1 from public.timetable t
        where t.id = timetable_id and t.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "attendance_update_own" on public.attendance;
create policy "attendance_update_own"
  on public.attendance for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      subject_id is null
      or exists (
        select 1 from public.subjects s
        where s.id = subject_id and s.user_id = (select auth.uid())
      )
    )
    and (
      timetable_id is null
      or exists (
        select 1 from public.timetable t
        where t.id = timetable_id and t.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "attendance_delete_own" on public.attendance;
create policy "attendance_delete_own"
  on public.attendance for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 6. holidays (owner user_id = auth.uid())
-- ============================================================================
drop policy if exists "holidays_select_own" on public.holidays;
create policy "holidays_select_own"
  on public.holidays for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "holidays_insert_own" on public.holidays;
create policy "holidays_insert_own"
  on public.holidays for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "holidays_update_own" on public.holidays;
create policy "holidays_update_own"
  on public.holidays for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "holidays_delete_own" on public.holidays;
create policy "holidays_delete_own"
  on public.holidays for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ============================================================================
-- 7. Private Storage bucket for timetable reference photos / PDFs
--    Folder convention: {user_id}/timetable_reference.<ext>
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'timetables',
  'timetables',
  false,
  10485760, -- 10 MB
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
)
on conflict (id) do nothing;

drop policy if exists "timetables_storage_select_own" on storage.objects;
create policy "timetables_storage_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'timetables'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "timetables_storage_insert_own" on storage.objects;
create policy "timetables_storage_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'timetables'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "timetables_storage_update_own" on storage.objects;
create policy "timetables_storage_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'timetables'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'timetables'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "timetables_storage_delete_own" on storage.objects;
create policy "timetables_storage_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'timetables'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
