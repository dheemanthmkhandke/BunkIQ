import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Clock,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { SyncConflict } from '../../lib/offlineDB';
import type { SyncUIStatus } from '../../hooks/useSync';
import { Modal } from './Modal';

export interface SyncIndicatorProps {
  status: SyncUIStatus;
  pendingCount: number;
  failedCount: number;
  conflictCount: number;
  conflicts: SyncConflict[];
  lastSyncedAt: string | null;
  lastError: string | null;
  onSyncNow: () => void;
  onRetryFailed: () => void;
  onResolveConflict: (conflict: SyncConflict, choice: 'local' | 'server') => void;
  variant?: 'sidebar' | 'mobile';
}

function getStatusMeta(status: SyncUIStatus, pendingCount: number, failedCount: number, conflictCount: number) {
  switch (status) {
    case 'loading':
      return {
        label: 'Loading cloud...',
        tone: 'glass-well text-slate-600 dark:text-slate-300',
        dot: 'text-teal-500',
        icon: 'spin' as const,
      };
    case 'syncing':
      return {
        label: 'Synchronizing...',
        tone: 'bg-teal-500/12 border border-teal-500/25 text-teal-700 dark:text-teal-300',
        dot: 'text-teal-500',
        icon: 'spin' as const,
      };
    case 'conflict':
      return {
        label: `Conflict (${conflictCount})`,
        tone: 'bg-amber-500/15 border border-amber-500/35 text-amber-800 dark:text-amber-200',
        dot: 'text-amber-500',
        icon: 'warn' as const,
      };
    case 'failed':
      return {
        label: `Sync failed (${failedCount})`,
        tone: 'bg-rose-500/12 border border-rose-500/30 text-rose-700 dark:text-rose-300',
        dot: 'text-rose-500',
        icon: 'warn' as const,
      };
    case 'offline':
      return {
        label: pendingCount > 0 ? `Offline · ${pendingCount} pending` : 'Offline Mode',
        tone: 'bg-amber-500/12 border border-amber-500/25 text-amber-700 dark:text-amber-300',
        dot: 'text-amber-500',
        icon: 'offline' as const,
      };
    case 'pending':
      return {
        label: `Pending (${pendingCount})`,
        tone: 'bg-sky-500/12 border border-sky-500/25 text-sky-700 dark:text-sky-300',
        dot: 'text-sky-500',
        icon: 'pending' as const,
      };
    default:
      return {
        label: 'Online · Synced',
        tone: 'glass-well text-slate-600 dark:text-slate-300',
        dot: 'text-emerald-500',
        icon: 'ok' as const,
      };
  }
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not synced yet';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' · ' + d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function describePayload(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '—';
  const p = payload as Record<string, unknown>;
  if ('status' in p) {
    return `${String(p.status).toUpperCase()}${p.reason ? ` — ${String(p.reason)}` : ''}`;
  }
  if ('name' in p) {
    return `${String(p.name)}${p.code ? ` (${String(p.code)})` : ''}`;
  }
  if ('startTime' in p && 'endTime' in p) {
    return `${String(p.startTime)}–${String(p.endTime)}`;
  }
  return 'Updated fields';
}

