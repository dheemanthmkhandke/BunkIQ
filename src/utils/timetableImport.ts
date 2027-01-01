import * as XLSX from 'xlsx';
import { ClassType, Subject, TimetableSlot } from '../types';
import { SUBJECT_COLORS, genId } from './attendance';

export interface ParsedImportResult {
  subjects: Subject[];
  slots: TimetableSlot[];
  warnings: string[];
  rawRowCount: number;
}

const DAY_ALIASES: Record<string, number> = {
  sun: 0, sunday: 0, '0': 0,
  mon: 1, monday: 1, mo: 1, '1': 1,
  tue: 2, tues: 2, tuesday: 2, tu: 2, '2': 2,
  wed: 3, wednesday: 3, we: 3, '3': 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, th: 4, '4': 4,
  fri: 5, friday: 5, fr: 5, '5': 5,
  sat: 6, saturday: 6, sa: 6, '6': 6,
};

export function parseDay(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (cleaned in DAY_ALIASES) return DAY_ALIASES[cleaned];
  for (const [k, v] of Object.entries(DAY_ALIASES)) {
    if (cleaned.startsWith(k) && k.length >= 3) return v;
  }
  return null;
}

/**
 * Converts Excel fractional times, "9:00 AM", "14:30", "9.15", "9:00" into "HH:mm"
 */
export function parseTimeToHHMM(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  // Excel serial time fraction (0..1)
  if (typeof raw === 'number' && !Number.isNaN(raw)) {
    const frac = raw >= 1 ? raw % 1 : raw;
    const totalMins = Math.round(frac * 24 * 60);
    const h = Math.floor(totalMins / 60) % 24;
    const m = totalMins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  let s = String(raw).trim().toUpperCase();
  if (!s) return null;

  // Handle "9:00 - 10:00" accidentally passed as single string by taking first part
  s = s.replace('.', ':');

  const ampmMatch = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/);
  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10);
    const m = parseInt(ampmMatch[2] || '0', 10);
    const p = ampmMatch[3];
    if (p === 'PM' && h < 12) h += 12;
    if (p === 'AM' && h === 12) h = 0;
    if (h >= 0 && h < 24 && m >= 0 && m < 60) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  const hmMatch = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (hmMatch) {
    const h = parseInt(hmMatch[1], 10);
    const m = parseInt(hmMatch[2], 10);
    if (h >= 0 && h < 24 && m >= 0 && m < 60) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  const hourOnly = s.match(/^(\d{1,2})$/);
  if (hourOnly) {
    const h = parseInt(hourOnly[1], 10);
    if (h >= 0 && h < 24) return `${String(h).padStart(2, '0')}:00`;
  }

  return null;
}

export function parseClassType(raw: unknown): ClassType {
  const s = String(raw || '').toLowerCase();
  if (s.includes('lab') || s.includes('prac')) return 'lab';
  if (s.includes('tut')) return 'tutorial';
  if (s.includes('sem')) return 'seminar';
  if (s.includes('other')) return 'other';
  return 'lecture';
}

function findColumn(headers: string[], patterns: string[]): number {
  const norm = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  for (const p of patterns) {
    const idx = norm.findIndex((h) => h === p || h.includes(p));
    if (idx !== -1) return idx;
  }
  return -1;
}

function deriveCode(name: string, index: number): string {
  const clean = name.trim().toUpperCase().replace(/[^A-Z0-9 ]/g, '');
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words.map((w) => w[0]).join('').slice(0, 5) + (101 + index);
  }
  return (words[0] || 'SUB').slice(0, 4) + (101 + index);
}

