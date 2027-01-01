import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FileDown,
  FileSpreadsheet,
  FileText,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { AppData } from '../types';
import {
  DAY_SHORT,
  formatDuration,
  formatShortDate,
  formatTime12,
  getRecordsForSubject,
  minutesBetween,
  parseLocalISO,
} from '../utils/attendance';
import {
  PDFReportOptions,
  exportSubjectCSV,
  generateAllSubjectsPDF,
  generateSubjectPDF,
} from '../utils/pdfReport';

interface ReportsViewProps {
  data: AppData;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ data }) => {
  const [showFilters, setShowFilters] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'present' | 'absent' | 'excused'>('all');
  const [includeCancelled, setIncludeCancelled] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const hasActiveFilters = Boolean(fromDate || toDate || statusFilter !== 'all' || !includeCancelled);

  const pdfOptions: PDFReportOptions = {
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    statusFilter,
    includeCancelled,
  };

  const subjectMap = useMemo(
    () => new Map(data.subjects.map((s) => [s.id, s])),
    [data.subjects]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return Object.values(data.records)
      .filter((r) => {
        const sub = subjectMap.get(r.subjectId);
        return (
          (r.reason || '').toLowerCase().includes(q) ||
          (sub?.name || '').toLowerCase().includes(q) ||
          r.status.toLowerCase().includes(q) ||
          r.date.includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data.records, searchQuery, subjectMap]);

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <p className="type-overline text-teal-600 dark:text-teal-400">
            Exports
          </p>
          <h1 className="type-h1 text-slate-900 dark:text-white">
            PDF Reports
          </h1>
          <p className="type-body text-slate-500 dark:text-slate-400">
            Magazine-grade vector PDFs with cover page, charts, gauges, formulas & full reason ledgers.
          </p>
        </div>

        {data.subjects.length > 0 && (
          <button
            onClick={() => generateAllSubjectsPDF(data, pdfOptions)}
            className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-slate-900 dark:bg-teal-600 hover:opacity-90 text-white type-label font-bold shadow-[0_8px_20px_-8px_rgba(15,23,42,0.45)] cursor-pointer self-start sm:self-auto"
          >
            <FileDown className="w-4 h-4" />
            All Subjects PDF
          </button>
        )}
      </div>

      {/* Clean Search + Filter Toggle Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder='Search reasons (e.g. "fever", "travel")...'
            className="w-full h-12 pl-12 pr-4 rounded-full glass-well type-body focus:outline-none focus:ring-2 focus:ring-teal-500/30"
          />
        </div>
        <button
          onClick={() => setShowFilters((v) => !v)}
          className={`inline-flex items-center gap-2 h-12 px-5 rounded-full type-label transition-colors cursor-pointer shrink-0 ${
            showFilters || hasActiveFilters
              ? 'bg-teal-500/15 border border-teal-400/40 text-teal-700 dark:text-teal-300'
              : 'glass-well text-slate-600 dark:text-slate-300'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span className="hidden sm:inline">Filter</span>
        </button>
      </div>

      {/* Collapsible Filters */}
      {showFilters && (
        <div className="surface-card p-5 space-y-4 animate-fade-up">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-500 mb-1 block">From</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.08] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 mb-1 block">To</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.08] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 mb-1 block">Status</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="w-full px-3.5 py-2 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-white/[0.08] text-sm font-semibold"
              >
                <option value="all">All records</option>
                <option value="present">Present only</option>
                <option value="absent">Absent only</option>
                <option value="excused">OD / Medical only</option>
              </select>
            </div>
          </div>
          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCancelled}
                onChange={(e) => setIncludeCancelled(e.target.checked)}
                className="accent-teal-600"
              />
              Include cancelled classes
            </label>
            {hasActiveFilters && (
              <button
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                  setStatusFilter('all');
                  setIncludeCancelled(true);
                }}
                className="text-xs font-bold text-teal-600 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}

      {/* Search Results */}
      {searchQuery.trim() && (
        <div className="surface-card p-5 space-y-2 animate-fade-up">
          <div className="text-xs font-bold text-slate-400">
            {searchResults.length} match{searchResults.length === 1 ? '' : 'es'}
          </div>
          {searchResults.length === 0 ? (
            <p className="text-sm text-slate-400 py-2">Nothing found.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.05] max-h-64 overflow-y-auto">
              {searchResults.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {subjectMap.get(r.subjectId)?.name}
                    </span>
                    <span className="text-slate-400 ml-2">{formatShortDate(r.date)}</span>
                    {r.reason && (
                      <div className="text-rose-600 dark:text-rose-400 mt-0.5">{r.reason}</div>
                    )}
                  </div>
                  <span className="capitalize font-bold text-slate-500">{r.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Subject PDF Rows */}
      {data.subjects.length === 0 ? (
        <div className="surface-card p-12 text-center space-y-2">
          <FileText className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-500">Add subjects and mark attendance to export PDFs.</p>
        </div>
      ) : (
        <div className="surface-card overflow-hidden divide-y divide-slate-100 dark:divide-white/[0.05]">
          {data.subjects.map((subject) => {
            let recs = getRecordsForSubject(
              data,
              subject.id,
              fromDate || undefined,
              toDate || undefined
            );
            if (!includeCancelled) recs = recs.filter((r) => r.status !== 'cancelled');
            if (statusFilter !== 'all') recs = recs.filter((r) => r.status === statusFilter);

            const present = recs.filter((r) => r.status === 'present').length;
            const absent = recs.filter((r) => r.status === 'absent').length;
            const excused = recs.filter((r) => r.status === 'excused').length;
            const held = present + absent + (data.profile.excusedCountsAsPresent ? excused : 0);
            const pct =
              held > 0
                ? ((present + (data.profile.excusedCountsAsPresent ? excused : 0)) / held) * 100
                : 0;
            const isExpanded = expandedId === subject.id;

            return (
              <div key={subject.id}>
                <div className="flex items-center justify-between gap-3 p-4 sm:p-5 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                  <button
                    onClick={() => setExpandedId(isExpanded ? null : subject.id)}
                    className="flex items-center gap-3.5 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div
                      className="w-2.5 h-10 rounded-full shrink-0"
                      style={{ backgroundColor: subject.color }}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[15px] font-bold text-slate-900 dark:text-white truncate">
                        {subject.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {present}P · {absent}A
                        {held > 0 ? ` · ${pct.toFixed(1)}%` : ' · No records'}
                      </p>
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400 hidden sm:block" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 hidden sm:block" />
                    )}
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => exportSubjectCSV(data, subject)}
                      title="Export CSV"
                      className="p-2 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => generateSubjectPDF(data, subject, pdfOptions)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      PDF
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-5 animate-fade-up">
                    {recs.length === 0 ? (
                      <p className="text-xs text-slate-400 py-3">No matching records.</p>
                    ) : (
                      <div className="overflow-x-auto max-h-72 rounded-2xl border border-slate-100 dark:border-white/[0.06] bg-slate-50/50 dark:bg-[#0B0F17]">
                        <table className="w-full text-xs">
                          <thead className="text-slate-500 border-b border-slate-100 dark:border-white/[0.05]">
                            <tr>
                              <th className="text-left p-3 font-semibold">Date</th>
                              <th className="text-left p-3 font-semibold">Time</th>
                              <th className="text-left p-3 font-semibold">Status</th>
                              <th className="text-left p-3 font-semibold">Reason</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.04]">
                            {recs.map((r) => (
                              <tr key={r.id}>
                                <td className="p-3 whitespace-nowrap font-semibold tabular-nums">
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
                                <td className="p-3 text-slate-600 dark:text-slate-300">
                                  {r.reason?.trim() || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
