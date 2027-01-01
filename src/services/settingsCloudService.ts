import type { UserProfile } from '../types';
import { requireSupabase } from '../lib/supabase';
import {
  type CloudResult,
  type DbProfileRow,
  type DbUserSettingsRow,
  getAuthenticatedUserId,
  mapCloudError,
  mapDbProfileAndSettings,
} from './cloudDataService';

export async function fetchProfileAndSettings(): Promise<CloudResult<UserProfile>> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const [profileRes, settingsRes] = await Promise.all([
      client.from('profiles').select('*').eq('id', userId).maybeSingle(),
      client.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
    ]);

    const err = profileRes.error || settingsRes.error;
    if (err) {
      const m = mapCloudError(err);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    return {
      data: mapDbProfileAndSettings(
        (profileRes.data as DbProfileRow | null) ?? null,
        (settingsRes.data as DbUserSettingsRow | null) ?? null
      ),
      error: null,
    };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}

/**
 * Splits a UserProfile patch between `profiles` (identity) and `user_settings` (rules/preferences).
 * Only sends queries to the table(s) that actually changed.
 */
export async function updateProfileAndSettings(
  patch: Partial<UserProfile>
): Promise<CloudResult> {
  try {
    const userId = await getAuthenticatedUserId();
    const client = requireSupabase();

    const profilePatch: Record<string, unknown> = {};
    if (patch.studentName !== undefined) profilePatch.student_name = patch.studentName;
    if (patch.institution !== undefined) profilePatch.institution = patch.institution;
    if (patch.semester !== undefined) profilePatch.semester = patch.semester;
    if (patch.rollNumber !== undefined) profilePatch.roll_number = patch.rollNumber;

    const settingsPatch: Record<string, unknown> = {};
    if (patch.defaultTargetPercent !== undefined) {
      settingsPatch.default_target_percent = patch.defaultTargetPercent;
    }
    if (patch.semesterStart !== undefined) settingsPatch.semester_start = patch.semesterStart || null;
    if (patch.semesterEnd !== undefined) settingsPatch.semester_end = patch.semesterEnd || null;
    if (patch.excusedCountsAsPresent !== undefined) {
      settingsPatch.excused_counts_as_present = patch.excusedCountsAsPresent;
    }
    if (patch.theme !== undefined) settingsPatch.theme = patch.theme;
    if (patch.quickReasons !== undefined) settingsPatch.quick_reasons = patch.quickReasons;
    if (patch.reminderEnabled !== undefined) settingsPatch.reminder_enabled = patch.reminderEnabled;
    if (patch.reminderTime !== undefined) settingsPatch.reminder_time = patch.reminderTime;

    const ops: PromiseLike<{ error: unknown }>[] = [];

    if (Object.keys(profilePatch).length > 0) {
      ops.push(
        client
          .from('profiles')
          .upsert({ id: userId, ...profilePatch }, { onConflict: 'id' })
      );
    }

    if (Object.keys(settingsPatch).length > 0) {
      ops.push(
        client
          .from('user_settings')
          .upsert({ user_id: userId, ...settingsPatch }, { onConflict: 'user_id' })
      );
    }

    if (ops.length === 0) return { error: null };

    const results = await Promise.all(ops);
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      const m = mapCloudError(failed.error);
      return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
    }

    return { error: null };
  } catch (err) {
    const m = mapCloudError(err);
    return { error: m.message, isAuthError: m.isAuthError, isNetworkError: m.isNetworkError };
  }
}
