import React from 'react';
import {
  BookOpen,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Download,
  FileText,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';
import { AppView } from '../types';

interface LayoutProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  overallPercent: number;
  overallHasData: boolean;
  targetPercent: number;
  unmarkedCount: number;
  atRiskCount: number;
  studentName: string;
  isDark: boolean;
  onToggleTheme: () => void;
  canInstallPWA: boolean;
  onInstallPWA: () => void;
  children: React.ReactNode;
}

const PRIMARY_NAV: Array<{
  id: AppView;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'today', label: 'Today', shortLabel: 'Today', icon: CheckCircle2 },
  { id: 'timetable', label: 'Timetable', shortLabel: 'Schedule', icon: CalendarRange },
  { id: 'subjects', label: 'Subjects', shortLabel: 'Subjects', icon: BookOpen },
  { id: 'calendar', label: 'Calendar', shortLabel: 'Calendar', icon: CalendarDays },
  { id: 'reports', label: 'PDF Reports', shortLabel: 'Reports', icon: FileText },
];

export const Layout: React.FC<LayoutProps> = ({
  activeView,
  onSelectView,
  overallPercent,
  overallHasData,
  targetPercent,
  unmarkedCount,
  atRiskCount,
  studentName,
  isDark,
  onToggleTheme,
  canInstallPWA,
  onInstallPWA,
  children,
}) => {
  const statusDot = !overallHasData
    ? 'bg-slate-300 dark:bg-slate-600'
    : overallPercent >= targetPercent + 5
    ? 'bg-emerald-500'
    : overallPercent >= targetPercent
    ? 'bg-amber-500'
    : 'bg-rose-500';

  const initials = (studentName || 'Me')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className="relative min-h-screen flex flex-col md:flex-row">
      {/* =========================================
          TIER 0: Ambient Light Mesh Background
          ========================================= */}
      <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none no-print" aria-hidden="true">
        {/* Subtle 24px (3x8pt) architectural dot matrix */}
        <div className="absolute inset-0 ambient-grid opacity-60" />

        {/* Top-left Teal ambient light */}
        <div className="ambient-orb-1 absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-teal-400/24 dark:bg-teal-500/18 blur-[110px]" />

        {/* Top-right Sky / Indigo ambient light */}
        <div className="ambient-orb-2 absolute -top-24 right-[-100px] w-[440px] h-[440px] rounded-full bg-sky-400/20 dark:bg-indigo-500/18 blur-[120px]" />

        {/* Bottom-right Emerald ambient wash */}
        <div className="ambient-orb-1 absolute -bottom-40 right-1/4 w-[520px] h-[380px] rounded-full bg-emerald-400/18 dark:bg-emerald-500/12 blur-[130px]" />

        {/* Soft warm accent hint (subtle human warmth) */}
        <div className="ambient-orb-2 absolute bottom-12 -left-32 w-[360px] h-[360px] rounded-full bg-amber-300/14 dark:bg-teal-700/14 blur-[120px]" />
      </div>

      {/* =========================================
          TIER 1: Glass Desktop Sidebar (256px = 32*8)
          ========================================= */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:fixed md:inset-y-0 p-4 z-30 no-print">
        <div className="flex-1 flex flex-col rounded-3xl glass-shell border overflow-hidden">
          {/* Brand Header (24px pad) */}
          <div className="p-6 pb-4 flex items-center justify-between">
            <button
              onClick={() => onSelectView('today')}
              className="flex items-center gap-2 cursor-pointer group"
            >
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center shadow-[0_6px_16px_-4px_rgba(13,148,136,0.45)] ring-1 ring-white/40 group-hover:scale-105 transition-transform">
                <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none">
                  <circle cx="16" cy="16" r="10.5" stroke="rgba(255,255,255,0.28)" strokeWidth="3" />
                  <path d="M16 5.5 A10.5 10.5 0 1 1 7.2 21.8" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
                  <path d="M11.5 16.2L14.6 19.3L21 12.6" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <span className="type-h2 font-extrabold tracking-tight text-slate-900 dark:text-white">
                Bunk<span className="text-teal-600 dark:text-teal-400">IQ</span>
              </span>
            </button>
            <button
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="w-8 h-8 rounded-full glass-well flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          {/* Primary Nav (8px rhythm) */}
          <nav className="flex-1 px-4 py-2 space-y-2 overflow-y-auto">
            <div className="type-overline text-slate-400 dark:text-slate-500 px-3 pb-1">
              Workspace
            </div>
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              const badge =
                item.id === 'today' && unmarkedCount > 0
                  ? { count: unmarkedCount, cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' }
                  : item.id === 'subjects' && atRiskCount > 0
                  ? { count: atRiskCount, cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300' }
                  : null;

              return (
                <button
                  key={item.id}
                  onClick={() => onSelectView(item.id)}
                  className={`w-full h-10 flex items-center justify-between px-4 rounded-2xl type-body font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-slate-900/95 text-white dark:bg-teal-500/20 dark:text-teal-200 dark:ring-1 dark:ring-teal-400/25 shadow-[0_6px_16px_-6px_rgba(15,23,42,0.35)]'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  {badge && (
                    <span
                      className={`px-2 py-0.5 type-micro font-bold rounded-full ${
                        active && !isDark ? 'bg-white/20 text-white' : badge.cls
                      }`}
                    >
                      {badge.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Bottom Profile & Settings Footer */}
          <div className="p-4 space-y-2 border-t border-slate-200/50 dark:border-white/[0.06]">
            {canInstallPWA && (
              <button
                onClick={onInstallPWA}
                className="w-full h-10 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:opacity-95 text-white type-label font-bold shadow-[0_8px_20px_-8px_rgba(13,148,136,0.5)] cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Install App
              </button>
            )}
            <button
              onClick={() => onSelectView('settings')}
              className={`w-full flex items-center justify-between p-2 rounded-2xl transition-all cursor-pointer ${
                activeView === 'settings'
                  ? 'glass-well ring-1 ring-teal-500/30'
                  : 'hover:bg-white/55 dark:hover:bg-white/[0.05]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-teal-500/20 to-emerald-500/20 border border-teal-500/25 text-teal-700 dark:text-teal-300 flex items-center justify-center type-label font-extrabold shrink-0">
                  {initials}
                </div>
                <div className="text-left min-w-0">
                  <div className="type-label font-bold text-slate-900 dark:text-white truncate">
                    {studentName || 'Personal'}
                  </div>
                  <div className="flex items-center gap-1.5 type-micro text-slate-500 dark:text-slate-400">
                    <span className={`w-1.5 h-1.5 rounded-full ${statusDot}`} />
                    {overallHasData ? `${overallPercent.toFixed(1)}%` : 'Settings'}
                  </div>
                </div>
              </div>
              <Settings className="w-4 h-4 text-slate-400 mr-1 shrink-0" />
            </button>
          </div>
        </div>
      </aside>

      {/* =========================================
          TIER 1: Mobile Glass Top Bar (56px / 7*8)
          ========================================= */}
      <header className="md:hidden sticky top-0 z-30 glass-shell border-b px-4 h-16 flex items-center justify-between no-print">
        <button
          onClick={() => onSelectView('today')}
          className="flex items-center gap-2 cursor-pointer"
        >
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center shadow-sm">
            <svg viewBox="0 0 32 32" className="w-4 h-4" fill="none">
              <circle cx="16" cy="16" r="10.5" stroke="rgba(255,255,255,0.28)" strokeWidth="3" />
              <path d="M16 5.5 A10.5 10.5 0 1 1 7.2 21.8" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
              <path d="M11.5 16.2L14.6 19.3L21 12.6" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <span className="type-h3 font-extrabold text-slate-900 dark:text-white">
            Bunk<span className="text-teal-600 dark:text-teal-400">IQ</span>
          </span>
        </button>

        <div className="flex items-center gap-2">
          {canInstallPWA && (
            <button
              onClick={onInstallPWA}
              className="w-8 h-8 rounded-full bg-teal-600 text-white flex items-center justify-center cursor-pointer"
              aria-label="Install app"
            >
              <Download className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="w-8 h-8 rounded-full glass-well flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            onClick={() => onSelectView('settings')}
            aria-label="Settings"
            className={`w-8 h-8 rounded-full flex items-center justify-center type-label font-extrabold cursor-pointer transition-colors ${
              activeView === 'settings'
                ? 'bg-slate-900 text-white dark:bg-teal-600'
                : 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/20'
            }`}
          >
            {activeView === 'settings' ? <Settings className="w-4 h-4" /> : initials}
          </button>
        </div>
      </header>

      {/* Main Content Stage (8-point padding & 896px clean reading width) */}
      <main className="flex-1 md:ml-64 min-h-screen pb-28 md:pb-12">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </div>
      </main>

      {/* =========================================
          TIER 1: Floating Glass Mobile Dock
          ========================================= */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 px-4 pb-safe pt-2 pointer-events-none no-print">
        <div className="pointer-events-auto mx-auto max-w-md glass-shell border rounded-3xl p-2">
          <div className="grid grid-cols-5 gap-1">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              const hasDot =
                (item.id === 'today' && unmarkedCount > 0) ||
                (item.id === 'subjects' && atRiskCount > 0);
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectView(item.id)}
                  className={`relative h-12 flex flex-col items-center justify-center rounded-2xl type-micro font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-teal-500/25 dark:text-teal-200 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <div className="relative">
                    <Icon className="w-4 h-4" />
                    {hasDot && !active && (
                      <span
                        className={`absolute -top-0.5 -right-1 w-2 h-2 rounded-full ${
                          item.id === 'subjects' ? 'bg-rose-500' : 'bg-amber-500'
                        }`}
                      />
                    )}
                  </div>
                  <span className="mt-1">{item.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>
    </div>
  );
};