export function parseRowsToTimetable(
  rows: unknown[][],
  existingSubjects: Subject[]
): ParsedImportResult {
  const warnings: string[] = [];
  if (!rows.length) {
    return { subjects: [], slots: [], warnings: ['File appears to be empty.'], rawRowCount: 0 };
  }

  // Locate header row (first non-empty row with >= 2 cells)
  let headerIdx = rows.findIndex((r) => Array.isArray(r) && r.filter((c) => String(c ?? '').trim() !== '').length >= 2);
  if (headerIdx === -1) headerIdx = 0;

  const headers = (rows[headerIdx] || []).map((c) => String(c ?? '').trim());
  const dataRows = rows.slice(headerIdx + 1).filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));

  const dayCol = findColumn(headers, ['day', 'weekday', 'dayofweek']);
  const subjCol = findColumn(headers, ['subject', 'course', 'class', 'name', 'title']);
  const codeCol = findColumn(headers, ['code', 'subjectcode', 'coursecode']);
  const startCol = findColumn(headers, ['starttime', 'start', 'from', 'begin']);
  const endCol = findColumn(headers, ['endtime', 'end', 'to', 'finish']);
  const timeRangeCol = findColumn(headers, ['time', 'timing', 'slot', 'duration', 'schedule']);
  const roomCol = findColumn(headers, ['room', 'location', 'hall', 'venue', 'classroom']);
  const facultyCol = findColumn(headers, ['faculty', 'teacher', 'professor', 'instructor', 'staff']);
  const typeCol = findColumn(headers, ['type', 'kind', 'category']);

  // Fallback positional assumptions if headers weren't recognized
  const usePositional = dayCol === -1 || subjCol === -1;
  const effDay = dayCol !== -1 ? dayCol : 0;
  const effSubj = subjCol !== -1 ? subjCol : 1;
  const effStart = startCol !== -1 ? startCol : (usePositional ? 2 : -1);
  const effEnd = endCol !== -1 ? endCol : (usePositional ? 3 : -1);

  const subjectByName = new Map<string, Subject>();
  existingSubjects.forEach((s) => {
    subjectByName.set(s.name.toLowerCase().trim(), s);
    if (s.code) subjectByName.set(s.code.toLowerCase().trim(), s);
  });

  const newSubjects: Subject[] = [];
  const newSlots: TimetableSlot[] = [];
  let colorIdx = existingSubjects.length;

  dataRows.forEach((row, rIdx) => {
    const lineNum = headerIdx + rIdx + 2;
    const day = parseDay(row[effDay]);
    const subjName = String(row[effSubj] ?? '').trim();

    if (day === null || !subjName) {
      warnings.push(`Skipped row ${lineNum}: missing valid day or subject.`);
      return;
    }

    let startHHMM: string | null = effStart !== -1 ? parseTimeToHHMM(row[effStart]) : null;
    let endHHMM: string | null = effEnd !== -1 ? parseTimeToHHMM(row[effEnd]) : null;

    if ((!startHHMM || !endHHMM) && timeRangeCol !== -1) {
      const rangeStr = String(row[timeRangeCol] ?? '').trim();
      const parts = rangeStr.split(/\s*(?:-|–|—|to)\s*/i);
      if (parts.length >= 2) {
        startHHMM = startHHMM || parseTimeToHHMM(parts[0]);
        endHHMM = endHHMM || parseTimeToHHMM(parts[1]);
      }
    }

    if (!startHHMM || !endHHMM) {
      warnings.push(`Skipped row ${lineNum} (${subjName}): could not parse start/end times.`);
      return;
    }

    if (startHHMM >= endHHMM) {
      warnings.push(`Row ${lineNum} (${subjName}): end time (${endHHMM}) should be after start time (${startHHMM}).`);
    }

    const rawCode = codeCol !== -1 ? String(row[codeCol] ?? '').trim() : '';
    const room = roomCol !== -1 ? String(row[roomCol] ?? '').trim() : undefined;
    const faculty = facultyCol !== -1 ? String(row[facultyCol] ?? '').trim() : undefined;
    const type = typeCol !== -1 ? parseClassType(row[typeCol]) : 'lecture';

    let subject =
      subjectByName.get(subjName.toLowerCase()) ||
      (rawCode ? subjectByName.get(rawCode.toLowerCase()) : undefined);

    if (!subject) {
      subject = {
        id: genId('sub'),
        name: subjName,
        code: rawCode || deriveCode(subjName, colorIdx),
        color: SUBJECT_COLORS[colorIdx % SUBJECT_COLORS.length],
        faculty,
        room,
      };
      colorIdx++;
      newSubjects.push(subject);
      subjectByName.set(subjName.toLowerCase(), subject);
      if (subject.code) subjectByName.set(subject.code.toLowerCase(), subject);
    }

    newSlots.push({
      id: genId('slot'),
      subjectId: subject.id,
      dayOfWeek: day,
      startTime: startHHMM,
      endTime: endHHMM,
      room: room || undefined,
      faculty: faculty || undefined,
      type,
    });
  });

  return {
    subjects: newSubjects,
    slots: newSlots,
    warnings,
    rawRowCount: dataRows.length,
  };
}

