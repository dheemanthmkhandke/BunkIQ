import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Trash2,
} from 'lucide-react';
import { AppData, Holiday } from '../types';
import {
  DAY_SHORT,
  addDaysISO,
  formatShortDate,
  genId,
  getHolidayForDate,
  getSessionsForDate,
  toLocalISO,
  todayISO,
} from '../utils/attendance';

interface CalendarViewProps {
  data: AppData;
  onJumpToDate: (iso: string) => void;
  onAddHoliday: (holiday: Holiday) => void;
  onDeleteHoliday: (id: string) => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  data,
  onJumpToDate,
  onAddHoliday,
  onDeleteHoliday,
}) => {
  const today = todayISO();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0..11

  const [holForm, setHolForm] = useState({
    name: '',
    startDate: today,
    endDate: today,
    kind: 'holiday' as Holiday['kind'],
  });

  const monthLabel = new Date(year, month, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const firstDayDow = new Date(year, month, 1).getDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells = useMemo(() => {
    const arr: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < firstDayDow; i++) arr.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      arr.push({ iso: toLocalISO(new Date(year, month, d)), day: d });
    }
    return arr;
  }, [year, month, firstDayDow, daysInMonth]);

  const goPrev = () => {
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else setMonth((m) => m - 1);
  };

  const goNext = () => {
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else setMonth((m) => m + 1);
  };

  // Compute 6-week rolling attendance trend
  const weeklyTrend = useMemo(() => {
    const buckets: Array<{ label: string; pct: number | null; held: number }> = [];
    for (let w = 5; w >= 0; w--) {
      const endISO = addDaysISO(today, -w * 7);
      const startISO = addDaysISO(endISO, -6);
      let present = 0;
      let held = 0;
      for (const r of Object.values(data.records)) {
        if (r.date < startISO || r.date > endISO) continue;
        if (r.status === 'present') {
          present++;
          held++;
        } else if (r.status === 'absent') {
          held++;
        } else if (r.status === 'excused' && data.profile.excusedCountsAsPresent) {
          present++;
          held++;
        }
      }
      const dObj = new Date(endISO + 'T12:00:00');
      buckets.push({
        label: dObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        pct: held > 0 ? Number(((present / held) * 100).toFixed(1)) : null,
        held,
      });
    }
    return buckets;
  }, [data.records, data.profile.excusedCountsAsPresent, today]);

  const handleAddHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    if (!holForm.name.trim() || !holForm.startDate) return;
    const end = holForm.endDate && holForm.endDate >= holForm.startDate ? holForm.endDate : holForm.startDate;
    onAddHoliday({
      id: genId('hol'),
      name: holForm.name.trim(),
      startDate: holForm.startDate,
      endDate: end,
      kind: holForm.kind,
    });
    setHolForm({ name: '', startDate: today, endDate: today, kind: 'holiday' });
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header */}
      <div className="space-y-1">
        <p className="type-overline text-teal-600 dark:text-teal-400">
          History
        </p>
        <h1 className="type-h1 text-slate-900 dark:text-white">
          Calendar
        </h1>
        <p className="type-body text-slate-500 dark:text-slate-400">
          Tap any day to mark or edit attendance.
        </p>
      </div>

      {/* Month Heatmap */}
      <div className="surface-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
            {monthLabel}
          </h2>
          <div className="flex items-center gap-1">
            <button
              onClick={goPrev}
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                setYear(now.getFullYear());
                setMonth(now.getMonth());
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Today
            </button>
            <button
              onClick={goNext}
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider">
          {DAY_SHORT.map((d) => (
            <div key={d} className="py-1 truncate">
              <span className="hidden sm:inline">{d}</span>
              <span className="sm:hidden">{d.slice(0, 1)}</span>
            </div>
          ))}
        </div>

        {/* Day Grid */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {cells.map((cell, idx) => {
            if (!cell) return <div key={`empty_${idx}`} />;
            const holiday = getHolidayForDate(cell.iso, data.holidays);
            const sessions = getSessionsForDate(data, cell.iso);
            const marked = sessions.filter((s) => s.record && s.record.status !== 'cancelled');
            const absents = marked.filter((s) => s.record?.status === 'absent').length;
            const presents = marked.filter(
              (s) => s.record?.status === 'present' || s.record?.status === 'excused'
            ).length;
            const isToday = cell.iso === today;

            let tone =
              'bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 border-slate-100 dark:border-slate-800 hover:border-teal-400';
            let statusLabel = '';

            if (holiday) {
              tone =
                'bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-200 dark:border-sky-500/30';
              statusLabel = holiday.kind;
            } else if (marked.length > 0) {
              if (absents === 0) {
                tone =
                  'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-500/30';
                statusLabel = `${presents}P`;
              } else if (presents === 0) {
                tone =
                  'bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-500/30';
                statusLabel = `${absents}A`;
              } else {
                tone =
                  'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-500/30';
                statusLabel = `${presents}P·${absents}A`;
              }
            }

            return (
              <button
                key={cell.iso}
                onClick={() => onJumpToDate(cell.iso)}
                className={`relative min-h-[44px] sm:min-h-[68px] p-1 sm:p-2 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer min-w-0 ${tone} ${
                  isToday ? 'ring-2 ring-teal-500 ring-offset-1 dark:ring-offset-[#111827]' : ''
                }`}
              >
                <span className="font-mono text-[11px] sm:text-sm font-bold tabular-nums leading-none">
                  {cell.day}
                </span>
                <div className="flex items-center justify-between gap-1 min-w-0">
                  {statusLabel ? (
                    <>
                      <span className="hidden sm:inline text-[10px] font-bold truncate capitalize">
                        {statusLabel}
                      </span>
                      <span
                        className={`sm:hidden w-1.5 h-1.5 rounded-full ${
                          holiday
                            ? 'bg-sky-500'
                            : absents === 0
                            ? 'bg-emerald-500'
                            : presents === 0
                            ? 'bg-rose-500'
                            : 'bg-amber-500'
                        }`}
                      />
                    </>
                  ) : sessions.length > 0 ? (
                    <span className="hidden sm:inline text-[10px] font-medium text-slate-400 tabular-nums">
                      {sessions.length} cls
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-3 pt-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-emerald-200 dark:bg-emerald-500/40" /> All Present
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-amber-200 dark:bg-amber-500/40" /> Partial
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-rose-200 dark:bg-rose-500/40" /> All Absent
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-sky-200 dark:bg-sky-500/40" /> Holiday / Break
          </span>
        </div>
      </div>

      {/* 6-Week Trend Chart */}
      {weeklyTrend.some((w) => w.held > 0) && (
        <div className="surface-card p-5 sm:p-6">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white mb-1">
            6-Week Attendance Trend
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Weekly attendance percentage across all subjects
          </p>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weeklyTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0D9488" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#0D9488" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: 'none',
                    borderRadius: 12,
                    color: '#F8FAFC',
                    fontSize: 12,
                  }}
                  formatter={(v: number) => [`${v}%`, 'Attendance']}
                />
                <Area
                  type="monotone"
                  dataKey="pct"
                  stroke="#0D9488"
                  strokeWidth={2.5}
                  fill="url(#trendGrad)"
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Holidays & Academic Breaks Manager */}
      <div className="surface-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <CalendarPlus className="w-5 h-5 text-sky-600 dark:text-sky-400" />
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Holidays & Exam Breaks
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Excluded automatically from unmarked-class alerts
            </p>
          </div>
        </div>

        <form onSubmit={handleAddHoliday} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
          <input
            type="text"
            required
            value={holForm.name}
            onChange={(e) => setHolForm({ ...holForm, name: e.target.value })}
            placeholder="Holiday or break name (e.g. Midterm Break)"
            className="sm:col-span-2 lg:col-span-4 w-full min-w-0 h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
          />
          <input
            type="date"
            required
            value={holForm.startDate}
            onChange={(e) =>
              setHolForm({
                ...holForm,
                startDate: e.target.value,
                endDate: holForm.endDate < e.target.value ? e.target.value : holForm.endDate,
              })
            }
            className="lg:col-span-2 w-full min-w-0 h-10 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white tabular-nums"
          />
          <input
            type="date"
            required
            value={holForm.endDate}
            min={holForm.startDate}
            onChange={(e) => setHolForm({ ...holForm, endDate: e.target.value })}
            className="lg:col-span-2 w-full min-w-0 h-10 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white tabular-nums"
          />
          <select
            value={holForm.kind}
            onChange={(e) => setHolForm({ ...holForm, kind: e.target.value as Holiday['kind'] })}
            className="lg:col-span-2 w-full min-w-0 h-10 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white"
          >
            <option value="holiday">Holiday</option>
            <option value="exam">Exam</option>
            <option value="break">Break</option>
          </select>
          <button
            type="submit"
            className="sm:col-span-2 lg:col-span-2 h-10 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
          >
            Add
          </button>
        </form>

        {data.holidays.length > 0 && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.holidays.map((h) => (
              <div key={h.id} className="flex items-center justify-between py-2.5 gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {h.name}
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                      {h.kind}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatShortDate(h.startDate)}
                    {h.endDate !== h.startDate ? ` – ${formatShortDate(h.endDate)}` : ''}
                  </div>
                </div>
                <button
                  onClick={() => onDeleteHoliday(h.id)}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
