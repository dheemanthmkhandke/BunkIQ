import React, { useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  LogOut,
  Moon,
  Plus,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AppData, ThemeMode, UserProfile } from '../types';
import { exportBackupJSON } from '../utils/storage';
import type { AuthResult } from '../services/authService';
import {
  type ReminderPermissionState,
  getNotificationPermission,
  isIosNonStandalone,
  requestReminderPermission,
  showBrowserNotification,
} from '../services/reminderService';
import { DataMigrationCard } from './settings/DataMigrationCard';

interface SettingsViewProps {
  data: AppData;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onImportBackup: (data: AppData) => void;
  onLoadSampleData: () => void;
  onClearAllData: () => void;
  authUserId?: string | null;
  authEmail?: string | null;
  authEmailVerified?: boolean;
  isCloudMode?: boolean;
  onSignOut?: () => Promise<AuthResult>;
  onMigrationComplete?: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  data,
  onUpdateProfile,
  onImportBackup,
  onLoadSampleData,
  onClearAllData,
  authUserId,
  authEmail,
  authEmailVerified,
  isCloudMode = false,
  onSignOut,
  onMigrationComplete,
}) => {
  const { profile } = data;
  const backupInputRef = useRef<HTMLInputElement>(null);
  const [newReason, setNewReason] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [permState, setPermState] = useState<ReminderPermissionState>(() =>
    getNotificationPermission()
  );
  const iosNonStandalone = isIosNonStandalone();

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const handleToggleReminder = async (nextEnabled: boolean) => {
    if (!nextEnabled) {
      onUpdateProfile({ reminderEnabled: false });
      flash('Daily reminders turned off.');
      return;
    }

    const currentPerm = getNotificationPermission();
    if (currentPerm === 'unsupported') {
      setPermState('unsupported');
      flash('Notifications are not supported in this browser.');
      return;
    }

    if (currentPerm !== 'granted') {
      const result = await requestReminderPermission();
      setPermState(result);
      if (result !== 'granted') {
        flash(
          result === 'denied'
            ? 'Notification permission denied in browser settings.'
            : 'Allow notifications to enable daily reminders.'
        );
        return;
      }
    }

    setPermState('granted');
    onUpdateProfile({ reminderEnabled: true });
    flash('Daily attendance reminders enabled!');
  };

  const handleTestReminder = async () => {
    const res = await showBrowserNotification(
      'BunkIQ · Test Reminder',
      'Reminders are working! You will get one gentle nudge on days with unmarked classes.',
      'bunkiq-test-reminder'
    );
    flash(res.ok ? 'Test notification sent!' : res.error || 'Could not send notification.');
  };

  const handleAddReason = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newReason.trim();
    if (!cleaned || profile.quickReasons.includes(cleaned)) return;
    onUpdateProfile({ quickReasons: [...profile.quickReasons, cleaned] });
    setNewReason('');
  };

  const handleRestoreFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AppData;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.subjects)) {
        flash('Invalid BunkIQ backup file.');
        return;
      }
      onImportBackup(parsed);
      flash(
        isCloudMode
          ? 'Saved to local backup (bunkiq_data_v1). Use Migration above to copy into cloud.'
          : 'Backup restored successfully!'
      );
    } catch {
      flash('Failed to read backup file.');
    }
  };

  return (
    <div className="space-y-6 animate-fade-up max-w-3xl mx-auto">
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-sm font-semibold shadow-lg">
          <CheckCircle2 className="w-4 h-4 text-teal-300 dark:text-white" />
          {toast}
        </div>
      )}

      <div className="space-y-1">
        <p className="type-overline text-teal-600 dark:text-teal-400">
          Preferences
        </p>
        <h1 className="type-h1 text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="type-body text-slate-500 dark:text-slate-400">
          Profile details for PDFs, target rules, and backups.
        </p>
      </div>

      {/* Account & Sign Out (shown when signed in via Supabase Auth) */}
      {authEmail && onSignOut && (
        <div className="surface-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-teal-500/15 border border-teal-500/25 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-teal-600 dark:text-teal-400" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                {authEmail}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {authEmailVerified ? 'Email verified · ' : 'Pending verification · '}
                Signing out keeps your local attendance data intact.
              </div>
            </div>
          </div>
          <button
            onClick={async () => {
              const res = await onSignOut();
              if (res.error) flash(res.error);
            }}
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-full bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 type-label font-bold shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      )}

      {/* Phase 3D: Explicit Local-to-Cloud Data Migration */}
      {authUserId && authEmail && onMigrationComplete && (
        <DataMigrationCard
          userId={authUserId}
          userEmail={authEmail}
          onMigrationComplete={onMigrationComplete}
        />
      )}

      {/* Personal Profile (shown on PDF headers) */}
      <div className="surface-card p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
          Personal Profile (Stamped on PDF Reports)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-500">Your Name</label>
            <input
              type="text"
              value={profile.studentName}
              onChange={(e) => onUpdateProfile({ studentName: e.target.value })}
              placeholder="e.g. Dheemanth"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-500">Roll / Student ID</label>
            <input
              type="text"
              value={profile.rollNumber}
              onChange={(e) => onUpdateProfile({ rollNumber: e.target.value })}
              placeholder="e.g. CS24-042"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-500">College / Institution</label>
            <input
              type="text"
              value={profile.institution}
              onChange={(e) => onUpdateProfile({ institution: e.target.value })}
              placeholder="e.g. ABC Institute of Technology"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-500">Current Semester</label>
            <input
              type="text"
              value={profile.semester}
              onChange={(e) => onUpdateProfile({ semester: e.target.value })}
              placeholder="e.g. Semester 5"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Attendance Rules & Theme */}
      <div className="surface-card p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
          Attendance Rules & Appearance
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-500">Default Target %</label>
            <input
              type="number"
              min={1}
              max={100}
              value={profile.defaultTargetPercent}
              onChange={(e) =>
                onUpdateProfile({
                  defaultTargetPercent: Math.min(100, Math.max(1, Number(e.target.value) || 75)),
                })
              }
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono font-bold"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-500">Semester Start</label>
            <input
              type="date"
              value={profile.semesterStart}
              onChange={(e) => onUpdateProfile({ semesterStart: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-500">Semester End</label>
            <input
              type="date"
              value={profile.semesterEnd}
              onChange={(e) => onUpdateProfile({ semesterEnd: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm tabular-nums"
            />
          </div>
        </div>

        <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 cursor-pointer">
          <input
            type="checkbox"
            checked={profile.excusedCountsAsPresent}
            onChange={(e) => onUpdateProfile({ excusedCountsAsPresent: e.target.checked })}
            className="w-4 h-4 mt-0.5 accent-teal-600 rounded"
          />
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              Count OD / Medical Leave (Excused) as Present
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              When disabled, excused classes are excluded from total held classes instead.
            </div>
          </div>
        </label>

        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-500">Theme</label>
          <div className="flex gap-2">
            {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => onUpdateProfile({ theme: mode })}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold capitalize border transition-colors cursor-pointer ${
                  profile.theme === mode
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                {mode === 'light' && <Sun className="w-3.5 h-3.5" />}
                {mode === 'dark' && <Moon className="w-3.5 h-3.5" />}
                {mode}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Absence Reasons */}
      <div className="surface-card p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
          Quick Absence Reason Chips
        </h2>
        <div className="flex flex-wrap gap-2">
          {profile.quickReasons.map((r) => (
            <span
              key={r}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-semibold"
            >
              {r}
              <button
                onClick={() =>
                  onUpdateProfile({
                    quickReasons: profile.quickReasons.filter((x) => x !== r),
                  })
                }
                className="hover:text-rose-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
        <form onSubmit={handleAddReason} className="flex gap-2 pt-1">
          <input
            type="text"
            value={newReason}
            onChange={(e) => setNewReason(e.target.value)}
            placeholder="Add custom quick reason..."
            className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </form>
      </div>

      {/* Attendance Reminders */}
      <div className="surface-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/25 flex items-center justify-center shrink-0">
              {profile.reminderEnabled && permState === 'granted' ? (
                <Bell className="w-5 h-5 text-amber-500" />
              ) : (
                <BellOff className="w-5 h-5 text-slate-400" />
              )}
            </div>
            <div className="space-y-0.5">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Daily Attendance Reminders
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Permission is requested only when you turn reminders on. Sent at most once per day.
              </p>
            </div>
          </div>

          <span
            className={`self-start sm:self-center px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
              permState === 'granted'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : permState === 'denied'
                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                : 'bg-slate-100 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300'
            }`}
          >
            {permState === 'granted'
              ? 'Permission Granted'
              : permState === 'denied'
              ? 'Blocked in Browser'
              : permState === 'unsupported'
              ? 'Unsupported'
              : 'Not Requested'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="flex-1 flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 cursor-pointer min-h-[52px]">
            <span className="text-sm font-bold text-slate-900 dark:text-white">
              Enable daily reminder
            </span>
            <input
              type="checkbox"
              checked={Boolean(profile.reminderEnabled && permState === 'granted')}
              disabled={permState === 'unsupported'}
              onChange={(e) => void handleToggleReminder(e.target.checked)}
              className="w-5 h-5 accent-teal-600 rounded"
            />
          </label>

          <div className="flex items-center gap-2">
            <input
              type="time"
              aria-label="Reminder time"
              value={profile.reminderTime || '18:00'}
              onChange={(e) => onUpdateProfile({ reminderTime: e.target.value })}
              className="h-[52px] px-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono font-bold tabular-nums"
            />
            <button
              type="button"
              disabled={permState !== 'granted'}
              onClick={() => void handleTestReminder()}
              className="h-[52px] px-4 rounded-2xl bg-slate-900 dark:bg-teal-600 disabled:opacity-40 text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              Test
            </button>
          </div>
        </div>

        {iosNonStandalone && (
          <div className="rounded-2xl p-3 bg-sky-500/10 border border-sky-500/20 text-[11px] text-sky-800 dark:text-sky-200 leading-relaxed">
            On iPhone/iPad Safari, web notifications require adding BunkIQ to your Home Screen first
            (<strong>Share → Add to Home Screen</strong>) on iOS 16.4+.
          </div>
        )}

        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Note: Browser reminders trigger automatically while BunkIQ is open in a tab or running in
          the background. Guaranteed scheduled alerts when the app/browser is completely closed
          require native mobile packaging or a server push service.
        </p>
      </div>

      {/* Convert to Mobile App Info Card (Glass Accent) */}
      <div className="rounded-3xl bg-gradient-to-br from-teal-500/14 via-white/70 to-emerald-500/10 dark:from-teal-500/15 dark:via-[#111927]/70 dark:to-emerald-500/10 backdrop-blur-xl border border-teal-400/35 dark:border-teal-400/20 p-6 flex items-start gap-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_12px_32px_-16px_rgba(13,148,136,0.22)]">
        <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
          <Smartphone className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-extrabold text-teal-900 dark:text-teal-200">
            Ready to use as a Mobile App (PWA & Capacitor-Ready)
          </h3>
          <p className="text-xs text-teal-800/80 dark:text-teal-200/75 leading-relaxed">
            BunkIQ includes a web app manifest and offline service worker. On Android Chrome tap{' '}
            <strong>Install App / Add to Home screen</strong>; on iPhone Safari tap{' '}
            <strong>Share → Add to Home Screen</strong>. Because the production build outputs clean
            static files to <code>dist/</code>, you can also wrap it into a native Android APK or
            iOS app with <strong>Capacitor</strong> anytime.
          </p>
        </div>
      </div>

      {/* Backup & Restore */}
      <div className="surface-card p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Backup, Restore & Data
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All data lives privately on your device. Export JSON backups anytime to sync across devices.
          </p>
        </div>

        <input
          ref={backupInputRef}
          type="file"
          accept=".json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleRestoreFile(file);
            e.target.value = '';
          }}
          className="hidden"
        />

        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={() => {
              exportBackupJSON(data);
              flash('Backup downloaded!');
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Backup (JSON)
          </button>
          <button
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Restore Backup
          </button>
          <button
            onClick={() => {
              const msg = isCloudMode
                ? 'Add a sample 5-subject timetable into your cloud account?'
                : 'Load a sample 5-subject timetable with 21 days of attendance? This replaces current data.';
              if (confirm(msg)) {
                onLoadSampleData();
                flash(isCloudMode ? 'Sample timetable queued for cloud sync.' : 'Sample data loaded!');
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-xs font-bold cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Load Sample Data
          </button>
          <button
            disabled={isCloudMode}
            title={
              isCloudMode
                ? 'Disabled in cloud mode to protect synced records and local backups.'
                : 'Erase all local BunkIQ data'
            }
            onClick={() => {
              if (isCloudMode) {
                flash('Reset All Data is disabled in cloud mode to protect your records.');
                return;
              }
              if (confirm('Permanently erase ALL BunkIQ subjects, timetable, and attendance records?')) {
                onClearAllData();
                flash('All data cleared.');
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 disabled:opacity-45 disabled:cursor-not-allowed text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Reset All Data
          </button>
        </div>
      </div>
    </div>
  );
};
