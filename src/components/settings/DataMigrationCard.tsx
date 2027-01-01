import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Database,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  type MigrationCheckpoint,
  type MigrationPreview,
  buildMigrationPreview,
  clearMigrationCheckpoint,
  runLocalToCloudMigration,
} from '../../services/migrationService';
import type { MigrationStage } from '../../services/migrationValidation';
import { Modal } from '../ui/Modal';

interface DataMigrationCardProps {
  userId: string;
  userEmail: string;
  onMigrationComplete: () => Promise<void>;
}

const STAGE_LABELS: Record<MigrationStage, string> = {
  profile: '1/8 · Profile information',
  settings: '2/8 · User settings',
  subjects: '3/8 · Subjects',
  timetable: '4/8 · Timetable entries',
  extra_classes: '5/8 · Extra classes',
  attendance: '6/8 · Attendance records',
  holidays: '7/8 · Holidays',
  verifying: '8/8 · Verifying cloud integrity',
};

export const DataMigrationCard: React.FC<DataMigrationCardProps> = ({
  userId,
  userEmail,
  onMigrationComplete,
}) => {
  const [preview, setPreview] = useState<MigrationPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [checkpoint, setCheckpoint] = useState<MigrationCheckpoint | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [showIssues, setShowIssues] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  const loadPreview = useCallback(async () => {
    setLoadingPreview(true);
    setPreviewError(null);
    const res = await buildMigrationPreview(userId);
    if (res.error || !res.preview) {
      setPreviewError(res.error ?? 'Failed to inspect local & cloud records.');
      setPreview(null);
    } else {
      setPreview(res.preview);
      setCheckpoint(res.preview.checkpoint);
    }
    setLoadingPreview(false);
  }, [userId]);

  useEffect(() => {
    void loadPreview();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadPreview]);

  const startMigration = async (mode: 'fresh' | 'resume' | 'retry_failed') => {
    setConfirmOpen(false);
    setIsRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await runLocalToCloudMigration({
        expectedUserId: userId,
        mode,
        signal: controller.signal,
        onProgress: (next) => setCheckpoint(next),
      });
      setCheckpoint(result);
      if (result.status === 'completed' || result.status === 'completed_with_issues') {
        await onMigrationComplete();
        await loadPreview();
      }
    } finally {
      setIsRunning(false);
      abortRef.current = null;
    }
  };

  const handlePause = () => {
    abortRef.current?.abort();
  };

  const handleResetCheckpoint = () => {
    clearMigrationCheckpoint(userId);
    setCheckpoint(null);
    void loadPreview();
  };

  const progressPct =
    checkpoint && checkpoint.totalCount > 0
      ? Math.min(100, Math.round((checkpoint.processedCount / checkpoint.totalCount) * 100))
      : checkpoint?.status === 'completed'
      ? 100
      : 0;

  const canResume = Boolean(checkpoint && checkpoint.status === 'paused');
  const canRetry = Boolean(checkpoint && checkpoint.failedCount > 0 && !isRunning);

  return (
    <div className="surface-card p-5 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-sky-500/15 border border-sky-500/25 flex items-center justify-center shrink-0">
            <CloudUpload className="w-5 h-5 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Historical Local-to-Cloud Migration
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manually transfer saved records from <code>bunkiq_data_v1</code> into{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">{userEmail}</span>.
              Never runs automatically.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadPreview()}
          disabled={loadingPreview || isRunning}
          className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full glass-well text-xs font-bold text-slate-700 dark:text-slate-200 disabled:opacity-50 shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingPreview ? 'animate-spin' : ''}`} />
          Refresh Preview
        </button>
      </div>

      {/* Loading / Error */}
      {loadingPreview && !preview && (
        <div className="flex items-center justify-center gap-2 py-8 text-xs font-semibold text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-teal-500" />
          Inspecting local storage and Supabase counts...
        </div>
      )}

      {previewError && (
        <div className="rounded-2xl p-3.5 bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{previewError}</span>
        </div>
      )}

      {preview && (
        <>
          {/* Parse Error Warning */}
          {preview.parseError && (
            <div className="rounded-2xl p-3.5 bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300">
              <strong>Local backup could not be parsed:</strong> {preview.parseError}
            </div>
          )}

          {/* Empty local data notice */}
          {!preview.localFound || preview.localTotal === 0 ? (
            <div className="rounded-2xl p-4 bg-slate-50 dark:bg-[#0B0F17] border border-slate-200/70 dark:border-white/[0.06] flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <Database className="w-5 h-5 text-slate-400 shrink-0" />
              <span>
                No historical local records were found in <code>bunkiq_data_v1</code> on this
                browser/device. Existing cloud records: <strong>{preview.cloudTotal}</strong>.
              </span>
            </div>
          ) : (
            <>
              {/* Preview Breakdown Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {[
                  { label: 'Subjects', local: preview.localCounts.subjects, cloud: preview.cloudCounts.subjects },
                  { label: 'Timetable', local: preview.localCounts.timetable, cloud: preview.cloudCounts.timetable },
                  { label: 'Extra Classes', local: preview.localCounts.extraClasses, cloud: preview.cloudCounts.extraClasses },
                  { label: 'Attendance', local: preview.localCounts.attendance, cloud: preview.cloudCounts.attendance },
                  { label: 'Holidays', local: preview.localCounts.holidays, cloud: preview.cloudCounts.holidays },
                  {
                    label: 'Profile & Settings',
                    local: preview.localCounts.profile + preview.localCounts.settings,
                    cloud: preview.cloudCounts.profile + preview.cloudCounts.settings,
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200/60 dark:border-white/[0.06]"
                  >
                    <div className="type-micro text-slate-500 dark:text-slate-400 mb-1">
                      {item.label}
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                        {item.local}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-teal-600 dark:text-teal-400 tabular-nums">
                        Cloud: {item.cloud}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Summary Strip */}
              <div className="rounded-2xl p-4 bg-gradient-to-br from-sky-500/8 to-teal-500/8 border border-sky-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="grid grid-cols-3 gap-4 text-center sm:text-left">
                  <div>
                    <div className="type-micro text-slate-500">Est. New</div>
                    <div className="font-mono text-lg font-extrabold text-teal-600 dark:text-teal-400 tabular-nums">
                      {preview.estimatedNew}
                    </div>
                  </div>
                  <div>
                    <div className="type-micro text-slate-500">Already Matched</div>
                    <div className="font-mono text-lg font-extrabold text-slate-700 dark:text-slate-200 tabular-nums">
                      {preview.estimatedExisting}
                    </div>
                  </div>
                  <div>
                    <div className="type-micro text-slate-500">Cloud Total</div>
                    <div className="font-mono text-lg font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
                      {preview.cloudTotal}
                    </div>
                  </div>
                </div>
                {preview.invalidLocalCount > 0 && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-200 text-xs font-bold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {preview.invalidLocalCount} invalid record(s)
                  </div>
                )}
              </div>

              {/* Attachment preservation note */}
              {preview.hasLocalAttachment && (
                <div className="rounded-2xl p-3 bg-slate-50 dark:bg-[#0B0F17] text-[11px] text-slate-500 dark:text-slate-400">
                  Local timetable attachment{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {preview.localAttachmentName || 'timetable_reference'}
                  </strong>{' '}
                  stays safely in <code>bunkiq_attachments_db</code> (cloud file uploads are not part of Phase 3D).
                </div>
              )}

              {/* Active / Previous Progress Panel */}
              {checkpoint && (
                <div className="rounded-2xl p-4 bg-slate-50 dark:bg-[#0B0F17] border border-slate-200/70 dark:border-white/[0.08] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
                      {isRunning && <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-500" />}
                      {checkpoint.status === 'completed' && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      )}
                      {(checkpoint.status === 'paused' ||
                        checkpoint.status === 'completed_with_issues') && (
                        <AlertTriangle className="w-4 h-4 text-amber-500" />
                      )}
                      <span>
                        {isRunning
                          ? STAGE_LABELS[checkpoint.currentStage]
                          : checkpoint.status === 'paused'
                          ? `Paused at ${STAGE_LABELS[checkpoint.currentStage]}`
                          : checkpoint.status === 'completed'
                          ? 'Migration Verified & Complete'
                          : 'Migration Finished with Issues'}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                      {progressPct}%
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="h-2.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        checkpoint.failedCount > 0
                          ? 'bg-amber-500'
                          : checkpoint.status === 'completed'
                          ? 'bg-emerald-500'
                          : 'bg-teal-500'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>

                  {/* Progress Counters */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="p-2 rounded-xl bg-white dark:bg-[#111722]">
                      <div className="font-mono text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                        {checkpoint.processedCount}/{checkpoint.totalCount}
                      </div>
                      <div className="type-micro text-slate-500">Processed</div>
                    </div>
                    <div className="p-2 rounded-xl bg-white dark:bg-[#111722]">
                      <div className="font-mono text-sm font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {checkpoint.migratedCount}
                      </div>
                      <div className="type-micro text-slate-500">Migrated</div>
                    </div>
                    <div className="p-2 rounded-xl bg-white dark:bg-[#111722]">
                      <div className="font-mono text-sm font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
                        {checkpoint.skippedCount}
                      </div>
                      <div className="type-micro text-slate-500">Skipped</div>
                    </div>
                    <div className="p-2 rounded-xl bg-white dark:bg-[#111722]">
                      <div className="font-mono text-sm font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                        {checkpoint.failedCount}
                      </div>
                      <div className="type-micro text-slate-500">Failed</div>
                    </div>
                  </div>

                  {checkpoint.lastError && (
                    <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-500/10 rounded-xl p-2.5">
                      {checkpoint.lastError}
                    </div>
                  )}

                  {/* Verification Report */}
                  {checkpoint.verification && (
                    <div className="rounded-xl p-3 bg-white dark:bg-[#111722] border border-slate-200/60 dark:border-white/[0.06] space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                        <span>Post-Migration Verification</span>
                        <span
                          className={
                            checkpoint.verification.localDataUnchanged
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }
                        >
                          {checkpoint.verification.localDataUnchanged
                            ? '✓ Local data untouched'
                            : '⚠ Local checksum changed'}
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                        Subjects {checkpoint.verification.destinationCounts.subjects} · Timetable{' '}
                        {checkpoint.verification.destinationCounts.timetable} · Extras{' '}
                        {checkpoint.verification.destinationCounts.extraClasses} · Attendance{' '}
                        {checkpoint.verification.destinationCounts.attendance} · Holidays{' '}
                        {checkpoint.verification.destinationCounts.holidays}
                      </div>
                      {(checkpoint.verification.orphanedAttendanceSubjects > 0 ||
                        checkpoint.verification.orphanedAttendanceSlots > 0) && (
                        <div className="text-amber-700 dark:text-amber-300">
                          Orphaned links preserved safely: {checkpoint.verification.orphanedAttendanceSubjects}{' '}
                          subject(s), {checkpoint.verification.orphanedAttendanceSlots} slot(s).
                        </div>
                      )}
                    </div>
                  )}

                  {/* Expandable Failed / Skipped Details */}
                  {(checkpoint.failedItems.length > 0 || checkpoint.skippedItems.length > 0) && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowIssues((v) => !v)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        {showIssues ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        {showIssues ? 'Hide' : 'View'} skipped & failed details (
                        {checkpoint.skippedItems.length + checkpoint.failedItems.length})
                      </button>

                      {showIssues && (
                        <div className="mt-2 max-h-48 overflow-y-auto space-y-1.5 pr-1">
                          {checkpoint.failedItems.map((item) => (
                            <div
                              key={item.key}
                              className="p-2 rounded-lg bg-rose-500/10 text-[11px] text-rose-800 dark:text-rose-200"
                            >
                              <strong>[{item.stage}] {item.label}:</strong> {item.reason}
                            </div>
                          ))}
                          {checkpoint.skippedItems.map((item) => (
                            <div
                              key={item.key}
                              className="p-2 rounded-lg bg-sky-500/10 text-[11px] text-sky-800 dark:text-sky-200"
                            >
                              <strong>[{item.stage}] {item.label}:</strong> {item.reason}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                {isRunning ? (
                  <button
                    type="button"
                    onClick={handlePause}
                    className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
                  >
                    <Pause className="w-4 h-4" />
                    Pause Migration
                  </button>
                ) : (
                  <>
                    {canResume ? (
                      <button
                        type="button"
                        onClick={() => void startMigration('resume')}
                        className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <Play className="w-4 h-4" />
                        Resume Migration
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(preview.parseError)}
                        onClick={() => setConfirmOpen(true)}
                        className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-slate-900 dark:bg-teal-600 hover:opacity-90 disabled:opacity-45 text-white text-xs font-bold cursor-pointer"
                      >
                        <CloudUpload className="w-4 h-4" />
                        {checkpoint?.status === 'completed' ? 'Run Migration Again' : 'Start Migration'}
                      </button>
                    )}

                    {canRetry && (
                      <button
                        type="button"
                        onClick={() => void startMigration('retry_failed')}
                        className="inline-flex items-center gap-2 h-10 px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Retry Failed ({checkpoint!.failedCount})
                      </button>
                    )}

                    {checkpoint && (
                      <button
                        type="button"
                        onClick={handleResetCheckpoint}
                        className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full glass-well text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Reset Progress
                      </button>
                    )}
                  </>
                )}
              </div>
            </>
          )}

          {/* Safety Guarantee */}
          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-emerald-500/8 border border-emerald-500/20 text-[11px] text-emerald-900 dark:text-emerald-200 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Your original <code>localStorage[&apos;bunkiq_data_v1&apos;]</code> and IndexedDB{' '}
              <code>bunkiq_attachments_db</code> are strictly read-only and will{' '}
              <strong>never be modified or deleted</strong> during migration.
            </span>
          </div>
        </>
      )}

      {/* Explicit Confirmation Modal */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm Local-to-Cloud Migration"
        subtitle={`Transfer into ${userEmail}`}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="h-10 px-4 rounded-full text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void startMigration('fresh')}
              className="inline-flex items-center gap-1.5 h-10 px-5 rounded-full bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold cursor-pointer"
            >
              Confirm & Migrate
              <ArrowRight className="w-4 h-4" />
            </button>
          </>
        }
      >
        {preview && (
          <div className="space-y-4 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
            <p>
              This will safely copy <strong>{preview.localTotal}</strong> local records into your
              Supabase account in dependency order: Profile → Settings → Subjects → Timetable →
              Extra Classes → Attendance → Holidays.
            </p>
            <div className="rounded-2xl p-3.5 bg-slate-50 dark:bg-[#0B0F17] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Estimated new records</span>
                <strong className="font-mono text-teal-600 dark:text-teal-400">
                  {preview.estimatedNew}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Already matched in cloud</span>
                <strong className="font-mono">{preview.estimatedExisting}</strong>
              </div>
              {preview.invalidLocalCount > 0 && (
                <div className="flex justify-between text-amber-700 dark:text-amber-300">
                  <span>Invalid local records (flagged, not dropped silently)</span>
                  <strong className="font-mono">{preview.invalidLocalCount}</strong>
                </div>
              )}
            </div>
            <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-300">
              <li>Duplicate records are detected by ID, legacy ID/key, and natural keys.</li>
              <li>Newer cloud records are <strong>never</strong> blindly overwritten.</li>
              <li>
                <code>localStorage[&apos;bunkiq_data_v1&apos;]</code> and{' '}
                <code>bunkiq_attachments_db</code> stay completely untouched.
              </li>
              <li>You can pause and resume anytime without losing progress.</li>
            </ul>
          </div>
        )}
      </Modal>
    </div>
  );
};
