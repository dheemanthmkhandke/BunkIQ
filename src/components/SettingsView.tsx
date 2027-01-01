import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Moon,
  Plus,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AppData, ThemeMode, UserProfile } from '../types';
import { exportBackupJSON } from '../utils/storage';

interface SettingsViewProps {
  data: AppData;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onImportBackup: (data: AppData) => void;
  onLoadSampleData: () => void;
  onClearAllData: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  data,
  onUpdateProfile,
  onImportBackup,
  onLoadSampleData,
  onClearAllData,
}) => {
  const { profile } = data;
  const backupInputRef = useRef<HTMLInputElement>(null);
  const [newReason, setNewReason] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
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
      flash('Backup restored successfully!');
    } catch {
      flash('Failed to read backup file.');
    }
  };

  return (
    <div className="space-y-6 animate-fade-up max-w-3xl">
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
              if (confirm('Load a sample 5-subject timetable with 21 days of attendance? This replaces current data.')) {
                onLoadSampleData();
                flash('Sample data loaded!');
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-xs font-bold cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Load Sample Data
          </button>
          <button
            onClick={() => {
              if (confirm('Permanently erase ALL BunkIQ subjects, timetable, and attendance records?')) {
                onClearAllData();
                flash('All data cleared.');
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Reset All Data
          </button>
        </div>
      </div>
    </div>
  );
};