export const SyncStatusIndicator: React.FC<SyncIndicatorProps> = ({
  status,
  pendingCount,
  failedCount,
  conflictCount,
  conflicts,
  lastSyncedAt,
  lastError,
  onSyncNow,
  onRetryFailed,
  onResolveConflict,
  variant = 'sidebar',
}) => {
  const [open, setOpen] = useState(false);

  if (status === 'idle') return null;

  const meta = getStatusMeta(status, pendingCount, failedCount, conflictCount);
  const totalIssues = pendingCount + failedCount + conflictCount;

  const renderIcon = () => {
    if (meta.icon === 'spin') return <Loader2 className={`w-3.5 h-3.5 animate-spin ${meta.dot}`} />;
    if (meta.icon === 'offline') return <CloudOff className={`w-3.5 h-3.5 ${meta.dot}`} />;
    if (meta.icon === 'warn') return <AlertTriangle className={`w-3.5 h-3.5 ${meta.dot}`} />;
    if (meta.icon === 'pending') return <Clock className={`w-3.5 h-3.5 ${meta.dot}`} />;
    return <Cloud className={`w-3.5 h-3.5 ${meta.dot}`} />;
  };

  return (
    <>
      {variant === 'mobile' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Sync status: ${meta.label}`}
          className={`relative h-8 px-2.5 rounded-full inline-flex items-center gap-1.5 text-[11px] font-bold transition-colors cursor-pointer ${meta.tone}`}
        >
          {renderIcon()}
          {totalIssues > 0 && <span className="tabular-nums">{totalIssues}</span>}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`w-full h-9 px-3 rounded-xl flex items-center justify-between gap-2 type-micro font-semibold transition-all hover:opacity-90 cursor-pointer ${meta.tone}`}
        >
          <span className="flex items-center gap-1.5 truncate">
            {renderIcon()}
            <span className="truncate">{meta.label}</span>
          </span>
          {status === 'synced' && <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />}
        </button>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Cloud Sync Status"
        subtitle={meta.label}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-10 px-4 rounded-full text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              Close
            </button>
            {failedCount > 0 ? (
              <button
                type="button"
                onClick={onRetryFailed}
                className="inline-flex items-center gap-1.5 h-10 px-5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Failed ({failedCount})
              </button>
            ) : (
              <button
                type="button"
                disabled={status === 'syncing' || status === 'offline'}
                onClick={onSyncNow}
                className="inline-flex items-center gap-1.5 h-10 px-5 rounded-full bg-slate-900 dark:bg-teal-600 disabled:opacity-45 text-white text-sm font-bold cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${status === 'syncing' ? 'animate-spin' : ''}`} />
                Sync Now
              </button>
            )}
          </>
        }
      >
        <div className="space-y-4">
          {/* Metrics Grid */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] text-center">
              <div className="font-mono text-xl font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
                {pendingCount}
              </div>
              <div className="type-micro text-slate-500">Pending</div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] text-center">
              <div className="font-mono text-xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                {failedCount}
              </div>
              <div className="type-micro text-slate-500">Failed</div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] text-center">
              <div className="font-mono text-xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                {conflictCount}
              </div>
              <div className="type-micro text-slate-500">Conflicts</div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs px-1">
            <span className="text-slate-500 dark:text-slate-400">Last successful sync</span>
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
              {formatSyncTime(lastSyncedAt)}
            </span>
          </div>

          {lastError && (
            <div className="rounded-2xl p-3.5 bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
              {lastError}
            </div>
          )}

          {/* Conflict Resolution Cards */}
          {conflicts.length > 0 && (
            <div className="space-y-3">
              <h4 className="type-overline text-amber-600 dark:text-amber-400">
                Resolve Multi-Device Conflicts
              </h4>
              {conflicts.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl p-4 border border-amber-500/30 bg-amber-500/5 space-y-3"
                >
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{c.label}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#111722] border border-slate-200/70 dark:border-white/[0.08]">
                      <div className="type-micro text-teal-600 dark:text-teal-400 font-bold mb-0.5">
                        Your Offline Edit
                      </div>
                      <div className="text-slate-700 dark:text-slate-200 break-words">
                        {describePayload(c.localPayload)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#111722] border border-slate-200/70 dark:border-white/[0.08]">
                      <div className="type-micro text-sky-600 dark:text-sky-400 font-bold mb-0.5">
                        Server Version
                      </div>
                      <div className="text-slate-700 dark:text-slate-200 break-words">
                        {describePayload(c.serverPayload)}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onResolveConflict(c, 'local')}
                      className="flex-1 h-9 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Keep Mine
                    </button>
                    <button
                      type="button"
                      onClick={() => onResolveConflict(c, 'server')}
                      className="flex-1 h-9 px-3 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-800 dark:text-white text-xs font-bold cursor-pointer"
                    >
                      Use Server
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Account Isolation Note */}
          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-teal-500 shrink-0 mt-0.5" />
            <span>
              Pending changes persist in IndexedDB across refreshes, stay isolated to this account,
              and pause automatically on logout. Existing local backup <code>bunkiq_data_v1</code>{' '}
              and timetable attachments remain untouched.
            </span>
          </div>
        </div>
      </Modal>
    </>
  );
};
