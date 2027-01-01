import type { PostgrestError } from '@supabase/supabase-js';
import {
  type AppData,
  type AttendanceRecord,
  type AttendanceStatus,
  type ClassType,
  type ExtraClass,
  type Holiday,
  type Subject,
  type ThemeMode,
  type TimetableAttachmentMeta,
  type TimetableSlot,
  type UserProfile,
} from '../types';
import { requireSupabase } from '../lib/supabase';
import { createDefaultProfile } from '../utils/storage';

// ============================================================================
// Database row shapes matching deployed Supabase public schema (jnuyfhqhagfoxobkioor)
// ============================================================================

export interface DbProfileRow {
  id: string;
  student_name: string;
  institution: string;
  semester: string;
  roll_number: string;
  attachment_path: string | null;
  attachment_meta: TimetableAttachmentMeta | null;
  created_at: string;
  updated_at: string;
}

export interface DbUserSettingsRow {
  user_id: string;
  default_target_percent: number;
  semester_start: string | null;
  semester_end: string | null;
  excused_counts_as_present: boolean;
  theme: ThemeMode;
  quick_reasons: string[];
  reminder_enabled: boolean;
  reminder_time: string;
  updated_at: string;
}

export interface DbSubjectRow {
  id: string;
  user_id: string;
  legacy_id: string | null;
  name: string;
  code: string;
  color: string;
  target_percent: number | null;
  faculty: string | null;
  room: string | null;
  credits: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DbTimetableRow {
  id: string;
  user_id: string;
  subject_id: string;
  legacy_id: string | null;
  is_extra: boolean;
  day_of_week: number | null;
  specific_date: string | null;
  start_time: string;
  end_time: string;
  room: string | null;
  faculty: string | null;
  class_type: ClassType;
  note: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DbAttendanceRow {
  id: string;
  user_id: string;
  subject_id: string | null;
  timetable_id: string | null;
  legacy_key: string | null;
  record_date: string;
  start_time: string;
  end_time: string;
  class_type: ClassType;
  room: string | null;
  status: AttendanceStatus;
  reason: string | null;
  note: string | null;
  is_extra: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DbHolidayRow {
  id: string;
  user_id: string;
  legacy_id: string | null;
  name: string;
  start_date: string;
  end_date: string;
  kind: Holiday['kind'];
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CloudResult<T = void> {
  data?: T;
  error: string | null;
  isAuthError?: boolean;
  isNetworkError?: boolean;
}

// ============================================================================
// Helpers: UUID validation, authenticated user verification, error mapping
// ============================================================================

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): boolean {
  return Boolean(value && UUID_REGEX.test(value));
}

export function generateUuid(): string {
  return crypto.randomUUID();
}

export function mapCloudError(err: unknown): {
  message: string;
  isAuthError: boolean;
  isNetworkError: boolean;
} {
  if (!err) {
    return { message: 'Unknown cloud error occurred.', isAuthError: false, isNetworkError: false };
  }

  const pgErr = err as Partial<PostgrestError> & { message?: string; status?: number };
  const code = pgErr.code || '';
  const msg = (typeof err === 'string' ? err : pgErr.message || '').toLowerCase();

  if (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('load failed') ||
    msg.includes('fetch failed') ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return {
      message: 'No internet connection. Could not reach Supabase — please retry when online.',
      isAuthError: false,
      isNetworkError: true,
    };
  }

  if (
    code === 'PGRST301' ||
    code === 'PGRST302' ||
    pgErr.status === 401 ||
    msg.includes('jwt expired') ||
    msg.includes('not authenticated') ||
    msg.includes('invalid jwt')
  ) {
    return {
      message: 'Your session has expired. Please sign in again to continue syncing.',
      isAuthError: true,
      isNetworkError: false,
    };
  }

  if (code === '42501') {
    return {
      message: 'Permission denied by database security policy (RLS).',
      isAuthError: false,
      isNetworkError: false,
    };
  }

  if (code === '23505') {
    return {
      message: 'A matching record already exists in the cloud database.',
      isAuthError: false,
      isNetworkError: false,
    };
  }

  if (code === '23503') {
    return {
      message: 'Related subject or timetable slot was not found in the cloud database.',
      isAuthError: false,
      isNetworkError: false,
    };
  }

  if (code === '23514') {
    if (msg.includes('time')) {
      return {
        message: 'End time must be after start time (HH:mm format).',
        isAuthError: false,
        isNetworkError: false,
      };
    }
    if (msg.includes('date')) {
      return {
        message: 'End date cannot be earlier than start date.',
        isAuthError: false,
        isNetworkError: false,
      };
    }
    if (msg.includes('color')) {
      return {
        message: 'Subject color must be a valid 6-digit hex code.',
        isAuthError: false,
        isNetworkError: false,
      };
    }
    return {
      message: 'One or more fields failed database validation.',
      isAuthError: false,
      isNetworkError: false,
    };
  }

  return {
    message: (typeof err === 'string' ? err : pgErr.message) || 'Cloud operation failed. Please retry.',
    isAuthError: false,
    isNetworkError: false,
  };
}

/**
 * Always resolves user identity from the active Supabase Auth session,
 * never trusting an arbitrary client-supplied user ID.
 */
export async function getAuthenticatedUserId(): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw error ?? new Error('Not authenticated.');
  }
  return data.user.id;
}

// ============================================================================
// Row Mappers (DB snake_case <-> BunkIQ AppData TypeScript models)
// ============================================================================

export function mapDbSubject(row: DbSubjectRow): Subject {
  return {
    id: row.id,
    name: row.name,
    code: row.code || '',
    color: row.color || '#0D9488',
    targetPercent: row.target_percent ?? undefined,
    faculty: row.faculty ?? undefined,
    room: row.room ?? undefined,
    credits: row.credits !== null && row.credits !== undefined ? Number(row.credits) : undefined,
  };
}

export function mapDbTimetableSlot(row: DbTimetableRow): TimetableSlot {
  return {
    id: row.id,
    subjectId: row.subject_id,
    dayOfWeek: row.day_of_week ?? 1,
    startTime: row.start_time,
    endTime: row.end_time,
    room: row.room ?? undefined,
    faculty: row.faculty ?? undefined,
    type: row.class_type,
  };
}

export function mapDbExtraClass(row: DbTimetableRow): ExtraClass {
  return {
    id: row.id,
    date: row.specific_date || '',
    subjectId: row.subject_id,
    startTime: row.start_time,
    endTime: row.end_time,
    room: row.room ?? undefined,
    faculty: row.faculty ?? undefined,
    type: row.class_type,
    note: row.note ?? undefined,
  };
}

export function mapDbAttendance(row: DbAttendanceRow): AttendanceRecord {
  const slotId = row.timetable_id ?? row.legacy_key?.split('__')[1] ?? row.id;
  const key = row.legacy_key ?? `${row.record_date}__${slotId}`;
  return {
    id: key,
    date: row.record_date,
    slotId,
    subjectId: row.subject_id ?? '',
    startTime: row.start_time,
    endTime: row.end_time,
    type: row.class_type,
    room: row.room ?? undefined,
    status: row.status,
    reason: row.reason ?? undefined,
    note: row.note ?? undefined,
    updatedAt: row.updated_at,
    isExtra: row.is_extra,
  };
}

export function mapDbHoliday(row: DbHolidayRow): Holiday {
  return {
    id: row.id,
    name: row.name,
    startDate: row.start_date,
    endDate: row.end_date,
    kind: row.kind,
  };
}

export function mapDbProfileAndSettings(
  profileRow: DbProfileRow | null,
  settingsRow: DbUserSettingsRow | null
): UserProfile {
  const defaults = createDefaultProfile();
  return {
    studentName: profileRow?.student_name ?? defaults.studentName,
    institution: profileRow?.institution ?? defaults.institution,
    semester: profileRow?.semester ?? defaults.semester,
    rollNumber: profileRow?.roll_number ?? defaults.rollNumber,
    defaultTargetPercent: settingsRow?.default_target_percent ?? defaults.defaultTargetPercent,
    semesterStart: settingsRow?.semester_start ?? defaults.semesterStart,
    semesterEnd: settingsRow?.semester_end ?? defaults.semesterEnd,
    excusedCountsAsPresent: settingsRow?.excused_counts_as_present ?? defaults.excusedCountsAsPresent,
    theme: settingsRow?.theme ?? defaults.theme,
    quickReasons:
      Array.isArray(settingsRow?.quick_reasons) && settingsRow.quick_reasons.length > 0
        ? settingsRow.quick_reasons
        : defaults.quickReasons,
    reminderEnabled: settingsRow?.reminder_enabled ?? defaults.reminderEnabled,
    reminderTime: settingsRow?.reminder_time ?? defaults.reminderTime,
  };
}

// ============================================================================
// Centralized Initial / Refresh Cloud Load (single parallel batch across 6 tables)
// ============================================================================

export async function fetchAllCloudData(): Promise<CloudResult<AppData>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const [profileRes, settingsRes, subjectsRes, timetableRes, attendanceRes, holidaysRes] =
      await Promise.all([
        client.from('profiles').select('*').eq('id', userId).maybeSingle(),
        client.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
        client
          .from('subjects')
          .select('*')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .order('created_at', { ascending: true }),
        client
          .from('timetable')
          .select('*')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .order('start_time', { ascending: true }),
        client
          .from('attendance')
          .select('*')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .order('record_date', { ascending: true }),
        client
          .from('holidays')
          .select('*')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .order('start_date', { ascending: true }),
      ]);

