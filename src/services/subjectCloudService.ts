import type { Subject } from '../types';
import { requireSupabase } from '../lib/supabase';
import {
  type CloudResult,
  type DbSubjectRow,
  generateUuid,
  getAuthenticatedUserId,
  isUuid,
  mapCloudError,
  mapDbSubject,
} from './cloudDataService';

export async function fetchSubjects(): Promise<CloudResult<Subject[]>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();
    const { data, error } = await client
      .from('subjects')
      .select('*')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true });

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    return { data: ((data as DbSubjectRow[]) ?? []).map(mapDbSubject), error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

export async function createSubject(subject: Subject): Promise<CloudResult<Subject>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const id = isUuid(subject.id) ? subject.id : generateUuid();
    const legacyId = isUuid(subject.id) ? null : subject.id;

    const { data, error } = await client
      .from('subjects')
      .insert({
        id,
        user_id: userId,
        legacy_id: legacyId,
        name: subject.name.trim(),
        code: subject.code?.trim() ?? '',
        color: subject.color || '#0D9488',
        target_percent: subject.targetPercent ?? null,
        faculty: subject.faculty?.trim() || null,
        room: subject.room?.trim() || null,
        credits: subject.credits ?? null,
      })
      .select('*')
      .single();

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    return { data: mapDbSubject(data as DbSubjectRow), error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

/**
 * Bulk-creates imported subjects while returning a map of originalId -> confirmed cloud UUID.
 * Uses legacy_id lookup first to prevent duplicate subjects on repeated imports.
 */
export async function createSubjectsBulk(
  subjects: Subject[]
): Promise<CloudResult<{ subjects: Subject[]; idMap: Record<string, string> }>> {
  if (subjects.length === 0) {
    return { data: { subjects: [], idMap: {} }, error: null };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const idMap: Record<string, string> = {};
    const created: Subject[] = [];

    for (const s of subjects) {
      const legacyId = isUuid(s.id) ? null : s.id;
      if (legacyId) {
        const { data: existing } = await client
          .from('subjects')
          .select('*')
          .eq('user_id', userId)
          .eq('legacy_id', legacyId)
          .is('deleted_at', null)
          .maybeSingle();

        if (existing) {
          const mapped = mapDbSubject(existing as DbSubjectRow);
          idMap[s.id] = mapped.id;
          created.push(mapped);
          continue;
        }
      }

      const res = await createSubject(s);
      if (res.error || !res.data) {
        return { error: res.error ?? 'Failed to create subject.', isAuthError: res.isAuthError, isNetworkError: res.isNetworkError };
      }
      idMap[s.id] = res.data.id;
      created.push(res.data);
    }

    return { data: { subjects: created, idMap }, error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

export async function updateSubject(subject: Subject): Promise<CloudResult<Subject>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const { data, error } = await client
      .from('subjects')
      .update({
        name: subject.name.trim(),
        code: subject.code?.trim() ?? '',
        color: subject.color || '#0D9488',
        target_percent: subject.targetPercent ?? null,
        faculty: subject.faculty?.trim() || null,
        room: subject.room?.trim() || null,
        credits: subject.credits ?? null,
      })
      .eq('id', subject.id)
      .eq('user_id', userId)
      .select('*')
      .single();

    if (error) {
      const m = mapCloudError(error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }
    return { data: mapDbSubject(data as DbSubjectRow), error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

export async function softDeleteSubject(subjectId: string): Promise<CloudResult> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();
    const now = new Date().toISOString();

    // Soft-delete dependent timetable/extra rows first while keeping attendance snapshots intact.
    const { error: ttError } = await client
      .from('timetable')
      .update({ deleted_at: now })
      .eq('user_id', userId)
      .eq('subject_id', subjectId)
      .is('deleted_at', null);

    if (ttError) {
      const m = mapCloudError(ttError);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    const { error } = await client
      .from('subjects')
      .update({ deleted_at: now })
      .eq('id', subjectId)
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
