import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BookOpen,
  Calculator,
  Edit3,
  FileDown,
  Plus,
  Trash2,
} from 'lucide-react';
import { AppData, Subject } from '../types';
import {
  DAY_SHORT,
  SUBJECT_COLORS,
  computeSubjectStats,
  formatDuration,
  formatShortDate,
  formatTime12,
  genId,
  getRecordsForSubject,
  getUnmarkedPastSessions,
  minutesBetween,
  parseLocalISO,
} from '../utils/attendance';
import { generateSubjectPDF } from '../utils/pdfReport';
import { ProgressRing } from './ProgressRing';
import { Modal } from './ui/Modal';

interface SubjectsViewProps {
  data: AppData;
  onAddSubject: (subject: Subject) => void;
  onUpdateSubject: (subject: Subject) => void;
  onDeleteSubject: (subjectId: string) => void;
  onUpdateRecordReason: (recordId: string, reason: string) => void;
}

export const SubjectsView: React.FC<SubjectsViewProps> = ({
  data,
  onAddSubject,
  onUpdateSubject,
  onDeleteSubject,
  onUpdateRecordReason,
}) => {
  const unmarkedPool = useMemo(() => getUnmarkedPastSessions(data), [data]);
  const statsList = useMemo(
    () => data.subjects.map((s) => computeSubjectStats(s, data, unmarkedPool)),
    [data, unmarkedPool]
  );

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [form, setForm] = useState({
    name: '',
    code: '',
    color: SUBJECT_COLORS[0],
    targetPercent: '',
    faculty: '',
    room: '',
  });

  const [detailSubjectId, setDetailSubjectId] = useState<string | null>(null);
  const [simSkip, setSimSkip] = useState(1);
  const [simAttend, setSimAttend] = useState(1);

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      code: '',
      color: SUBJECT_COLORS[data.subjects.length % SUBJECT_COLORS.length],
      targetPercent: String(data.profile.defaultTargetPercent || 75),
      faculty: '',
      room: '',
    });
    setShowModal(true);
  };

  const openEdit = (sub: Subject) => {
    setEditing(sub);
    setForm({
      name: sub.name,
      code: sub.code || '',
      color: sub.color || SUBJECT_COLORS[0],
      targetPercent: sub.targetPercent ? String(sub.targetPercent) : '',
      faculty: sub.faculty || '',
      room: sub.room || '',
    });
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const payload: Subject = {
      id: editing?.id || genId('sub'),
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      color: form.color,
      targetPercent: form.targetPercent ? Math.min(100, Math.max(1, Number(form.targetPercent))) : undefined,
      faculty: form.faculty.trim() || undefined,
      room: form.room.trim() || undefined,
    };
    if (editing) onUpdateSubject(payload);
    else onAddSubject(payload);
    setShowModal(false);
  };

  const chartData = statsList.map((st) => ({
    name: st.subject.code || st.subject.name.slice(0, 7),
    fullName: st.subject.name,
    percentage: Number(st.percentage.toFixed(1)),
    target: st.target,
    color: st.subject.color,
    held: st.totalHeld,
  }));

  const activeDetailStats = detailSubjectId
    ? statsList.find((s) => s.subject.id === detailSubjectId) || null
    : null;
  const activeDetailRecords = useMemo(
    () => (detailSubjectId ? getRecordsForSubject(data, detailSubjectId).slice().reverse() : []),
    [data, detailSubjectId]
  );

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header */}
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="type-overline text-teal-600 dark:text-teal-400">
            Overview
          </p>
          <h1 className="type-h1 text-slate-900 dark:text-white">
            Subjects
          </h1>
        </div>
        <button
          onClick={openAdd}
          className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-slate-900 dark:bg-teal-600 hover:opacity-90 text-white type-label font-bold shadow-[0_8px_20px_-8px_rgba(15,23,42,0.45)] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Subject
        </button>
      </div>

      {data.subjects.length === 0 ? (
        <div className="surface-card p-12 text-center space-y-3">
          <BookOpen className="w-9 h-9 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800 dark:text-white">No subjects yet</h3>
          <p className="text-sm text-slate-500">Add subjects here or import your timetable.</p>
        </div>
      ) : (
        <>
          {/* Minimalist Overview Chart */}
          {statsList.some((s) => s.totalHeld > 0) && (
            <div className="surface-card p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  At a Glance
                </h2>
                <span className="text-xs text-slate-400 tabular-nums">
                  Goal {data.profile.defaultTargetPercent}%
                </span>
              </div>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#94A3B8' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 11, fill: '#94A3B8' }}
                      axisLine={false}
                      tickLine={false}
                      unit="%"
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: 'none',
                        borderRadius: 14,
                        color: '#F8FAFC',
                        fontSize: 12,
                      }}
                      formatter={(val: number, _n, item) => [
                        `${val}%`,
                        item?.payload?.fullName || 'Subject',
                      ]}
                    />
                    <ReferenceLine
                      y={data.profile.defaultTargetPercent}
                      stroke="#F59E0B"
                      strokeDasharray="4 4"
                      strokeOpacity={0.7}
                    />
                    <Bar dataKey="percentage" radius={[10, 10, 10, 10]} maxBarSize={44}>
                      {chartData.map((entry, idx) => (
                        <Cell
                          key={idx}
                          fill={
                            entry.held === 0
                              ? '#CBD5E1'
                              : entry.percentage >= entry.target
                              ? entry.color
                              : '#F43F5E'
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Airy 2-Column Glass Subject Cards (8pt pad & gap) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {statsList.map((st) => {
              const { subject } = st;
              const isSafe = st.status === 'safe' || st.status === 'warning';
              const badgeStyle =
                st.totalHeld === 0
                  ? 'glass-well text-slate-500 dark:text-slate-400'
                  : isSafe
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                  : 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/20';

              return (
                <div
                  key={subject.id}
                  className="surface-card p-6 flex flex-col justify-between gap-4 transition-all hover:-translate-y-0.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: subject.color }}
                        />
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          {subject.code || `Goal ${st.target}%`}
                        </span>
                      </div>
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-1.5 leading-snug">
                        {subject.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 tabular-nums">
                        {st.present} Present · {st.absent} Absent
                      </p>
                    </div>

                    <ProgressRing
                      value={st.percentage}
                      target={st.target}
                      size={66}
                      strokeWidth={6}
                      color={
                        st.totalHeld > 0
                          ? st.percentage >= st.target
                            ? subject.color
                            : '#F43F5E'
                          : undefined
                      }
                      empty={st.totalHeld === 0}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.05]">
                    <span className={`px-3 py-1 rounded-full text-[11px] font-bold ${badgeStyle}`}>
                      {st.totalHeld === 0
                        ? 'No records yet'
                        : isSafe
                        ? `Can skip ${st.canBunk}`
                        : `Attend next ${st.mustAttend === Infinity ? 'all' : st.mustAttend}`}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => {
                          setDetailSubjectId(subject.id);
                          setSimSkip(1);
                          setSimAttend(1);
                        }}
                        className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        Details
                      </button>
                      <button
                        onClick={() => generateSubjectPDF(data, subject)}
                        title="Download Subject PDF"
                        className="p-1.5 rounded-full bg-teal-600 hover:bg-teal-700 text-white cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => openEdit(subject)}
                        title="Edit"
                        className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Subject Detail + What-If Modal (Portal, Viewport-Safe) */}
      <Modal
        open={Boolean(activeDetailStats)}
        onClose={() => setDetailSubjectId(null)}
        maxWidthClass="max-w-2xl"
        title={
          activeDetailStats ? (
            <span className="inline-flex items-center gap-2 min-w-0">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: activeDetailStats.subject.color }}
              />
              <span className="truncate">{activeDetailStats.subject.name}</span>
            </span>
          ) : (
            ''
          )
        }
        subtitle={
          activeDetailStats
            ? `${activeDetailStats.percentage.toFixed(1)}% · Goal ${activeDetailStats.target}% · ${activeDetailStats.totalHeld} held`
            : undefined
        }
        headerActions={
          activeDetailStats && (
            <>
              <button
                type="button"
                onClick={() => generateSubjectPDF(data, activeDetailStats.subject)}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirm(`Delete "${activeDetailStats.subject.name}"?`)) {
                    onDeleteSubject(activeDetailStats.subject.id);
                    setDetailSubjectId(null);
                  }
                }}
                aria-label="Delete subject"
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )
        }
      >
        {activeDetailStats && (
          <div className="space-y-5">
            {/* What-If Simulator */}
            {(() => {
              const effP =
                activeDetailStats.present +
                (data.profile.excusedCountsAsPresent ? activeDetailStats.excused : 0);
              const tot = activeDetailStats.totalHeld;
              const projSkip = tot + simSkip > 0 ? (effP / (tot + simSkip)) * 100 : 0;
              const projAttend = tot + simAttend > 0 ? ((effP + simAttend) / (tot + simAttend)) * 100 : 0;
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <Calculator className="w-3.5 h-3.5" /> Skip next {simSkip}
                      </span>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => setSimSkip((v) => Math.max(1, v - 1))} className="w-7 h-7 rounded-full bg-white dark:bg-white/[0.08] font-bold cursor-pointer">-</button>
                        <button type="button" onClick={() => setSimSkip((v) => Math.min(20, v + 1))} className="w-7 h-7 rounded-full bg-white dark:bg-white/[0.08] font-bold cursor-pointer">+</button>
                      </div>
                    </div>
                    <div className={`font-mono text-2xl font-extrabold tabular-nums ${projSkip >= activeDetailStats.target ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {projSkip.toFixed(1)}%
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                      <span>Attend next {simAttend}</span>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => setSimAttend((v) => Math.max(1, v - 1))} className="w-7 h-7 rounded-full bg-white dark:bg-white/[0.08] font-bold cursor-pointer">-</button>
                        <button type="button" onClick={() => setSimAttend((v) => Math.min(30, v + 1))} className="w-7 h-7 rounded-full bg-white dark:bg-white/[0.08] font-bold cursor-pointer">+</button>
                      </div>
                    </div>
                    <div className={`font-mono text-2xl font-extrabold tabular-nums ${projAttend >= activeDetailStats.target ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {projAttend.toFixed(1)}%
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Editable Log */}
            {activeDetailRecords.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No records yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-100 dark:border-white/[0.06]">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-white/[0.04] text-slate-500">
                    <tr>
                      <th className="text-left p-3 font-semibold">Date</th>
                      <th className="text-left p-3 font-semibold">Time</th>
                      <th className="text-left p-3 font-semibold">Status</th>
                      <th className="text-left p-3 font-semibold">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.04]">
                    {activeDetailRecords.map((r) => (
                      <tr key={r.id}>
                        <td className="p-3 whitespace-nowrap font-semibold">
                          {formatShortDate(r.date)}{' '}
                          <span className="text-slate-400 font-normal">
                            {DAY_SHORT[parseLocalISO(r.date).getDay()]}
                          </span>
                        </td>
                        <td className="p-3 whitespace-nowrap font-mono text-slate-500 tabular-nums">
                          {formatTime12(r.startTime)} · {formatDuration(minutesBetween(r.startTime, r.endTime))}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                              r.status === 'present'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : r.status === 'absent'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                                : 'bg-sky-50 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="p-3">
                          <input
                            type="text"
                            defaultValue={r.reason || ''}
                            onBlur={(e) => {
                              if (e.target.value !== (r.reason || '')) {
                                onUpdateRecordReason(r.id, e.target.value);
                              }
                            }}
                            placeholder={r.status === 'absent' ? 'Add reason...' : '—'}
                            className="w-full min-w-[120px] bg-transparent focus:outline-none border-b border-transparent focus:border-teal-500"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add / Edit Subject Modal (Portal, Viewport-Safe, Pinned Footer) */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={editing ? 'Edit Subject' : 'New Subject'}
        subtitle="Track attendance against your target goal"
        asForm
        onSubmit={handleSubmit}
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="h-10 px-4 rounded-full text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 px-5 rounded-full bg-slate-900 dark:bg-teal-600 hover:opacity-90 text-white text-sm font-bold cursor-pointer"
            >
              {editing ? 'Save Changes' : 'Create Subject'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="type-label text-slate-600 dark:text-slate-300 block">Subject Name</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Data Structures"
              className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="type-label text-slate-600 dark:text-slate-300 block">Code (optional)</label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="e.g. CS301"
                className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.1] text-sm font-mono uppercase text-slate-900 dark:text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="type-label text-slate-600 dark:text-slate-300 block">Target Goal %</label>
              <input
                type="number"
                min={1}
                max={100}
                value={form.targetPercent}
                onChange={(e) => setForm({ ...form, targetPercent: e.target.value })}
                placeholder={String(data.profile.defaultTargetPercent)}
                className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.1] text-sm font-mono text-slate-900 dark:text-white"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="type-label text-slate-600 dark:text-slate-300 block">Faculty (optional)</label>
              <input
                type="text"
                value={form.faculty}
                onChange={(e) => setForm({ ...form, faculty: e.target.value })}
                placeholder="e.g. Dr. Rao"
                className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="type-label text-slate-600 dark:text-slate-300 block">Default Room</label>
              <input
                type="text"
                value={form.room}
                onChange={(e) => setForm({ ...form, room: e.target.value })}
                placeholder="e.g. A-204"
                className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="type-label text-slate-600 dark:text-slate-300 block">Color</label>
            <div className="flex flex-wrap gap-2.5">
              {SUBJECT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setForm({ ...form, color: c })}
                  aria-label={`Select color ${c}`}
                  className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${
                    form.color === c ? 'scale-110 ring-2 ring-offset-2 ring-slate-400 dark:ring-offset-[#111722]' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