    const firstError =
      profileRes.error ||
      settingsRes.error ||
      subjectsRes.error ||
      timetableRes.error ||
      attendanceRes.error ||
      holidaysRes.error;

    if (firstError) {
      const mapped = mapCloudError(firstError);
      return { error: mapped.message, isAuthError: mapped.isAuthError, isNetworkError: mapped.isNetworkError };
    }

    const profileRow = (profileRes.data as DbProfileRow | null) ?? null;
    const settingsRow = (settingsRes.data as DbUserSettingsRow | null) ?? null;
    const subjectRows = (subjectsRes.data as DbSubjectRow[] | null) ?? [];
    const timetableRows = (timetableRes.data as DbTimetableRow[] | null) ?? [];
    const attendanceRows = (attendanceRes.data as DbAttendanceRow[] | null) ?? [];
    const holidayRows = (holidaysRes.data as DbHolidayRow[] | null) ?? [];

    const records: Record<string, AttendanceRecord> = {};
    for (const row of attendanceRows) {
      const rec = mapDbAttendance(row);
      records[rec.id] = rec;
    }

    const appData: AppData = {
      version: 1,
      profile: mapDbProfileAndSettings(profileRow, settingsRow),
      subjects: subjectRows.map(mapDbSubject),
      timetable: timetableRows.filter((r) => !r.is_extra).map(mapDbTimetableSlot),
      extraClasses: timetableRows.filter((r) => r.is_extra).map(mapDbExtraClass),
      records,
      holidays: holidayRows.map(mapDbHoliday),
      attachmentMeta: profileRow?.attachment_meta ?? null,
    };

