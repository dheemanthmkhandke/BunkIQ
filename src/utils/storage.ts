import { AppData, UserProfile } from '../types';
import { DEFAULT_QUICK_REASONS, todayISO, addDaysISO } from './attendance';

const STORAGE_KEY = 'bunkiq_data_v1';
const IDB_NAME = 'bunkiq_attachments_db';
const IDB_STORE = 'files';
const TIMETABLE_KEY = 'timetable_reference';

export function createDefaultProfile(): UserProfile {
  const today = todayISO();
  return {
    studentName: '',
    institution: '',
    semester: 'Semester 1',
    rollNumber: '',
    defaultTargetPercent: 75,
    semesterStart: addDaysISO(today, -30),
    semesterEnd: addDaysISO(today, 90),
    excusedCountsAsPresent: true,
    theme: 'light',
    quickReasons: [...DEFAULT_QUICK_REASONS],
    reminderEnabled: false,
    reminderTime: '18:00',
  };
}

export function createEmptyData(): AppData {
  return {
    version: 1,
    profile: createDefaultProfile(),
    subjects: [],
    timetable: [],
    extraClasses: [],
    records: {},
    holidays: [],
    attachmentMeta: null,
  };
}

export function loadAppData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyData();
    const parsed = JSON.parse(raw) as Partial<AppData>;
    return {
      version: 1,
      profile: {
        ...createDefaultProfile(),
        ...(parsed.profile || {}),
      },
      subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
      timetable: Array.isArray(parsed.timetable) ? parsed.timetable : [],
      extraClasses: Array.isArray(parsed.extraClasses) ? parsed.extraClasses : [],
      records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
      holidays: Array.isArray(parsed.holidays) ? parsed.holidays : [],
      attachmentMeta: parsed.attachmentMeta || null,
    };
  } catch {
    return createEmptyData();
  }
}

export function saveAppData(data: AppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Handle quota exceeded silently (user can export backup)
  }
}

export function exportBackupJSON(data: AppData): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `BunkIQ-Backup-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// Lightweight IndexedDB storage for timetable reference photo/PDF
function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveTimetableAttachment(file: File): Promise<void> {
  const db = await openIDB();
  const buffer = await file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(
      { buffer, type: file.type, name: file.name, size: file.size },
      TIMETABLE_KEY
    );
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadTimetableAttachment(): Promise<{
  url: string;
  type: string;
  name: string;
  size: number;
} | null> {
  try {
    const db = await openIDB();
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(TIMETABLE_KEY);
      req.onsuccess = () => {
        const val = req.result;
        if (!val || !val.buffer) return resolve(null);
        const blob = new Blob([val.buffer], { type: val.type });
        resolve({
          url: URL.createObjectURL(blob),
          type: val.type,
          name: val.name,
          size: val.size,
        });
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function deleteTimetableAttachment(): Promise<void> {
  try {
    const db = await openIDB();
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(TIMETABLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}
