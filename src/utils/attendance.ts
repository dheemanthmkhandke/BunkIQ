import {
  AppData,
  AttendanceRecord,
  Holiday,
  ScheduledSession,
  Subject,
  SubjectStats,
} from '../types';

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun

export const SUBJECT_COLORS = [
  '#0D9488', // Teal
  '#2563EB', // Blue
  '#D97706', // Amber
  '#7C3AED', // Violet
  '#E11D48', // Rose
  '#059669', // Emerald
  '#EA580C', // Orange
  '#0284C7', // Sky
  '#DB2777', // Pink
  '#4F46E5', // Indigo
];

export const DEFAULT_QUICK_REASONS = [
  'Sick / Medical',
  'Overslept',
  'Personal Work',
  'Family Emergency',
  'Travel / Commute',
  'Assignment / Exam Prep',
  'College Event / Duty',
];

export function genId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function todayISO(): string {
  const now = new Date();
  return toLocalISO(now);
}

export function toLocalISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysISO(iso: string, days: number): string {
  const d = parseLocalISO(iso);
  d.setDate(d.getDate() + days);
  return toLocalISO(d);
}

export function formatReadableDate(iso: string, includeYear = false): string {
  const d = parseLocalISO(iso);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

export function formatShortDate(iso: string): string {
  const d = parseLocalISO(iso);
  return d.toLocaleDateString('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesBetween(start: string, end: string): number {
  const diff = timeToMinutes(end) - timeToMinutes(start);
  return diff > 0 ? diff : 0;
}

export function formatDuration(minutes: number): string {
  if (minutes <= 0) return '0m';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatTime12(hhmm: string): string {
  if (!hhmm) return '';
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const h = hRaw ?? 0;
  const m = String(mRaw ?? 0).padStart(2, '0');
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${period}`;
}

export function getHolidayForDate(dateISO: string, holidays: Holiday[]): Holiday | undefined {
  return holidays.find((h) => dateISO >= h.startDate && dateISO <= h.endDate);
}

export function getSessionLiveState(
  dateISO: string,
  startTime: string,
  endTime: string
): 'past' | 'live' | 'upcoming' {
  const today = todayISO();
  if (dateISO < today) return 'past';
  if (dateISO > today) return 'upcoming';
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const s = timeToMinutes(startTime);
  const e = timeToMinutes(endTime);
  if (nowMin >= s && nowMin < e) return 'live';
  if (nowMin >= e) return 'past';
  return 'upcoming';
}

export function getSessionsForDate(data: AppData, dateISO: string): ScheduledSession[] {
  const dateObj = parseLocalISO(dateISO);
  const dow = dateObj.getDay();
  const subjectMap = new Map(data.subjects.map((s) => [s.id, s]));

  const sessionsMap = new Map<string, ScheduledSession>();

  // 1) Pull dynamic timetable slots for this weekday
  for (const slot of data.timetable) {
    if (slot.dayOfWeek !== dow) continue;
    const key = `${dateISO}__${slot.id}`;
    const existingRecord = data.records[key];
    const startTime = existingRecord?.startTime || slot.startTime;
    const endTime = existingRecord?.endTime || slot.endTime;
    const subjectId = existingRecord?.subjectId || slot.subjectId;
    sessionsMap.set(key, {
      key,
      date: dateISO,
      slotId: slot.id,
      subjectId,
      subject: subjectMap.get(subjectId),
      startTime,
      endTime,
      durationMinutes: minutesBetween(startTime, endTime),
      room: existingRecord?.room || slot.room || subjectMap.get(subjectId)?.room,
      faculty: slot.faculty || subjectMap.get(subjectId)?.faculty,
      type: existingRecord?.type || slot.type,
      isExtra: false,
      record: existingRecord,
    });
  }

  // 2) Add extra classes on this date (preserve historical record snapshot if edited later)
  for (const extra of data.extraClasses) {
    if (extra.date !== dateISO) continue;
    const key = `${dateISO}__${extra.id}`;
    const existingRecord = data.records[key];
    const startTime = existingRecord?.startTime || extra.startTime;
    const endTime = existingRecord?.endTime || extra.endTime;
    const subjectId = existingRecord?.subjectId || extra.subjectId;
    sessionsMap.set(key, {
      key,
      date: dateISO,
      slotId: extra.id,
      subjectId,
      subject: subjectMap.get(subjectId),
      startTime,
      endTime,
      durationMinutes: minutesBetween(startTime, endTime),
      room: existingRecord?.room || extra.room || subjectMap.get(subjectId)?.room,
      faculty: extra.faculty || subjectMap.get(subjectId)?.faculty,
      type: existingRecord?.type || extra.type,
      isExtra: true,
      extraNote: extra.note,
      record: existingRecord,
    });
  }

  // 3) Include orphaned historical records (if a timetable slot was deleted later!)
  for (const rec of Object.values(data.records)) {
    if (rec.date !== dateISO) continue;
    if (sessionsMap.has(rec.id)) continue;
    sessionsMap.set(rec.id, {
      key: rec.id,
      date: rec.date,
      slotId: rec.slotId,
      subjectId: rec.subjectId,
      subject: subjectMap.get(rec.subjectId),
      startTime: rec.startTime,
      endTime: rec.endTime,
      durationMinutes: minutesBetween(rec.startTime, rec.endTime),
      room: rec.room || subjectMap.get(rec.subjectId)?.room,
      faculty: subjectMap.get(rec.subjectId)?.faculty,
      type: rec.type,
      isExtra: Boolean(rec.isExtra),
      record: rec,
    });
  }

  return Array.from(sessionsMap.values()).sort(
    (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
  );
}

/**
 * Exact bunk/recovery calculation:
 * - safe to bunk k: floor((present / T) - total) where T = target/100
 * - must attend k: ceil((T * total - present) / (1 - T))
 */
export function computeBunkAdvice(
  present: number,
  total: number,
  targetPercent: number
): { canBunk: number; mustAttend: number } {
  if (total === 0) return { canBunk: 0, mustAttend: 0 };
  const T = Math.min(Math.max(targetPercent, 1), 100) / 100;
  const pct = (present / total) * 100;
  if (pct + 1e-9 >= targetPercent) {
    const canBunk = Math.floor(present / T - total + 1e-9);
    return { canBunk: Math.max(0, canBunk), mustAttend: 0 };
  }
  if (T >= 1) {
    return { canBunk: 0, mustAttend: Infinity };
  }
  const mustAttend = Math.ceil((T * total - present) / (1 - T) - 1e-9);
  return { canBunk: 0, mustAttend: Math.max(1, mustAttend) };
}

export function getUnmarkedPastSessions(
  data: AppData,
  maxDaysBack = 60
): ScheduledSession[] {
  const today = todayISO();
  const startISO =
    data.profile.semesterStart && data.profile.semesterStart <= today
      ? data.profile.semesterStart
      : addDaysISO(today, -14);

  const minAllowed = addDaysISO(today, -maxDaysBack);
  const from = startISO > minAllowed ? startISO : minAllowed;

  const missing: ScheduledSession[] = [];
  let cursor = from;
  let guard = 0;
  while (cursor <= today && guard < 90) {
    guard++;
    if (!getHolidayForDate(cursor, data.holidays)) {
      const sessions = getSessionsForDate(data, cursor);
      for (const s of sessions) {
        if (s.record) continue;
        const liveState = getSessionLiveState(cursor, s.startTime, s.endTime);
        if (cursor < today || liveState === 'past') {
          missing.push(s);
        }
      }
    }
    cursor = addDaysISO(cursor, 1);
  }
  return missing;
}

export function computeSubjectStats(
  subject: Subject,
  data: AppData,
  unmarkedPool?: ScheduledSession[]
): SubjectStats {
  const target = subject.targetPercent ?? data.profile.defaultTargetPercent ?? 75;
  const excusedAsPresent = data.profile.excusedCountsAsPresent;

  let present = 0;
  let absent = 0;
  let excused = 0;
  let cancelled = 0;
  let totalMinutesPresent = 0;
  let totalMinutesHeld = 0;

  for (const rec of Object.values(data.records)) {
    if (rec.subjectId !== subject.id) continue;
    const mins = minutesBetween(rec.startTime, rec.endTime);
    if (rec.status === 'present') {
      present++;
      totalMinutesPresent += mins;
      totalMinutesHeld += mins;
    } else if (rec.status === 'absent') {
      absent++;
      totalMinutesHeld += mins;
    } else if (rec.status === 'excused') {
      excused++;
      if (excusedAsPresent) {
        totalMinutesPresent += mins;
        totalMinutesHeld += mins;
      }
    } else if (rec.status === 'cancelled') {
      cancelled++;
    }
  }

  const effectivePresent = present + (excusedAsPresent ? excused : 0);
  const totalHeld = present + absent + (excusedAsPresent ? excused : 0);
  const totalScheduledMarked = present + absent + excused + cancelled;
  const percentage = totalHeld > 0 ? (effectivePresent / totalHeld) * 100 : 0;

  const { canBunk, mustAttend } = computeBunkAdvice(effectivePresent, totalHeld, target);

  let status: SubjectStats['status'] = 'none';
  if (totalHeld > 0) {
    if (percentage + 1e-9 >= target + 5) status = 'safe';
    else if (percentage + 1e-9 >= target) status = 'warning';
    else status = 'danger';
  }

  const weeklySlotsList = data.timetable.filter((s) => s.subjectId === subject.id);
  const weeklyMinutes = weeklySlotsList.reduce(
    (sum, s) => sum + minutesBetween(s.startTime, s.endTime),
    0
  );

  const unmarkedPast = (unmarkedPool || []).filter((s) => s.subjectId === subject.id).length;

  return {
    subject,
    target,
    totalHeld,
    totalScheduledMarked,
    present,
    absent,
    excused,
    cancelled,
    unmarkedPast,
    totalMinutesPresent,
    totalMinutesHeld,
    percentage,
    status,
    canBunk,
    mustAttend,
    weeklySlots: weeklySlotsList.length,
    weeklyMinutes,
  };
}

export function computeOverallStats(data: AppData) {
  const excusedAsPresent = data.profile.excusedCountsAsPresent;
  let present = 0;
  let absent = 0;
  let excused = 0;
  let cancelled = 0;
  let totalMinutesPresent = 0;
  let totalMinutesHeld = 0;

  for (const rec of Object.values(data.records)) {
    const mins = minutesBetween(rec.startTime, rec.endTime);
    if (rec.status === 'present') {
      present++;
      totalMinutesPresent += mins;
      totalMinutesHeld += mins;
    } else if (rec.status === 'absent') {
      absent++;
      totalMinutesHeld += mins;
    } else if (rec.status === 'excused') {
      excused++;
      if (excusedAsPresent) {
        totalMinutesPresent += mins;
        totalMinutesHeld += mins;
      }
    } else if (rec.status === 'cancelled') {
      cancelled++;
    }
  }

  const effectivePresent = present + (excusedAsPresent ? excused : 0);
  const totalHeld = present + absent + (excusedAsPresent ? excused : 0);
  const percentage = totalHeld > 0 ? (effectivePresent / totalHeld) * 100 : 0;
  const target = data.profile.defaultTargetPercent || 75;
  const { canBunk, mustAttend } = computeBunkAdvice(effectivePresent, totalHeld, target);

  return {
    present,
    absent,
    excused,
    cancelled,
    effectivePresent,
    totalHeld,
    totalMinutesPresent,
    totalMinutesHeld,
    percentage,
    target,
    canBunk,
    mustAttend,
  };
}

export function getRecordsForSubject(
  data: AppData,
  subjectId: string,
  fromDate?: string,
  toDate?: string
): AttendanceRecord[] {
  return Object.values(data.records)
    .filter((r) => {
      if (r.subjectId !== subjectId) return false;
      if (fromDate && r.date < fromDate) return false;
      if (toDate && r.date > toDate) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
    });
}

export function getAttendanceStreak(data: AppData): number {
  const byDate = new Map<string, AttendanceRecord[]>();
  for (const rec of Object.values(data.records)) {
    if (rec.status === 'cancelled') continue;
    const list = byDate.get(rec.date);
    if (list) list.push(rec);
    else byDate.set(rec.date, [rec]);
  }
  const dates = Array.from(byDate.keys()).sort().reverse();
  let streak = 0;
  for (const date of dates) {
    const dayRecords = byDate.get(date)!;
    if (dayRecords.some((r) => r.status === 'absent')) break;
    streak++;
  }
  return streak;
}
