import type {
  AppData,
  AttendanceRecord,
  AttendanceStatus,
  ClassType,
  ExtraClass,
  Holiday,
  Subject,
  ThemeMode,
  TimetableSlot,
  UserProfile,
} from '../types';

export type MigrationStage =
  | 'profile'
  | 'settings'
  | 'subjects'
  | 'timetable'
  | 'extra_classes'
  | 'attendance'
  | 'holidays'
  | 'verifying';

export interface MigrationRecordIssue {
  key: string;
  stage: Exclude<MigrationStage, 'verifying'>;
  label: string;
  reason: string;
  retryable?: boolean;
}

export interface MigrationCounts {
  profile: number;
  settings: number;
  subjects: number;
  timetable: number;
  extraClasses: number;
  attendance: number;
  holidays: number;
}

export const LOCAL_STORAGE_KEY = 'bunkiq_data_v1';

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const TIME_HHMM_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DATE_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_CLASS_TYPES = new Set<ClassType>(['lecture', 'lab', 'tutorial', 'seminar', 'other']);
const VALID_ATTENDANCE_STATUSES = new Set<AttendanceStatus>([
  'present',
  'absent',
  'excused',
  'cancelled',
]);
const VALID_HOLIDAY_KINDS = new Set<Holiday['kind']>(['holiday', 'exam', 'break']);
const VALID_THEMES = new Set<ThemeMode>(['light', 'dark', 'system']);

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_ISO_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidTime(value: unknown): value is string {
  return typeof value === 'string' && TIME_HHMM_RE.test(value);
}

export function normalizeHexColor(value: unknown): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (HEX_COLOR_RE.test(trimmed)) return trimmed;
  }
  return '#0D9488';
}

export function sanitizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function computeLocalCounts(data: Partial<AppData> | null): MigrationCounts {
  if (!data) {
    return {
      profile: 0,
      settings: 0,
      subjects: 0,
      timetable: 0,
      extraClasses: 0,
      attendance: 0,
      holidays: 0,
    };
  }
  const hasProfile = Boolean(
    data.profile &&
      (sanitizeText(data.profile.studentName) ||
        sanitizeText(data.profile.institution) ||
        sanitizeText(data.profile.rollNumber) ||
        sanitizeText(data.profile.semester))
  );
  const hasSettings = Boolean(data.profile);
  return {
    profile: hasProfile ? 1 : 0,
    settings: hasSettings ? 1 : 0,
    subjects: Array.isArray(data.subjects) ? data.subjects.length : 0,
    timetable: Array.isArray(data.timetable) ? data.timetable.length : 0,
    extraClasses: Array.isArray(data.extraClasses) ? data.extraClasses.length : 0,
    attendance:
      data.records && typeof data.records === 'object' ? Object.keys(data.records).length : 0,
    holidays: Array.isArray(data.holidays) ? data.holidays.length : 0,
  };
}

export function sumCounts(counts: MigrationCounts): number {
  return (
    counts.profile +
    counts.settings +
    counts.subjects +
    counts.timetable +
    counts.extraClasses +
    counts.attendance +
    counts.holidays
  );
}

/**
 * Simple non-cryptographic checksum (FNV-1a 32-bit) to confirm localStorage['bunkiq_data_v1']
 * remained byte-for-byte unchanged before and after migration.
 */
