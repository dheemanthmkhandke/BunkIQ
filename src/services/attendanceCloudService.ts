import type { AttendanceRecord, Holiday } from '../types';
import { requireSupabase } from '../lib/supabase';
import {
  type CloudResult,
  type DbAttendanceRow,
  type DbHolidayRow,
  generateUuid,
  getAuthenticatedUserId,
  isUuid,
  mapCloudError,
  mapDbAttendance,
  mapDbHoliday,
} from './cloudDataService';

export async function fetchAttendance(): Promise<CloudResult<Record<string, AttendanceRecord>>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();
    const { data, error } = await client
      .from('attendance')
      .select('*')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('record_date', { ascending: true });

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    const map: Record<string, AttendanceRecord> = {};
    for (const row of (data as DbAttendanceRow[]) ?? []) {
      const rec = mapDbAttendance(row);
      map[rec.id] = rec;
    }
    return { data: map, error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

/**
 * Idempotently creates or updates an attendance row using legacy_key (`${date}__${slotId}`).
 * Restores soft-deleted rows cleanly instead of violating partial unique indexes.
 */
export async function upsertAttendanceRecord(
  record: AttendanceRecord
): Promise<CloudResult<AttendanceRecord>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const legacyKey = record.id;
    const subjectUuid = isUuid(record.subjectId) ? record.subjectId : null;
    const timetableUuid = isUuid(record.slotId) ? record.slotId : null;

    const { data: existing, error: findError } = await client
      .from('attendance')
      .select('id')
      .eq('user_id', userId)
      .eq('legacy_key', legacyKey)
      .maybeSingle();

    if (findError) {
      const m = mapCloudError(findError);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    const payload = {
      subject_id: subjectUuid,
      timetable_id: timetableUuid,
      record_date: record.date,
      start_time: record.startTime,
      end_time: record.endTime,
      class_type: record.type,
      room: record.room?.trim() || null,
      status: record.status,
      reason: record.reason ?? null,
      note: record.note ?? null,
      is_extra: Boolean(record.isExtra),
      deleted_at: null,
    };

    const query = existing?.id
      ? client
          .from('attendance')
          .update(payload)
          .eq('id', existing.id)
          .eq('user_id', userId)
          .select('*')
          .single()
      : client
          .from('attendance')
          .insert({
            id: generateUuid(),
            user_id: userId,
            legacy_key: legacyKey,
            ...payload,
          })
          .select('*')
          .single();

    const { data, error } = await query;
    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    return { data: mapDbAttendance(data as DbAttendanceRow), error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

export async function upsertAttendanceBatch(
  records: AttendanceRecord[]
): Promise<CloudResult<AttendanceRecord[]>> {
  const saved: AttendanceRecord[] = [];
  for (const r of records) {
    const res = await upsertAttendanceRecord(r);
    if (res.error || !res.data) {
      return { error: res.error ?? 'Failed to save attendance record.', isAuthError: res.isAuthError, isNetworkError: res.isNetworkError };
    }
    saved.push(res.data);
  }
  return { data: saved, error: null };
}

export async function updateAttendanceReason(
  recordKey: string,
  reason: string
): Promise<CloudResult<AttendanceRecord>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const { data, error } = await client
      .from('attendance')
      .update({ reason })
      .eq('user_id', userId)
      .eq('legacy_key', recordKey)
      .is('deleted_at', null)
      .select('*')
      .single();

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    return { data: mapDbAttendance(data as DbAttendanceRow), error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

export async function softDeleteAttendanceRecord(recordKey: string): Promise<CloudResult> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const { error } = await client
      .from('attendance')
      .update({ deleted_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('legacy_key', recordKey)
      .is('deleted_at', null);

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    return { error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

// ============================================================================
// Holidays CRUD
// ============================================================================

export async function fetchHolidays(): Promise<CloudResult<Holiday[]>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();
    const { data, error } = await client
      .from('holidays')
      .select('*')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('start_date', { ascending: true });

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    return { data: ((data as DbHolidayRow[]) ?? []).map(mapDbHoliday), error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

export async function createHoliday(holiday: Holiday): Promise<CloudResult<Holiday>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const { data, error } = await client
      .from('holidays')
      .insert({
        id: isUuid(holiday.id) ? holiday.id : generateUuid(),
        user_id: userId,
        legacy_id: isUuid(holiday.id) ? null : holiday.id,
        name: holiday.name.trim(),
        start_date: holiday.startDate,
        end_date: holiday.endDate,
        kind: holiday.kind,
      })
      .select('*')
      .single();

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    return { data: mapDbHoliday(data as DbHolidayRow), error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

export async function softDeleteHoliday(holidayId: string): Promise<CloudResult> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const { error } = await client
      .from('holidays')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', holidayId)
      .eq('user_id', userId);

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    return { error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}