export async function parseTimetableFile(
  file: File,
  existingSubjects: Subject[]
): Promise<ParsedImportResult> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.json')) {
    const text = await file.text();
    const json = JSON.parse(text);
    // Support BunkIQ full backup or simple array of row objects
    if (Array.isArray(json)) {
      const headers = Object.keys(json[0] || {});
      const rows = [headers, ...json.map((obj) => headers.map((h) => obj[h]))];
      return parseRowsToTimetable(rows, existingSubjects);
    }
    if (Array.isArray(json.timetable)) {
      return {
        subjects: Array.isArray(json.subjects) ? json.subjects : [],
        slots: json.timetable,
        warnings: [],
        rawRowCount: json.timetable.length,
      };
    }
    return { subjects: [], slots: [], warnings: ['Unrecognized JSON format.'], rawRowCount: 0 };
  }

  // Excel (.xlsx/.xls) or CSV/TSV via SheetJS
  const data = await file.arrayBuffer();
  const workbook = XLSX.read(data, { type: 'array', raw: false });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    return { subjects: [], slots: [], warnings: ['Workbook has no sheets.'], rawRowCount: 0 };
  }
  const sheet = workbook.Sheets[firstSheet];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  return parseRowsToTimetable(rows, existingSubjects);
}

export function parsePastedText(
  text: string,
  existingSubjects: Subject[]
): ParsedImportResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) {
    return { subjects: [], slots: [], warnings: ['Nothing pasted.'], rawRowCount: 0 };
  }
  // Detect delimiter (tab, comma, pipe, or semicolon)
  const sample = lines[0];
  const delim = sample.includes('\t')
    ? '\t'
    : sample.includes('|')
    ? '|'
    : sample.includes(';')
    ? ';'
    : ',';
  const rows = lines.map((l) => l.split(delim).map((cell) => cell.trim()));

  // If first row looks like a real data row (starts with a day name), prepend synthetic headers
  if (parseDay(rows[0][0]) !== null) {
    rows.unshift(['Day', 'Subject', 'Start', 'End', 'Room', 'Type', 'Faculty']);
  }
  return parseRowsToTimetable(rows, existingSubjects);
}

export function downloadTimetableTemplateCSV(): void {
  const csv = [
    'Day,Subject,Code,Start Time,End Time,Room,Type,Faculty',
    'Monday,Data Structures,CS301,09:00,10:00,A-204,Lecture,Dr. Rao',
    'Monday,Database Systems,CS302,10:15,11:15,A-301,Lecture,Prof. Menon',
    'Monday,DSA Lab,CS305L,14:00,16:00,Lab 2,Lab,Prof. Iyer',
    'Tuesday,Operating Systems,CS303,09:00,10:00,B-108,Lecture,Dr. Nair',
    'Wednesday,Computer Networks,CS304,11:00,12:00,B-212,Lecture,Prof. Shetty',
    'Thursday,Database Systems,CS302,09:00,10:00,A-301,Tutorial,Prof. Menon',
    'Friday,Data Structures,CS301,10:15,11:15,A-204,Lecture,Dr. Rao',
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'BunkIQ-Timetable-Template.csv';
  a.click();
  URL.revokeObjectURL(url);
}