export function computeRawChecksum(raw: string | null): string {
  if (raw === null) return 'empty';
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${raw.length}:${(hash >>> 0).toString(16)}`;
}

// ============================================================================
// Pure record validators (matching deployed Supabase CHECK constraints)
// ============================================================================

export function validateSubjectRecord(
  raw: unknown
): { ok: true; value: Subject } | { ok: false; reason: string; label: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, label: 'Unknown subject', reason: 'Record is not a valid object.' };
  }
  const s = raw as Record<string, unknown>;
  const id = sanitizeText(s.id);
  const name = sanitizeText(s.name);
  if (!id) {
    return { ok: false, label: name || 'Unnamed subject', reason: 'Missing subject ID.' };
  }
  if (!name) {
    return { ok: false, label: id, reason: 'Subject name is empty.' };
  }

  let targetPercent: number | undefined;
  if (s.targetPercent !== undefined && s.targetPercent !== null && s.targetPercent !== '') {
    const num = Number(s.targetPercent);
    if (!Number.isFinite(num) || num < 1 || num > 100) {
      return {
        ok: false,
        label: name,
        reason: `Invalid targetPercent (${String(s.targetPercent)}). Expected 1–100.`,
      };
    }
    targetPercent = Math.round(num);
  }

  let credits: number | undefined;
  if (s.credits !== undefined && s.credits !== null && s.credits !== '') {
    const num = Number(s.credits);
    if (!Number.isFinite(num) || num <= 0) {
      credits = undefined;
    } else {
      credits = num;
    }
  }

  return {
    ok: true,
    value: {
      id,
      name,
      code: sanitizeText(s.code),
      color: normalizeHexColor(s.color),
      targetPercent,
      faculty: sanitizeText(s.faculty) || undefined,
      room: sanitizeText(s.room) || undefined,
      credits,
    },
  };
}

export function validateTimetableSlotRecord(
  raw: unknown,
  subjectIdMap: Record<string, string>
): { ok: true; value: TimetableSlot; cloudSubjectId: string } | { ok: false; reason: string; label: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, label: 'Unknown slot', reason: 'Record is not a valid object.' };
  }
  const t = raw as Record<string, unknown>;
  const id = sanitizeText(t.id);
  const rawSubjectId = sanitizeText(t.subjectId);
  const startTime = sanitizeText(t.startTime);
  const endTime = sanitizeText(t.endTime);
  const label = `Slot ${startTime || '?'}–${endTime || '?'}`;

  if (!id) return { ok: false, label, reason: 'Missing timetable slot ID.' };
  const cloudSubjectId = subjectIdMap[rawSubjectId];
  if (!cloudSubjectId) {
    return {
      ok: false,
      label,
      reason: `Referenced subject "${rawSubjectId || 'missing'}" was not found.`,
    };
  }

  const dayOfWeek = Number(t.dayOfWeek);
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
    return {
      ok: false,
      label,
      reason: `Invalid dayOfWeek (${String(t.dayOfWeek)}). Expected integer 0–6.`,
    };
  }
  if (!isValidTime(startTime) || !isValidTime(endTime) || endTime <= startTime) {
    return {
      ok: false,
      label,
      reason: `Invalid time range (${startTime}–${endTime}). Expected HH:mm with endTime > startTime.`,
    };
  }

  const rawType = sanitizeText(t.type) as ClassType;
  const type: ClassType = VALID_CLASS_TYPES.has(rawType) ? rawType : 'lecture';

  return {
    ok: true,
    cloudSubjectId,
    value: {
      id,
      subjectId: rawSubjectId,
      dayOfWeek,
      startTime,
      endTime,
      room: sanitizeText(t.room) || undefined,
      faculty: sanitizeText(t.faculty) || undefined,
      type,
    },
  };
}

export function validateExtraClassRecord(
  raw: unknown,
  subjectIdMap: Record<string, string>
): { ok: true; value: ExtraClass; cloudSubjectId: string } | { ok: false; reason: string; label: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, label: 'Unknown extra class', reason: 'Record is not a valid object.' };
  }
  const e = raw as Record<string, unknown>;
  const id = sanitizeText(e.id);
  const rawSubjectId = sanitizeText(e.subjectId);
  const date = sanitizeText(e.date);
  const startTime = sanitizeText(e.startTime);
  const endTime = sanitizeText(e.endTime);
  const label = `Extra class ${date || '?'} ${startTime || '?'}`;

  if (!id) return { ok: false, label, reason: 'Missing extra class ID.' };
  const cloudSubjectId = subjectIdMap[rawSubjectId];
  if (!cloudSubjectId) {
    return {
      ok: false,
      label,
      reason: `Referenced subject "${rawSubjectId || 'missing'}" was not found.`,
    };
  }
  if (!isValidIsoDate(date)) {
    return { ok: false, label, reason: `Invalid date "${date}". Expected YYYY-MM-DD.` };
  }
  if (!isValidTime(startTime) || !isValidTime(endTime) || endTime <= startTime) {
    return {
      ok: false,
      label,
      reason: `Invalid time range (${startTime}–${endTime}). Expected HH:mm with endTime > startTime.`,
    };
  }

  const rawType = sanitizeText(e.type) as ClassType;
  const type: ClassType = VALID_CLASS_TYPES.has(rawType) ? rawType : 'lecture';

  return {
    ok: true,
    cloudSubjectId,
    value: {
      id,
      date,
      subjectId: rawSubjectId,
      startTime,
      endTime,
      room: sanitizeText(e.room) || undefined,
      faculty: sanitizeText(e.faculty) || undefined,
      type,
      note: sanitizeText(e.note) || undefined,
    },
  };
}

export function validateAttendanceEntry(
  recordKey: string,
  raw: unknown,
  subjectIdMap: Record<string, string>,
  timetableIdMap: Record<string, string>
):
  | {
      ok: true;
      value: AttendanceRecord;
      legacyKey: string;
      cloudSubjectId: string | null;
      cloudTimetableId: string | null;
      warnings: string[];
    }
  | { ok: false; reason: string; label: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, label: recordKey, reason: 'Record is not a valid object.' };
  }
  const r = raw as Record<string, unknown>;
  const date = sanitizeText(r.date);
  const slotId = sanitizeText(r.slotId) || recordKey.split('__')[1] || '';
  const legacyKey = sanitizeText(r.id) || recordKey || `${date}__${slotId}`;
  const label = `Attendance ${date || '?'} (${slotId || legacyKey})`;

  if (!isValidIsoDate(date)) {
    return { ok: false, label, reason: `Invalid record date "${date}". Expected YYYY-MM-DD.` };
  }
  const status = sanitizeText(r.status) as AttendanceStatus;
  if (!VALID_ATTENDANCE_STATUSES.has(status)) {
    return { ok: false, label, reason: `Invalid status "${String(r.status)}".` };
  }
  const startTime = sanitizeText(r.startTime);
  const endTime = sanitizeText(r.endTime);
  if (!isValidTime(startTime) || !isValidTime(endTime) || endTime <= startTime) {
    return {
      ok: false,
      label,
      reason: `Invalid time range (${startTime}–${endTime}). Expected HH:mm with endTime > startTime.`,
    };
  }

  const rawType = sanitizeText(r.type) as ClassType;
  const type: ClassType = VALID_CLASS_TYPES.has(rawType) ? rawType : 'lecture';

  const warnings: string[] = [];
  const rawSubjectId = sanitizeText(r.subjectId);
  const cloudSubjectId = rawSubjectId ? subjectIdMap[rawSubjectId] ?? null : null;
  if (rawSubjectId && !cloudSubjectId) {
    warnings.push(
      `Subject "${rawSubjectId}" not found — preserved historical snapshot with subject_id = NULL.`
    );
  }

  const cloudTimetableId = slotId ? timetableIdMap[slotId] ?? null : null;
  if (slotId && !cloudTimetableId) {
    warnings.push(
      `Timetable slot "${slotId}" not found — preserved historical snapshot with timetable_id = NULL.`
    );
  }

  const updatedAtRaw = sanitizeText(r.updatedAt);
  const parsedMs = updatedAtRaw ? Date.parse(updatedAtRaw) : NaN;
  const updatedAt = Number.isNaN(parsedMs) ? new Date(0).toISOString() : new Date(parsedMs).toISOString();

  return {
    ok: true,
    legacyKey,
    cloudSubjectId,
    cloudTimetableId,
    warnings,
    value: {
      id: legacyKey,
      date,
      slotId: slotId || legacyKey,
      subjectId: rawSubjectId,
      startTime,
      endTime,
      type,
      room: sanitizeText(r.room) || undefined,
      status,
      reason: typeof r.reason === 'string' ? r.reason : undefined,
      note: typeof r.note === 'string' ? r.note : undefined,
      updatedAt,
      isExtra: Boolean(r.isExtra),
    },
  };
}

export function validateHolidayRecord(
  raw: unknown
): { ok: true; value: Holiday } | { ok: false; reason: string; label: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, label: 'Unknown holiday', reason: 'Record is not a valid object.' };
  }
  const h = raw as Record<string, unknown>;
  const id = sanitizeText(h.id);
  const name = sanitizeText(h.name);
  const startDate = sanitizeText(h.startDate);
  const endDate = sanitizeText(h.endDate) || startDate;
  const label = name || `Holiday ${startDate || '?'}`;

  if (!id) return { ok: false, label, reason: 'Missing holiday ID.' };
  if (!name) return { ok: false, label, reason: 'Holiday name is empty.' };
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
    return { ok: false, label, reason: `Invalid date(s) (${startDate} to ${endDate}).` };
  }
  if (endDate < startDate) {
    return { ok: false, label, reason: `End date (${endDate}) is earlier than start date (${startDate}).` };
  }

  const rawKind = sanitizeText(h.kind) as Holiday['kind'];
  const kind: Holiday['kind'] = VALID_HOLIDAY_KINDS.has(rawKind) ? rawKind : 'holiday';

  return {
    ok: true,
    value: {
      id,
      name,
      startDate,
      endDate,
      kind,
    },
  };
}

export function sanitizeSettingsForCloud(profile: Partial<UserProfile>): {
  payload: Record<string, unknown>;
  warnings: string[];
} {
  const warnings: string[] = [];
  const payload: Record<string, unknown> = {};

  if (profile.defaultTargetPercent !== undefined) {
    const n = Math.round(Number(profile.defaultTargetPercent));
    if (Number.isFinite(n) && n >= 1 && n <= 100) {
      payload.default_target_percent = n;
    } else {
      payload.default_target_percent = 75;
      warnings.push(`Invalid defaultTargetPercent "${String(profile.defaultTargetPercent)}" — defaulted to 75.`);
    }
  }

  const start = isValidIsoDate(profile.semesterStart) ? profile.semesterStart : null;
  let end = isValidIsoDate(profile.semesterEnd) ? profile.semesterEnd : null;
  if (start && end && end < start) {
    warnings.push(`Semester end (${end}) was before start (${start}) — skipped end date.`);
    end = null;
  }
  if (start !== null) payload.semester_start = start;
  if (end !== null) payload.semester_end = end;

  if (typeof profile.excusedCountsAsPresent === 'boolean') {
    payload.excused_counts_as_present = profile.excusedCountsAsPresent;
  }
  if (profile.theme && VALID_THEMES.has(profile.theme)) {
    payload.theme = profile.theme;
  }
  if (Array.isArray(profile.quickReasons)) {
    const cleaned = profile.quickReasons
      .map((r) => (typeof r === 'string' ? r.trim() : ''))
      .filter(Boolean);
    if (cleaned.length > 0) payload.quick_reasons = Array.from(new Set(cleaned));
  }
  if (typeof profile.reminderEnabled === 'boolean') {
    payload.reminder_enabled = profile.reminderEnabled;
  }
  if (profile.reminderTime && isValidTime(profile.reminderTime)) {
    payload.reminder_time = profile.reminderTime;
  }

  return { payload, warnings };
}

/**
 * Conflict strategy for records existing in both localStorage and Supabase:
 * - Compare timestamps (`updatedAt` vs `serverUpdatedAt`) with a 1000ms tolerance.
 * - If identical fields, return `'skip_identical'`.
 * - If cloud is newer (or timestamps cannot be safely compared), return `'skip_cloud_newer'` (NEVER blindly overwrite!).
 * - Only when local timestamp is strictly newer (> 1000ms) return `'update_from_local'`.
 */
export function decideAttendanceMergeAction(
  local: AttendanceRecord,
  server: {
    status: AttendanceStatus;
    reason: string | null;
    note: string | null;
    subject_id: string | null;
    timetable_id: string | null;
    updated_at: string;
    deleted_at: string | null;
  },
  resolvedSubjectId: string | null,
  resolvedTimetableId: string | null
): 'skip_identical' | 'skip_cloud_newer' | 'skip_uncertain_timestamp' | 'update_from_local' {
  const identical =
    server.deleted_at === null &&
    server.status === local.status &&
    (server.reason || '') === (local.reason || '') &&
    (server.note || '') === (local.note || '') &&
    (server.subject_id || null) === (resolvedSubjectId || null) &&
    (server.timetable_id || null) === (resolvedTimetableId || null);

  if (identical) return 'skip_identical';

  const localMs = Date.parse(local.updatedAt);
  const serverMs = Date.parse(server.updated_at);
  const localValid = Number.isFinite(localMs) && localMs > 0;
  const serverValid = Number.isFinite(serverMs) && serverMs > 0;

  if (!localValid || !serverValid) {
    return 'skip_uncertain_timestamp';
  }

  if (localMs > serverMs + 1000) {
    return 'update_from_local';
  }

  return 'skip_cloud_newer';
}

export function buildTimetableNaturalKey(
  subjectId: string,
  isExtra: boolean,
  dayOrDate: number | string,
  startTime: string,
  endTime: string,
  classType: string
): string {
  return `${subjectId}|${isExtra ? 'E' : 'R'}|${dayOrDate}|${startTime}|${endTime}|${classType}`;
}

export function buildHolidayNaturalKey(
  name: string,
  startDate: string,
  endDate: string,
  kind: string
): string {
  return `${name.trim().toLowerCase()}|${startDate}|${endDate}|${kind}`;
}
