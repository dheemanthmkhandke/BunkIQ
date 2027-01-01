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
import { Layout } from './components/Layout';
import { TodayView } from './components/TodayView';
import { TimetableView } from './components/TimetableView';
import { SubjectsView } from './components/SubjectsView';
import { CalendarView } from './components/CalendarView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { Login } from './components/auth/Login';
import { Register } from './components/auth/Register';
import { ForgotPassword } from './components/auth/ForgotPassword';
import { ResetPassword } from './components/auth/ResetPassword';
import { AuthShell } from './components/auth/AuthShell';
import { useAuth } from './hooks/useAuth';
import { useCloudData } from './hooks/useCloudData';
import { useReminders } from './hooks/useReminders';
import { AlertCircle, Loader2, RefreshCw, X } from 'lucide-react';

type AuthScreen = 'login' | 'register' | 'forgot';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const auth = useAuth();
  const isCloudMode = Boolean(auth.isConfigured && auth.user);
  const cloud = useCloudData(auth.user?.id ?? null, isCloudMode);
  const [authScreen, setAuthScreen] = useState<AuthScreen>('login');
  const [localData, setLocalData] = useState<AppData>(() => loadAppData());
  const [activeView, setActiveView] = useState<AppView>(() => {
    if (typeof window === 'undefined') return 'today';
    const param = new URLSearchParams(window.location.search).get('view');
    const valid: AppView[] = ['today', 'timetable', 'subjects', 'calendar', 'reports', 'settings'];
    return param && valid.includes(param as AppView) ? (param as AppView) : 'today';
  });
  const [selectedDate, setSelectedDate] = useState<string>(() => todayISO());
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Active dataset: strictly separated between local-only and cloud-connected mode.
  const data = isCloudMode ? cloud.cloudData : localData;
  const setData = setLocalData;

  // Persist local-only changes to localStorage ONLY when Supabase Auth is NOT configured.
  // Preserves bunkiq_data_v1 untouched during cloud mode and across sign-out transitions.
  useEffect(() => {
    if (!auth.isConfigured) {
      saveAppData(localData);
    }
  }, [auth.isConfigured, localData]);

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

  // Live metrics for sidebar badges & reminders
  const overall = useMemo(() => computeOverallStats(data), [data]);
  const unmarkedPast = useMemo(() => getUnmarkedPastSessions(data), [data]);
  const unmarkedTodayCount = useMemo(
    () => unmarkedPast.filter((s) => s.date === todayISO()).length,
    [unmarkedPast]
  );

  useReminders({
    enabled: Boolean(data.profile.reminderEnabled) && (!auth.isConfigured || Boolean(auth.user)),
    reminderTime: data.profile.reminderTime || '18:00',
    unmarkedTodayCount,
    scopeKey: isCloudMode && auth.user ? auth.user.id : 'local',
  });
  const atRiskCount = useMemo(
    () =>
      data.subjects.filter((s) => {
        const st = computeSubjectStats(s, data);
        return st.totalHeld > 0 && st.percentage + 1e-9 < st.target;
      }).length,
    [data]
  );

  // Handlers (route to Supabase cloud when signed in, or localStorage in local-only mode)
  const handleToggleTheme = () => {
    const nextTheme = isDark ? 'light' : 'dark';
    if (isCloudMode) {
      void cloud.updateProfile({ theme: nextTheme });
      return;
    }
    setData((prev) => ({
      ...prev,
      profile: { ...prev.profile, theme: nextTheme },
    }));
  };

  const handleMarkSession = useCallback(
    (session: ScheduledSession, status: AttendanceStatus, reason?: string) => {
      if (isCloudMode) {
        void cloud.markSession(session, status, reason);
        return;
      }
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
    [isCloudMode, cloud]
  );

  const handleClearMark = useCallback(
    (sessionKey: string) => {
      if (isCloudMode) {
        void cloud.clearMark(sessionKey);
        return;
      }
      setData((prev) => {
        const next = { ...prev.records };
        delete next[sessionKey];
        return { ...prev, records: next };
      });
    },
    [isCloudMode, cloud]
  );

  const handleMarkAllPresent = useCallback(
    (sessions: ScheduledSession[]) => {
      if (isCloudMode) {
        void cloud.markAllPresent(sessions);
        return;
      }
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
    },
    [isCloudMode, cloud]
  );

  const handleAddExtraClass = useCallback(
    (extra: ExtraClass) => {
      if (isCloudMode) {
        void cloud.addExtraClass(extra);
        return;
      }
      setData((prev) => ({ ...prev, extraClasses: [...prev.extraClasses, extra] }));
    },
    [isCloudMode, cloud]
  );

  const handleDeleteExtraClass = useCallback(
    (extraId: string) => {
      if (isCloudMode) {
        void cloud.deleteExtraClass(extraId);
        return;
      }
      setData((prev) => ({
        ...prev,
        extraClasses: prev.extraClasses.filter((e) => e.id !== extraId),
      }));
    },
    [isCloudMode, cloud]
  );

  const handleAddSubject = useCallback(
    (subject: Subject) => {
      if (isCloudMode) {
        void cloud.addSubject(subject);
        return;
      }
      setData((prev) => ({ ...prev, subjects: [...prev.subjects, subject] }));
    },
    [isCloudMode, cloud]
  );

  const handleUpdateSubject = useCallback(
    (subject: Subject) => {
      if (isCloudMode) {
        void cloud.updateSubjectItem(subject);
        return;
      }
      setData((prev) => ({
        ...prev,
        subjects: prev.subjects.map((s) => (s.id === subject.id ? subject : s)),
      }));
    },
    [isCloudMode, cloud]
  );

  const handleDeleteSubject = useCallback(
    (subjectId: string) => {
      if (isCloudMode) {
        void cloud.deleteSubject(subjectId);
        return;
      }
      setData((prev) => ({
        ...prev,
        subjects: prev.subjects.filter((s) => s.id !== subjectId),
        timetable: prev.timetable.filter((t) => t.subjectId !== subjectId),
        extraClasses: prev.extraClasses.filter((e) => e.subjectId !== subjectId),
      }));
    },
    [isCloudMode, cloud]
  );

  const handleAddSlots = useCallback(
    (slots: TimetableSlot[]) => {
      if (isCloudMode) {
        void cloud.addSlots(slots);
        return;
      }
      setData((prev) => ({ ...prev, timetable: [...prev.timetable, ...slots] }));
    },
    [isCloudMode, cloud]
  );

  const handleUpdateSlot = useCallback(
    (slot: TimetableSlot) => {
      if (isCloudMode) {
        void cloud.updateSlot(slot);
        return;
      }
      setData((prev) => ({
        ...prev,
        timetable: prev.timetable.map((t) => (t.id === slot.id ? slot : t)),
      }));
    },
    [isCloudMode, cloud]
  );

  const handleDeleteSlot = useCallback(
    (slotId: string) => {
      if (isCloudMode) {
        void cloud.deleteSlot(slotId);
        return;
      }
      setData((prev) => ({
        ...prev,
        timetable: prev.timetable.filter((t) => t.id !== slotId),
      }));
    },
    [isCloudMode, cloud]
  );

  const handleImportTimetable = useCallback(
    (subjects: Subject[], slots: TimetableSlot[], mode: 'merge' | 'replace') => {
      if (isCloudMode) {
        void cloud.importTimetable(subjects, slots, mode);
        return;
      }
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
    [isCloudMode, cloud]
  );

  const handleSetAttachmentMeta = useCallback((meta: TimetableAttachmentMeta | null) => {
    setData((prev) => ({ ...prev, attachmentMeta: meta }));
  }, []);

  const handleUpdateRecordReason = useCallback(
    (recordId: string, reason: string) => {
      if (isCloudMode) {
        void cloud.updateRecordReason(recordId, reason);
        return;
      }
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
    },
    [isCloudMode, cloud]
  );

  const handleAddHoliday = useCallback(
    (holiday: Holiday) => {
      if (isCloudMode) {
        void cloud.addHoliday(holiday);
        return;
      }
      setData((prev) => ({ ...prev, holidays: [...prev.holidays, holiday] }));
    },
    [isCloudMode, cloud]
  );

  const handleDeleteHoliday = useCallback(
    (id: string) => {
      if (isCloudMode) {
        void cloud.deleteHoliday(id);
        return;
      }
      setData((prev) => ({ ...prev, holidays: prev.holidays.filter((h) => h.id !== id) }));
    },
    [isCloudMode, cloud]
  );

  const handleUpdateProfile = useCallback(
    (patch: Partial<UserProfile>) => {
      if (isCloudMode) {
        void cloud.updateProfile(patch);
        return;
      }
      setData((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...patch },
      }));
    },
    [isCloudMode, cloud]
  );

  const handleJumpToDate = (iso: string) => {
    setSelectedDate(iso);
    setActiveView('today');
  };

  // Phase 3A Auth Gate (active only when Supabase env vars are configured)
  if (auth.isConfigured) {
    if (auth.loading) {
      return (
        <AuthShell
          overline="Authenticating"
          title="Restoring your session"
          subtitle="Connecting securely to BunkIQ..."
        >
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-7 h-7 text-teal-400 animate-spin" />
          </div>
        </AuthShell>
      );
    }

    if (auth.isRecovery) {
      return (
        <ResetPassword
          onUpdatePassword={auth.completePasswordReset}
          onDone={auth.cancelPasswordReset}
        />
      );
    }

    if (!auth.user) {
      if (authScreen === 'register') {
        return (
          <Register
            onSignUp={auth.signUp}
            onSwitchToLogin={() => {
              auth.clearError();
              setAuthScreen('login');
            }}
          />
        );
      }

      if (authScreen === 'forgot') {
        return (
          <ForgotPassword
            onSendRecovery={auth.requestPasswordReset}
            onSwitchToLogin={() => {
              auth.clearError();
              setAuthScreen('login');
            }}
          />
        );
      }

      return (
        <Login
          onSignIn={auth.signIn}
          externalError={auth.error}
          onSwitchToRegister={() => {
            auth.clearError();
            setAuthScreen('register');
          }}
          onSwitchToForgot={() => {
            auth.clearError();
            setAuthScreen('forgot');
          }}
        />
      );
    }
  }

  if (isCloudMode && cloud.status === 'loading' && !cloud.hasLoaded) {
    return (
      <AuthShell
        overline="Cloud Sync"
        title="Loading your attendance"
        subtitle="Fetching your subjects, timetable, and records from Supabase..."
      >
        <div className="flex items-center justify-center py-8">
          <Loader2 className="w-7 h-7 text-teal-400 animate-spin" />
        </div>
      </AuthShell>
    );
  }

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
      syncIndicator={
        isCloudMode
          ? {
              status: cloud.status,
              pendingCount: cloud.pendingCount,
              failedCount: cloud.failedCount,
              conflictCount: cloud.conflictCount,
              conflicts: cloud.conflicts,
              lastSyncedAt: cloud.lastSyncedAt,
              lastError: cloud.error,
              onSyncNow: () => void cloud.refresh(),
              onRetryFailed: () => void cloud.retryFailed(),
              onResolveConflict: (c, choice) => void cloud.resolveConflict(c, choice),
            }
          : undefined
      }
    >
      {isCloudMode && cloud.error && cloud.status === 'failed' && (
        <div
          role="alert"
          className="mb-4 surface-card px-4 py-3 flex items-center justify-between gap-3 border-rose-300/70 dark:border-rose-500/30 bg-rose-50/80 dark:bg-rose-500/10"
        >
          <div className="flex items-center gap-2.5 min-w-0 text-xs font-semibold text-rose-800 dark:text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">{cloud.error}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => void cloud.refresh()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> Retry
            </button>
            <button
              onClick={cloud.clearError}
              aria-label="Dismiss error"
              className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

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
        />
      )}

      {activeView === 'timetable' && (
        <TimetableView
          data={data}
          userId={auth.user?.id ?? null}
          isCloudMode={isCloudMode}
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
          onImportBackup={(restored) => {
            if (isCloudMode) {
              // Keep local-to-cloud migration explicit for Phase 3C; import into preserved local store only.
              setLocalData(restored);
              saveAppData(restored);
              return;
            }
            setData(restored);
          }}
          onClearAllData={async (options) => {
            if (isCloudMode) {
              const res = await cloud.resetAllData();
              if (!res.ok) return res;
              if (options.clearLocalBackup) {
                try {
                  localStorage.removeItem('bunkiq_data_v1');
                } catch {
                  // ignore storage errors
                }
                await deleteTimetableAttachment();
                setLocalData(createEmptyData());
              }
              return res;
            }

            try {
              localStorage.removeItem('bunkiq_data_v1');
              localStorage.removeItem('bunkiq_last_reminder_date__local');
            } catch {
              // ignore storage errors
            }
            await deleteTimetableAttachment();
            setData(createEmptyData());
            return { ok: true, error: null };
          }}
          isCloudMode={isCloudMode}
          authUserId={auth.user?.id ?? null}
          authEmail={auth.user?.email ?? null}
          authEmailVerified={Boolean(auth.user?.email_confirmed_at)}
          onSignOut={auth.isConfigured && auth.user ? auth.signOut : undefined}
          onMigrationComplete={isCloudMode ? cloud.refresh : undefined}
        />
      )}
    </Layout>
  );
}

export default App;
