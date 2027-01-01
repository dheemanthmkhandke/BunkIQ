import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppData,
  AppView,
  AttendanceStatus,
  ExtraClass,
  Holiday,
  ScheduledSession,
  Subject,
  TimetableAttachmentMeta,
  TimetableSlot,
  UserProfile,
} from './types';
import {
  computeOverallStats,
  computeSubjectStats,
  getUnmarkedPastSessions,
  todayISO,
} from './utils/attendance';
import {
  createEmptyData,
  deleteTimetableAttachment,
  loadAppData,
  saveAppData,
} from './utils/storage';
import { buildSampleData } from './data/sampleData';
import { Layout } from './components/Layout';
import { TodayView } from './components/TodayView';
import { TimetableView } from './components/TimetableView';
import { SubjectsView } from './components/SubjectsView';
import { CalendarView } from './components/CalendarView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [activeView, setActiveView] = useState<AppView>('today');
  const [selectedDate, setSelectedDate] = useState<string>(() => todayISO());
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Persist changes to localStorage
  useEffect(() => {
    saveAppData(data);
  }, [data]);

  // Apply light/dark/system theme class on <html>
  const [systemPrefersDark, setSystemPrefersDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isDark =
    data.profile.theme === 'dark' ||
    (data.profile.theme === 'system' && systemPrefersDark);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [isDark]);

  // Capture PWA install prompt
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPWA = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') setInstallPrompt(null);
  };

  // Live metrics for sidebar badges
  const overall = useMemo(() => computeOverallStats(data), [data]);
  const unmarkedPast = useMemo(() => getUnmarkedPastSessions(data), [data]);
  const atRiskCount = useMemo(
    () =>
      data.subjects.filter((s) => {
        const st = computeSubjectStats(s, data);
        return st.totalHeld > 0 && st.percentage < st.target;
      }).length,
    [data]
  );

  // Handlers
  const handleToggleTheme = () => {
    setData((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        theme: isDark ? 'light' : 'dark',
      },
    }));
  };

  const handleMarkSession = useCallback(
    (session: ScheduledSession, status: AttendanceStatus, reason?: string) => {
      setData((prev) => {
        const existing = prev.records[session.key];
        return {
          ...prev,
          records: {
            ...prev.records,
            [session.key]: {
              id: session.key,
              date: session.date,
              slotId: session.slotId,
              subjectId: session.subjectId,
              startTime: session.startTime,
              endTime: session.endTime,
              type: session.type,
              room: session.room,
              status,
              reason: reason !== undefined ? reason : existing?.reason,
              updatedAt: new Date().toISOString(),
              isExtra: session.isExtra,
            },
          },
        };
      });
    },
    []
  );

  const handleClearMark = useCallback((sessionKey: string) => {
    setData((prev) => {
      const next = { ...prev.records };
      delete next[sessionKey];
      return { ...prev, records: next };
    });
  }, []);

  const handleMarkAllPresent = useCallback((sessions: ScheduledSession[]) => {
    setData((prev) => {
      const nextRecords = { ...prev.records };
      for (const session of sessions) {
        if (nextRecords[session.key]?.status === 'cancelled') continue;
        nextRecords[session.key] = {
          id: session.key,
          date: session.date,
          slotId: session.slotId,
          subjectId: session.subjectId,
          startTime: session.startTime,
          endTime: session.endTime,
          type: session.type,
          room: session.room,
          status: 'present',
          updatedAt: new Date().toISOString(),
          isExtra: session.isExtra,
        };
      }
      return { ...prev, records: nextRecords };
    });
  }, []);

  const handleAddExtraClass = useCallback((extra: ExtraClass) => {
    setData((prev) => ({ ...prev, extraClasses: [...prev.extraClasses, extra] }));
  }, []);

  const handleDeleteExtraClass = useCallback((extraId: string) => {
    setData((prev) => ({
      ...prev,
      extraClasses: prev.extraClasses.filter((e) => e.id !== extraId),
    }));
  }, []);

  const handleAddSubject = useCallback((subject: Subject) => {
    setData((prev) => ({ ...prev, subjects: [...prev.subjects, subject] }));
  }, []);

  const handleUpdateSubject = useCallback((subject: Subject) => {
    setData((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => (s.id === subject.id ? subject : s)),
    }));
  }, []);

  const handleDeleteSubject = useCallback((subjectId: string) => {
    setData((prev) => ({
      ...prev,
      subjects: prev.subjects.filter((s) => s.id !== subjectId),
      timetable: prev.timetable.filter((t) => t.subjectId !== subjectId),
      extraClasses: prev.extraClasses.filter((e) => e.subjectId !== subjectId),
    }));
  }, []);

  const handleAddSlots = useCallback((slots: TimetableSlot[]) => {
    setData((prev) => ({ ...prev, timetable: [...prev.timetable, ...slots] }));
  }, []);

  const handleUpdateSlot = useCallback((slot: TimetableSlot) => {
    setData((prev) => ({
      ...prev,
      timetable: prev.timetable.map((t) => (t.id === slot.id ? slot : t)),
    }));
  }, []);

  const handleDeleteSlot = useCallback((slotId: string) => {
    setData((prev) => ({
      ...prev,
      timetable: prev.timetable.filter((t) => t.id !== slotId),
    }));
  }, []);

  const handleImportTimetable = useCallback(
    (subjects: Subject[], slots: TimetableSlot[], mode: 'merge' | 'replace') => {
      setData((prev) => {
        const mergedSubjects =
          mode === 'replace'
            ? subjects.length > 0
              ? subjects
              : prev.subjects
            : [...prev.subjects, ...subjects.filter((ns) => !prev.subjects.some((es) => es.id === ns.id))];
        const mergedSlots = mode === 'replace' ? slots : [...prev.timetable, ...slots];
        return {
          ...prev,
          subjects: mergedSubjects,
          timetable: mergedSlots,
        };
      });
    },
    []
  );

  const handleSetAttachmentMeta = useCallback((meta: TimetableAttachmentMeta | null) => {
    setData((prev) => ({ ...prev, attachmentMeta: meta }));
  }, []);

  const handleUpdateRecordReason = useCallback((recordId: string, reason: string) => {
    setData((prev) => {
      const existing = prev.records[recordId];
      if (!existing) return prev;
      return {
        ...prev,
        records: {
          ...prev.records,
          [recordId]: {
            ...existing,
            reason,
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
  }, []);

  const handleAddHoliday = useCallback((holiday: Holiday) => {
    setData((prev) => ({ ...prev, holidays: [...prev.holidays, holiday] }));
  }, []);

  const handleDeleteHoliday = useCallback((id: string) => {
    setData((prev) => ({ ...prev, holidays: prev.holidays.filter((h) => h.id !== id) }));
  }, []);

  const handleUpdateProfile = useCallback((patch: Partial<UserProfile>) => {
    setData((prev) => ({
      ...prev,
      profile: { ...prev.profile, ...patch },
    }));
  }, []);

  const handleJumpToDate = (iso: string) => {
    setSelectedDate(iso);
    setActiveView('today');
  };

  return (
    <Layout
      activeView={activeView}
      onSelectView={setActiveView}
      overallPercent={overall.percentage}
      overallHasData={overall.totalHeld > 0}
      targetPercent={overall.target}
      unmarkedCount={unmarkedPast.length}
      atRiskCount={atRiskCount}
      studentName={data.profile.studentName}
      isDark={isDark}
      onToggleTheme={handleToggleTheme}
      canInstallPWA={Boolean(installPrompt)}
      onInstallPWA={handleInstallPWA}
    >
      {activeView === 'today' && (
        <TodayView
          data={data}
          selectedDate={selectedDate}
          onChangeDate={setSelectedDate}
          onMarkSession={handleMarkSession}
          onClearMark={handleClearMark}
          onMarkAllPresent={handleMarkAllPresent}
          onAddExtraClass={handleAddExtraClass}
          onDeleteExtraClass={handleDeleteExtraClass}
          onNavigate={setActiveView}
          onLoadSampleData={() => setData(buildSampleData())}
        />
      )}

      {activeView === 'timetable' && (
        <TimetableView
          data={data}
          onAddSubject={handleAddSubject}
          onAddSlots={handleAddSlots}
          onUpdateSlot={handleUpdateSlot}
          onDeleteSlot={handleDeleteSlot}
          onImportTimetable={handleImportTimetable}
          onSetAttachmentMeta={handleSetAttachmentMeta}
        />
      )}

      {activeView === 'subjects' && (
        <SubjectsView
          data={data}
          onAddSubject={handleAddSubject}
          onUpdateSubject={handleUpdateSubject}
          onDeleteSubject={handleDeleteSubject}
          onUpdateRecordReason={handleUpdateRecordReason}
        />
      )}

      {activeView === 'calendar' && (
        <CalendarView
          data={data}
          onJumpToDate={handleJumpToDate}
          onAddHoliday={handleAddHoliday}
          onDeleteHoliday={handleDeleteHoliday}
        />
      )}

      {activeView === 'reports' && <ReportsView data={data} />}

      {activeView === 'settings' && (
        <SettingsView
          data={data}
          onUpdateProfile={handleUpdateProfile}
          onImportBackup={(restored) => setData(restored)}
          onLoadSampleData={() => setData(buildSampleData())}
          onClearAllData={() => {
            deleteTimetableAttachment();
            setData(createEmptyData());
          }}
        />
      )}
    </Layout>
  );
}

export default App;
