import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Flame,
  Keyboard,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppData,
  AppView,
  AttendanceStatus,
  ClassType,
  ExtraClass,
  ScheduledSession,
} from '../types';
import {
  DAY_NAMES,
  addDaysISO,
  computeOverallStats,
  formatDuration,
  formatReadableDate,
  formatTime12,
  genId,
  getAttendanceStreak,
  getHolidayForDate,
  getSessionLiveState,
  getSessionsForDate,
  getUnmarkedPastSessions,
  todayISO,
} from '../utils/attendance';
import { ProgressRing } from './ProgressRing';
import { Modal } from './ui/Modal';

interface TodayViewProps {
  data: AppData;
  selectedDate: string;
  onChangeDate: (iso: string) => void;
  onMarkSession: (session: ScheduledSession, status: AttendanceStatus, reason?: string) => void;
  onClearMark: (sessionKey: string) => void;
  onMarkAllPresent: (sessions: ScheduledSession[]) => void;
  onAddExtraClass: (extra: ExtraClass) => void;
  onDeleteExtraClass: (extraId: string) => void;
  onNavigate: (view: AppView) => void;
  onLoadSampleData: () => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  data,
  selectedDate,
  onChangeDate,
  onMarkSession,
  onClearMark,
  onMarkAllPresent,
  onAddExtraClass,
  onDeleteExtraClass,
  onNavigate,
  onLoadSampleData,
}) => {
  const today = todayISO();
  const isToday = selectedDate === today;
  const holiday = getHolidayForDate(selectedDate, data.holidays);
  const sessions = useMemo(() => getSessionsForDate(data, selectedDate), [data, selectedDate]);
  const overall = useMemo(() => computeOverallStats(data), [data]);
  const streak = useMemo(() => getAttendanceStreak(data), [data]);
  const unmarkedPast = useMemo(() => getUnmarkedPastSessions(data), [data]);

  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [quickTypeKey, setQuickTypeKey] = useState<string | null>(null);
  const [quickInput, setQuickInput] = useState('');
  const [showUnmarked, setShowUnmarked] = useState(false);
  const [showExtraModal, setShowExtraModal] = useState(false);
  const [extraForm, setExtraForm] = useState({
    subjectId: data.subjects[0]?.id || '',
    startTime: '16:00',
    endTime: '17:00',
    room: '',
    type: 'lecture' as ClassType,
    note: '',
  });

  const dayMarked = sessions.filter((s) => s.record).length;
  const hasTimetable = data.subjects.length > 0 || data.timetable.length > 0;

  const greetingHour = new Date().getHours();
  const greeting =
    greetingHour < 12 ? 'Good morning' : greetingHour < 17 ? 'Good afternoon' : 'Good evening';

  const handleStatus = (session: ScheduledSession, status: AttendanceStatus) => {
    const existingReason =
      reasonDrafts[session.key] !== undefined
        ? reasonDrafts[session.key]
        : session.record?.reason || '';
    onMarkSession(session, status, status === 'present' ? undefined : existingReason);
    setOpenMenuKey(null);
  };

  const handleQuickTypeSubmit = (session: ScheduledSession, e: React.FormEvent) => {
    e.preventDefault();
    const raw = quickInput.trim();
    if (!raw) return;
    const lower = raw.toLowerCase();
    let status: AttendanceStatus | null = null;
    let reason = '';

    if (lower.startsWith('p') || lower.includes('present')) {
      status = 'present';
    } else if (lower.startsWith('a') || lower.includes('absent')) {
      status = 'absent';
      reason = raw.replace(/^(absent|a)\b[\s:,-]*/i, '').trim();
    } else if (lower.startsWith('e') || lower.startsWith('od')) {
      status = 'excused';
      reason = raw.replace(/^(excused|od|e)\b[\s:,-]*/i, '').trim();
    } else if (lower.startsWith('c') || lower.includes('cancel')) {
      status = 'cancelled';
      reason = raw.replace(/^(cancelled|canceled|cancel|c)\b[\s:,-]*/i, '').trim();
    }

    if (status) {
      onMarkSession(session, status, reason);
      setReasonDrafts((prev) => ({ ...prev, [session.key]: reason }));
      setQuickInput('');
      setQuickTypeKey(null);
    }
  };

  const handleExtraSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = extraForm.subjectId || data.subjects[0]?.id;
    if (!sid || !extraForm.startTime || !extraForm.endTime) return;
    onAddExtraClass({
      id: genId('extra'),
      date: selectedDate,
      subjectId: sid,
      startTime: extraForm.startTime,
      endTime: extraForm.endTime,
      room: extraForm.room.trim() || undefined,
      type: extraForm.type,
      note: extraForm.note.trim() || undefined,
    });
    setShowExtraModal(false);
    setExtraForm((prev) => ({ ...prev, room: '', note: '' }));
  };

  // Compact horizontal date strip (-2 .. +2 around selected date)
  const dayStrip = useMemo(() => {
    return [-2, -1, 0, 1, 2].map((offset) => {
      const iso = addDaysISO(selectedDate, offset);
      const d = new Date(iso + 'T12:00:00');
      return {
        iso,
        short: d.toLocaleDateString('en-US', { weekday: 'short' }),
        num: d.getDate(),
        isToday: iso === today,
      };
    });
  }, [selectedDate, today]);

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Clean Header (Type Scale + 8pt rhythm) */}
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="type-overline text-teal-600 dark:text-teal-400">
            {isToday ? 'Today' : DAY_NAMES[new Date(selectedDate + 'T12:00:00').getDay()]}
          </p>
          <h1 className="type-h1 text-slate-900 dark:text-white">
            {data.profile.studentName
              ? `${greeting}, ${data.profile.studentName.split(' ')[0]}`
              : 'Your Attendance'}
          </h1>
          <p className="type-body text-slate-500 dark:text-slate-400">
            {formatReadableDate(selectedDate, true)}
          </p>
        </div>

        {/* Tier-3 Glass Date Picker */}
        <div className="flex items-center gap-1 h-10 glass-well rounded-full p-1">
          <button
            onClick={() => onChangeDate(addDaysISO(selectedDate, -1))}
            aria-label="Previous day"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-white/70 dark:hover:text-white dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => e.target.value && onChangeDate(e.target.value)}
            className="hidden sm:block bg-transparent type-label text-slate-700 dark:text-slate-200 px-2 focus:outline-none tabular-nums cursor-pointer"
          />
          {!isToday && (
            <button
              onClick={() => onChangeDate(today)}
              className="h-8 px-3 rounded-full bg-teal-600 text-white type-label cursor-pointer"
            >
              Today
            </button>
          )}
          <button
            onClick={() => onChangeDate(addDaysISO(selectedDate, 1))}
            aria-label="Next day"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-white/70 dark:hover:text-white dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tier-4 Glass Onboarding Hero */}
      {!hasTimetable && (
        <div className="glass-hero text-white p-8 sm:p-10">
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-teal-400/30 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 left-12 w-56 h-56 rounded-full bg-emerald-400/20 blur-3xl pointer-events-none" />
          <div className="relative max-w-lg space-y-4">
            <div className="inline-flex items-center gap-2 px-3 h-8 rounded-full bg-white/10 border border-white/15 backdrop-blur-md text-teal-200 type-label">
              <Sparkles className="w-3.5 h-3.5" /> Personal • Private • Offline-first
            </div>
            <h2 className="type-h1 text-white">
              Upload your timetable once. Track every class effortlessly.
            </h2>
            <p className="type-body text-slate-300">
              Automatically adds your daily classes with start & end times. Mark Present or Absent
              with reasons, and export clean PDF reports per subject anytime.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                onClick={() => onNavigate('timetable')}
                className="inline-flex items-center gap-2 h-12 px-6 rounded-2xl bg-gradient-to-r from-teal-400 to-emerald-400 hover:opacity-95 text-slate-950 type-body font-bold shadow-[0_12px_28px_-10px_rgba(45,212,191,0.55)] transition-all cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Set Up Timetable
              </button>
              <button
                onClick={onLoadSampleData}
                className="inline-flex items-center gap-2 h-12 px-6 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white type-body font-semibold backdrop-blur-md transition-colors cursor-pointer"
              >
                Try Demo Data
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tier-4 Smoked Glass Hero Overview */}
      {hasTimetable && (
        <div className="glass-hero text-white p-6 sm:p-8">
          <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-teal-400/25 blur-3xl pointer-events-none" />
          <div className="absolute -left-16 -bottom-24 w-56 h-56 rounded-full bg-sky-400/18 blur-3xl pointer-events-none" />
          <div className="relative flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-4 sm:gap-6">
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="type-overline text-teal-200/90">
                  Overall Attendance
                </span>
                {streak > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 h-6 rounded-full bg-white/10 border border-white/10 text-amber-200 type-micro font-bold">
                    <Flame className="w-3 h-3" /> {streak}d streak
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-mono type-display text-white">
                  {overall.totalHeld > 0 ? `${overall.percentage.toFixed(1)}%` : '—'}
                </span>
                <span className="type-label text-slate-300 tabular-nums">
                  {overall.effectivePresent}/{overall.totalHeld} classes
                </span>
              </div>

              <p className="type-body text-slate-300">
                {overall.totalHeld === 0
                  ? 'Mark your first class below to begin tracking.'
                  : overall.percentage >= overall.target
                  ? `On track — safe to skip ${overall.canBunk} ${overall.canBunk === 1 ? 'class' : 'classes'} (goal ${overall.target}%).`
                  : `Attend next ${overall.mustAttend === Infinity ? 'all' : overall.mustAttend} classes to reach ${overall.target}%.`}
              </p>
            </div>

            <div className="shrink-0 self-start sm:self-center">
              <ProgressRing
                value={overall.percentage}
                target={overall.target}
                size={84}
                strokeWidth={7}
                color={
                  overall.totalHeld === 0
                    ? '#475569'
                    : overall.percentage >= overall.target + 5
                    ? '#2DD4BF'
                    : overall.percentage >= overall.target
                    ? '#FBBF24'
                    : '#FB7185'
                }
                empty={overall.totalHeld === 0}
                label={overall.totalHeld === 0 ? '—' : `${Math.round(overall.percentage)}%`}
                textClassName="text-white"
                trackClassName="text-white/15"
              />
            </div>
          </div>

          {/* Sleek 5-Day Glass Strip */}
          <div className="relative mt-6 pt-5 border-t border-white/12 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-[220px]">
              {dayStrip.map((d) => {
                const active = d.iso === selectedDate;
                return (
                  <button
                    key={d.iso}
                    onClick={() => onChangeDate(d.iso)}
                    className={`flex-1 max-w-[72px] h-14 rounded-2xl flex flex-col items-center justify-center transition-all cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-[0_8px_20px_-6px_rgba(0,0,0,0.45)]'
                        : 'bg-white/[0.07] border border-white/[0.08] text-slate-300 hover:bg-white/[0.14]'
                    }`}
                  >
                    <div className={`type-micro uppercase ${active ? 'text-slate-500' : 'text-slate-400'}`}>
                      {d.short}
                    </div>
                    <div className="font-mono type-body font-bold leading-tight">{d.num}</div>
                  </button>
                );
              })}
            </div>

            {unmarkedPast.length > 0 && (
              <button
                onClick={() => setShowUnmarked((v) => !v)}
                className="shrink-0 h-9 px-3.5 rounded-2xl bg-amber-400/20 border border-amber-300/25 text-amber-200 hover:bg-amber-400/30 type-label transition-colors cursor-pointer"
              >
                {unmarkedPast.length} missed
              </button>
            )}
          </div>
        </div>
      )}

      {/* Unmarked Past Classes Popover Panel */}
      {showUnmarked && unmarkedPast.length > 0 && (
        <div className="surface-card p-5 space-y-3 border-amber-200/80 dark:border-amber-500/25 animate-fade-up">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Unmarked past classes ({unmarkedPast.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Quickly catch up on earlier days
              </p>
            </div>
            <button
              onClick={() => setShowUnmarked(false)}
              className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-4 h-4 text-slate-400" />
            </button>
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06]">
            {unmarkedPast.slice(0, 15).map((s) => (
              <div key={s.key} className="flex items-center justify-between gap-3 py-2.5">
                <button
                  onClick={() => {
                    onChangeDate(s.date);
                    setShowUnmarked(false);
                  }}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {s.subject?.name}
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {formatReadableDate(s.date)} · {formatTime12(s.startTime)}
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => onMarkSession(s, 'present')}
                    className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/20 dark:text-emerald-300 cursor-pointer"
                  >
                    Present
                  </button>
                  <button
                    onClick={() => {
                      onChangeDate(s.date);
                      onMarkSession(s, 'absent', '');
                      setShowUnmarked(false);
                    }}
                    className="px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-500/20 dark:text-rose-300 cursor-pointer"
                  >
                    Absent
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Holiday Notice */}
      {holiday && (
        <div className="surface-card px-5 py-4 flex items-center gap-3 bg-sky-50/70 dark:bg-sky-500/10 border-sky-200/70 dark:border-sky-500/25">
          <div className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0" />
          <div className="text-sm font-semibold text-sky-900 dark:text-sky-200">
            {holiday.name}{' '}
            <span className="font-normal text-sky-700/80 dark:text-sky-300/80">
              — {holiday.kind} (won’t count as unmarked)
            </span>
          </div>
        </div>
      )}

      {/* Schedule Section Header */}
      {hasTimetable && (
        <div className="flex items-center justify-between gap-4 pt-2">
          <div className="flex items-baseline gap-2">
            <h2 className="type-h2 text-slate-900 dark:text-white">
              Schedule
            </h2>
            {sessions.length > 0 && (
              <span className="type-label text-slate-400 tabular-nums">
                {dayMarked}/{sessions.length} done
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {sessions.length > 0 && dayMarked < sessions.length && (
              <button
                onClick={() => onMarkAllPresent(sessions)}
                className="inline-flex items-center gap-2 h-8 px-4 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white type-label shadow-sm transition-colors cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                All Present
              </button>
            )}
            <button
              onClick={() => {
                setExtraForm((prev) => ({
                  ...prev,
                  subjectId: prev.subjectId || data.subjects[0]?.id || '',
                }));
                setShowExtraModal(true);
              }}
              className="inline-flex items-center gap-1 h-8 px-4 rounded-full glass-well text-slate-700 dark:text-slate-200 hover:border-teal-400 type-label transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Extra
            </button>
          </div>
        </div>
      )}

      {/* Clean Class List */}
      {hasTimetable && sessions.length === 0 ? (
        <div className="surface-card p-10 text-center">
          <p className="text-base font-bold text-slate-800 dark:text-white">
            No classes scheduled on {DAY_NAMES[new Date(selectedDate + 'T12:00:00').getDay()]}
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Take a breather, or add a one-time extra class.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sessions.map((session) => {
            const status = session.record?.status;
            const liveState = getSessionLiveState(selectedDate, session.startTime, session.endTime);
            const showReason = status === 'absent' || status === 'excused' || status === 'cancelled';
            const reasonValue =
              reasonDrafts[session.key] !== undefined
                ? reasonDrafts[session.key]
                : session.record?.reason || '';
            const accent = session.subject?.color || '#0D9488';

            return (
              <div
                key={session.key}
                className={`surface-card p-4 sm:p-5 transition-all ${
                  liveState === 'live' && !status
                    ? 'ring-2 ring-teal-500/40 border-teal-400/60'
                    : status === 'absent'
                    ? 'border-rose-200/90 dark:border-rose-500/30'
                    : status === 'present'
                    ? 'border-emerald-200/80 dark:border-emerald-500/25'
                    : ''
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  {/* Clean Time Column */}
                  <div className="flex sm:flex-col sm:w-20 items-center sm:items-start justify-between gap-1 shrink-0">
                    <div className="flex items-center sm:flex-col sm:items-start gap-1.5 sm:gap-0">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatTime12(session.startTime)}
                      </span>
                      <span className="sm:hidden text-slate-300">–</span>
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        {formatTime12(session.endTime)}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                      {formatDuration(session.durationMinutes)}
                    </span>
                  </div>

                  {/* Subject Color Line + Title */}
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div
                      className="w-1 h-10 rounded-full shrink-0"
                      style={{ backgroundColor: accent }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white truncate">
                          {session.subject?.name || 'Untitled Subject'}
                        </h3>
                        {liveState === 'live' && (
                          <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse shrink-0" title="In progress" />
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {[
                          session.type.charAt(0).toUpperCase() + session.type.slice(1),
                          session.room,
                          session.isExtra ? 'Extra class' : null,
                          status === 'excused' ? 'OD / Medical' : null,
                          status === 'cancelled' ? 'Cancelled' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                  </div>

                  {/* Minimal Tactile Controls (Tier-3 Glass Well) */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 justify-between sm:justify-end">
                    <div className="inline-flex items-center p-1 rounded-full glass-well">
                      <button
                        onClick={() => handleStatus(session, 'present')}
                        className={`inline-flex items-center gap-1 h-8 px-3 sm:px-4 rounded-full type-label transition-all cursor-pointer ${
                          status === 'present'
                            ? 'bg-emerald-600 text-white shadow-[0_4px_12px_-4px_rgba(5,150,105,0.5)]'
                            : 'text-slate-600 dark:text-slate-300 hover:text-emerald-700'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        Present
                      </button>
                      <button
                        onClick={() => handleStatus(session, 'absent')}
                        className={`inline-flex items-center gap-1 h-8 px-3 sm:px-4 rounded-full type-label transition-all cursor-pointer ${
                          status === 'absent'
                            ? 'bg-rose-600 text-white shadow-[0_4px_12px_-4px_rgba(225,29,72,0.5)]'
                            : 'text-slate-600 dark:text-slate-300 hover:text-rose-700'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                        Absent
                      </button>
                    </div>

                    {/* Quiet More Actions Menu */}
                    <div className="relative">
                      <button
                        onClick={() =>
                          setOpenMenuKey((k) => (k === session.key ? null : session.key))
                        }
                        aria-label="More options"
                        className="p-2 rounded-full text-slate-400 hover:text-slate-800 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-white/[0.08] cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>

                      {openMenuKey === session.key && (
                        <>
                          <div
                            className="fixed inset-0 z-10"
                            onClick={() => setOpenMenuKey(null)}
                          />
                          <div className="absolute right-0 mt-2 w-48 z-20 rounded-2xl glass-modal p-2 type-label animate-fade-up">
                            <button
                              onClick={() => handleStatus(session, 'excused')}
                              className="w-full text-left px-3 py-2 rounded-xl hover:bg-sky-50 dark:hover:bg-sky-500/15 text-sky-700 dark:text-sky-300 cursor-pointer"
                            >
                              Mark OD / Medical
                            </button>
                            <button
                              onClick={() => handleStatus(session, 'cancelled')}
                              className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" /> Class Cancelled
                            </button>
                            <button
                              onClick={() => {
                                setQuickTypeKey(session.key);
                                setQuickInput('');
                                setOpenMenuKey(null);
                              }}
                              className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer"
                            >
                              <Keyboard className="w-3.5 h-3.5" /> Type Status
                            </button>
                            {status && (
                              <button
                                onClick={() => {
                                  setReasonDrafts((prev) => {
                                    const next = { ...prev };
                                    delete next[session.key];
                                    return next;
                                  });
                                  onClearMark(session.key);
                                  setOpenMenuKey(null);
                                }}
                                className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-500 flex items-center gap-2 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" /> Clear Mark
                              </button>
                            )}
                            {session.isExtra && (
                              <button
                                onClick={() => {
                                  onDeleteExtraClass(session.slotId);
                                  setOpenMenuKey(null);
                                }}
                                className="w-full text-left px-3 py-2 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-500/15 text-rose-600 flex items-center gap-2 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Remove Extra
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Optional Quick-Type Input (only when requested via ••• menu) */}
                {quickTypeKey === session.key && (
                  <form
                    onSubmit={(e) => handleQuickTypeSubmit(session, e)}
                    className="mt-3 pt-3 border-t border-slate-100 dark:border-white/[0.06] flex items-center gap-2 animate-fade-up"
                  >
                    <input
                      autoFocus
                      type="text"
                      value={quickInput}
                      onChange={(e) => setQuickInput(e.target.value)}
                      placeholder='Type "present" or "absent fever"...'
                      className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.08] text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickTypeKey(null)}
                      className="p-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </form>
                )}

                {/* Smooth Reason Drawer (only appears when Absent / OD / Cancelled) */}
                {showReason && status && (
                  <div
                    className={`mt-4 pt-3.5 border-t space-y-2.5 animate-fade-up ${
                      status === 'absent'
                        ? 'border-rose-100 dark:border-rose-500/20'
                        : 'border-slate-100 dark:border-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span
                        className={`inline-flex items-center gap-1.5 ${
                          status === 'absent'
                            ? 'text-rose-700 dark:text-rose-300'
                            : status === 'excused'
                            ? 'text-sky-700 dark:text-sky-300'
                            : 'text-slate-500'
                        }`}
                      >
                        <AlertCircle className="w-3.5 h-3.5" />
                        {status === 'absent'
                          ? 'Why did you miss this class?'
                          : status === 'excused'
                          ? 'OD / Medical note'
                          : 'Cancellation note'}
                      </span>
                      {reasonValue.trim() && (
                        <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                          Saved to PDF
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={reasonValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        setReasonDrafts((prev) => ({ ...prev, [session.key]: val }));
                        onMarkSession(session, status, val);
                      }}
                      placeholder="Add a brief reason..."
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200/80 dark:border-white/[0.08] text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/25"
                    />
                    {status === 'absent' && (
                      <div className="flex flex-wrap gap-1.5">
                        {data.profile.quickReasons.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => {
                              setReasonDrafts((prev) => ({ ...prev, [session.key]: chip }));
                              onMarkSession(session, status, chip);
                            }}
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                              reasonValue === chip
                                ? 'bg-rose-600 text-white'
                                : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-700'
                            }`}
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Extra Class Modal (Portal, Viewport-Safe, Pinned Footer) */}
      <Modal
        open={showExtraModal}
        onClose={() => setShowExtraModal(false)}
        title="Add Extra Class"
        subtitle={formatReadableDate(selectedDate, true)}
        asForm
        onSubmit={handleExtraSubmit}
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowExtraModal(false)}
              className="h-10 px-4 rounded-full text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              Cancel
            </button>
            {data.subjects.length > 0 && (
              <button
                type="submit"
                className="h-10 px-5 rounded-full bg-slate-900 dark:bg-teal-600 hover:opacity-90 text-white text-sm font-bold cursor-pointer"
              >
                Add Class
              </button>
            )}
          </>
        }
      >
        {data.subjects.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-6">
            Add a subject in Timetable first.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="type-label text-slate-600 dark:text-slate-300 block">Subject</label>
              <select
                value={extraForm.subjectId || data.subjects[0]?.id}
                onChange={(e) => setExtraForm({ ...extraForm, subjectId: e.target.value })}
                className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.1] text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              >
                {data.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="type-label text-slate-600 dark:text-slate-300 block">Start</label>
                <input
                  type="time"
                  required
                  value={extraForm.startTime}
                  onChange={(e) => setExtraForm({ ...extraForm, startTime: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.1] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                />
              </div>
              <div className="space-y-1.5">
                <label className="type-label text-slate-600 dark:text-slate-300 block">End</label>
                <input
                  type="time"
                  required
                  value={extraForm.endTime}
                  onChange={(e) => setExtraForm({ ...extraForm, endTime: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.1] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="type-label text-slate-600 dark:text-slate-300 block">Type</label>
                <select
                  value={extraForm.type}
                  onChange={(e) => setExtraForm({ ...extraForm, type: e.target.value as ClassType })}
                  className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.1] text-sm font-semibold text-slate-900 dark:text-white"
                >
                  <option value="lecture">Lecture</option>
                  <option value="lab">Lab</option>
                  <option value="tutorial">Tutorial</option>
                  <option value="seminar">Seminar</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="type-label text-slate-600 dark:text-slate-300 block">Room (optional)</label>
                <input
                  type="text"
                  value={extraForm.room}
                  onChange={(e) => setExtraForm({ ...extraForm, room: e.target.value })}
                  placeholder="e.g. A-204"
                  className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="type-label text-slate-600 dark:text-slate-300 block">Note (optional)</label>
              <input
                type="text"
                value={extraForm.note}
                onChange={(e) => setExtraForm({ ...extraForm, note: e.target.value })}
                placeholder="e.g. Makeup lecture"
                className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
