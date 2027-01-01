export type AttendanceStatus = 'present' | 'absent' | 'excused' | 'cancelled';

export type ClassType = 'lecture' | 'lab' | 'tutorial' | 'seminar' | 'other';

export type ThemeMode = 'light' | 'dark' | 'system';

export type AppView =
  | 'today'
  | 'timetable'
  | 'subjects'
  | 'calendar'
  | 'reports'
  | 'settings';

export interface Subject {
  id: string;
  name: string;
  code: string;
  color: string;
  targetPercent?: number;
  faculty?: string;
  room?: string;
  credits?: number;
}

export interface TimetableSlot {
  id: string;
  subjectId: string;
  dayOfWeek: number; // 0 = Sun, 1 = Mon, ... 6 = Sat
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
  room?: string;
  faculty?: string;
  type: ClassType;
}

export interface ExtraClass {
  id: string;
  date: string; // "YYYY-MM-DD"
  subjectId: string;
  startTime: string;
  endTime: string;
  room?: string;
  faculty?: string;
  type: ClassType;
  note?: string;
}

export interface AttendanceRecord {
  id: string; // `${date}__${slotId}`
  date: string; // "YYYY-MM-DD"
  slotId: string;
  subjectId: string;
  startTime: string;
  endTime: string;
  type: ClassType;
  room?: string;
  status: AttendanceStatus;
  reason?: string;
  note?: string;
  updatedAt: string;
  isExtra?: boolean;
}

export interface Holiday {
  id: string;
  name: string;
  startDate: string; // "YYYY-MM-DD"
  endDate: string; // "YYYY-MM-DD"
  kind: 'holiday' | 'exam' | 'break';
}

export interface TimetableAttachmentMeta {
  name: string;
  type: string;
  size: number;
  uploadedAt: string;
}

export interface UserProfile {
  studentName: string;
  institution: string;
  semester: string;
  rollNumber: string;
  defaultTargetPercent: number;
  semesterStart: string;
  semesterEnd: string;
  excusedCountsAsPresent: boolean;
  theme: ThemeMode;
  quickReasons: string[];
  reminderEnabled: boolean;
  reminderTime: string;
}

export interface AppData {
  version: number;
  profile: UserProfile;
  subjects: Subject[];
  timetable: TimetableSlot[];
  extraClasses: ExtraClass[];
  records: Record<string, AttendanceRecord>; // keyed by `${date}__${slotId}`
  holidays: Holiday[];
  attachmentMeta?: TimetableAttachmentMeta | null;
}

export interface ScheduledSession {
  key: string; // `${date}__${slotId}`
  date: string;
  slotId: string;
  subjectId: string;
  subject?: Subject;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  room?: string;
  faculty?: string;
  type: ClassType;
  isExtra: boolean;
  extraNote?: string;
  record?: AttendanceRecord;
}

export interface SubjectStats {
  subject: Subject;
  target: number;
  totalHeld: number; // excludes cancelled & optionally excused
  totalScheduledMarked: number; // includes cancelled
  present: number;
  absent: number;
  excused: number;
  cancelled: number;
  unmarkedPast: number;
  totalMinutesPresent: number;
  totalMinutesHeld: number;
  percentage: number; // 0-100
  status: 'safe' | 'warning' | 'danger' | 'none';
  canBunk: number; // safe skips while staying >= target
  mustAttend: number; // consecutive classes needed to reach >= target
  weeklySlots: number;
  weeklyMinutes: number;
}
