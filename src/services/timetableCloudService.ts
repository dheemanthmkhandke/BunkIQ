import type { ExtraClass, TimetableSlot } from '../types';
import { requireSupabase } from '../lib/supabase';
import {
  type CloudResult,
  type DbTimetableRow,
  generateUuid,
  getAuthenticatedUserId,
  isUuid,
  mapCloudError,
  mapDbExtraClass,
  mapDbTimetableSlot,
} from './cloudDataService';

export async function fetchTimetable(): Promise<
  CloudResult<{ slots: TimetableSlot[]; extraClasses: ExtraClass[] }>
> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();
    const { data, error } = await client
      .from('timetable')
      .select('*')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('start_time', { ascending: true });

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    const rows = (data as DbTimetableRow[]) ?? [];
    return {
      data: {
        slots: rows.filter((r) => !r.is_extra).map(mapDbTimetableSlot),
        extraClasses: rows.filter((r) => r.is_extra).map(mapDbExtraClass),
      },
      error: null,
    };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

export async function createTimetableSlots(
  slots: TimetableSlot[]
): Promise<CloudResult<TimetableSlot[]>> {
  if (slots.length === 0) return { data: [], error: null };
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const rowsToInsert = slots.map((s) => ({
      id: isUuid(s.id) ? s.id : generateUuid(),
      user_id: userId,
      subject_id: s.subjectId,
      legacy_id: isUuid(s.id) ? null : s.id,
      is_extra: false,
      day_of_week: s.dayOfWeek,
      specific_date: null,
      start_time: s.startTime,
      end_time: s.endTime,
      room: s.room?.trim() || null,
      faculty: s.faculty?.trim() || null,
      class_type: s.type,
      note: null,
    }));

    const { data, error } = await client
      .from('timetable')
      .insert(rowsToInsert)
      .select('*');

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    return { data: ((data as DbTimetableRow[]) ?? []).map(mapDbTimetableSlot), error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

export async function updateTimetableSlot(slot: TimetableSlot): Promise<CloudResult<TimetableSlot>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const { data, error } = await client
      .from('timetable')
      .update({
        subject_id: slot.subjectId,
        day_of_week: slot.dayOfWeek,
        specific_date: null,
        is_extra: false,
        start_time: slot.startTime,
        end_time: slot.endTime,
        room: slot.room?.trim() || null,
        faculty: slot.faculty?.trim() || null,
        class_type: slot.type,
      })
      .eq('id', slot.id)
      .eq('user_id', userId)
      .select('*')
      .single();

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    return { data: mapDbTimetableSlot(data as DbTimetableRow), error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

export async function softDeleteTimetableEntry(entryId: string): Promise<CloudResult> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const { error } = await client
      .from('timetable')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', entryId)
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

export async function createExtraClass(extra: ExtraClass): Promise<CloudResult<ExtraClass>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const { data, error } = await client
      .from('timetable')
      .insert({
        id: isUuid(extra.id) ? extra.id : generateUuid(),
        user_id: userId,
        subject_id: extra.subjectId,
        legacy_id: isUuid(extra.id) ? null : extra.id,
        is_extra: true,
        day_of_week: null,
        specific_date: extra.date,
        start_time: extra.startTime,
        end_time: extra.endTime,
        room: extra.room?.trim() || null,
        faculty: extra.faculty?.trim() || null,
        class_type: extra.type,
        note: extra.note?.trim() || null,
      })
      .select('*')
      .single();

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    return { data: mapDbExtraClass(data as DbTimetableRow), error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

/**
 * Replaces the active recurring timetable (soft-deletes old slots) while keeping
 * historical attendance snapshots intact.
 */
export async function replaceRecurringTimetableSlots(
  newSlots: TimetableSlot[]
): Promise<CloudResult<TimetableSlot[]>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const { error: delError } = await client
      .from('timetable')
      .update({ deleted_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('is_extra', false)
      .is('deleted_at', null);

    if (delError) {
      const m = mapCloudError(delError);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    return createTimetableSlots(newSlots);
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}