    return { data: appData, error: null };
  } catch (err) {
    const mapped = mapCloudError(err);
    return { error: mapped.message, isAuthError: mapped.isAuthError, isNetworkError: mapped.isNetworkError };
  }
}

/**
 * Permanently deletes all attendance data owned by the authenticated user
 * (attendance, timetable/extra classes, holidays, subjects, and attachment pointer/file).
 * Keeps the user's Auth account, profile identity, and user_settings intact.
 */
export async function resetAllUserCloudData(): Promise<CloudResult<{ warning?: string }>> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      error: 'You are offline. Reconnect to the internet to reset your cloud data.',
      isNetworkError: true,
    };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    // Check existing attachment pointer before clearing profile reference.
    const { data: profileRow, error: profileErr } = await client
      .from('profiles')
      .select('attachment_path')
      .eq('id', userId)
      .maybeSingle();

    if (profileErr) {
      const mapped = mapCloudError(profileErr);
      return { error: mapped.message, isAuthError: mapped.isAuthError, isNetworkError: mapped.isNetworkError };
    }

    const attachmentPath = (profileRow as { attachment_path?: string | null } | null)?.attachment_path ?? null;

    // Delete in strict FK dependency order: attendance -> timetable -> holidays -> subjects
    const { error: attErr } = await client.from('attendance').delete().eq('user_id', userId);
    if (attErr) {
      const mapped = mapCloudError(attErr);
      return { error: mapped.message, isAuthError: mapped.isAuthError, isNetworkError: mapped.isNetworkError };
    }

    const { error: ttErr } = await client.from('timetable').delete().eq('user_id', userId);
    if (ttErr) {
      const mapped = mapCloudError(ttErr);
      return { error: mapped.message, isAuthError: mapped.isAuthError, isNetworkError: mapped.isNetworkError };
    }

    const { error: holErr } = await client.from('holidays').delete().eq('user_id', userId);
    if (holErr) {
      const mapped = mapCloudError(holErr);
      return { error: mapped.message, isAuthError: mapped.isAuthError, isNetworkError: mapped.isNetworkError };
    }

    const { error: subErr } = await client.from('subjects').delete().eq('user_id', userId);
    if (subErr) {
      const mapped = mapCloudError(subErr);
      return { error: mapped.message, isAuthError: mapped.isAuthError, isNetworkError: mapped.isNetworkError };
    }

    // Clear attachment pointer in profiles (keep student identity & user_settings intact).
    const { error: clearMetaErr } = await client
      .from('profiles')
      .upsert({ id: userId, attachment_path: null, attachment_meta: null }, { onConflict: 'id' });

    if (clearMetaErr) {
      const mapped = mapCloudError(clearMetaErr);
      return { error: mapped.message, isAuthError: mapped.isAuthError, isNetworkError: mapped.isNetworkError };
    }

    let warning: string | undefined;
    if (attachmentPath && attachmentPath.startsWith(`${userId}/`) && !attachmentPath.includes('..')) {
      const { error: storageErr } = await client.storage.from('timetables').remove([attachmentPath]);
      if (storageErr) {
        warning = 'Cloud records deleted, but removing the old timetable file from storage failed.';
      }
    }

    return { data: { warning }, error: null };
  } catch (err) {
    const mapped = mapCloudError(err);
    return { error: mapped.message, isAuthError: mapped.isAuthError, isNetworkError: mapped.isNetworkError };
  }
}
