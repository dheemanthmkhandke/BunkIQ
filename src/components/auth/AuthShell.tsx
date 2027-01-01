import React from 'react';
import { ShieldCheck } from 'lucide-react';

interface AuthShellProps {
  overline: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const AuthShell: React.FC<AuthShellProps> = ({
  overline,
  title,
  subtitle,
  children,
  footer,
}) => {
  return (
    <div className="relative min-h-[100dvh] w-full flex flex-col items-center justify-center px-4 py-6 sm:py-12 bg-[#060911] text-slate-100 overflow-x-hidden">
      {/* Ambient Light Mesh Backdrop */}
      <div className="fixed inset-0 pointer-events-none" aria-hidden="true">
        <div
          className="absolute inset-0 opacity-45"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
        <div className="ambient-orb-1 absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-teal-500/20 blur-[120px]" />
        <div className="ambient-orb-2 absolute -top-24 -right-24 w-[440px] h-[440px] rounded-full bg-sky-500/16 blur-[130px]" />
        <div className="ambient-orb-1 absolute -bottom-32 left-1/3 w-[520px] h-[380px] rounded-full bg-emerald-500/14 blur-[130px]" />
      </div>

      {/* Main Column */}
      <div className="relative z-10 w-full max-w-[440px] space-y-6 animate-fade-up">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-teal-400 to-emerald-600 flex items-center justify-center shadow-[0_12px_32px_-8px_rgba(20,184,166,0.55)] ring-1 ring-white/30">
            <svg viewBox="0 0 32 32" className="w-7 h-7" fill="none">
              <circle cx="16" cy="16" r="10.5" stroke="rgba(255,255,255,0.3)" strokeWidth="3" />
              <path d="M16 5.5 A10.5 10.5 0 1 1 7.2 21.8" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
              <path d="M11.5 16.2L14.6 19.3L21 12.6" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div>
            <span className="text-2xl font-extrabold tracking-tight text-white">
              Bunk<span className="text-teal-400">IQ</span>
            </span>
            <p className="type-overline text-teal-300/80 mt-1">{overline}</p>
          </div>
        </div>

        {/* Frosted Dark Glass Card */}
        <div
          className="relative rounded-3xl p-6 sm:p-8 border border-white/[0.11]"
          style={{
            background:
              'linear-gradient(145deg, rgba(20, 29, 46, 0.78) 0%, rgba(11, 17, 29, 0.74) 100%)',
            backdropFilter: 'blur(28px) saturate(160%)',
            WebkitBackdropFilter: 'blur(28px) saturate(160%)',
            boxShadow:
              'inset 0 1px 0 rgba(255,255,255,0.14), 0 28px 64px -20px rgba(0,0,0,0.75), 0 0 80px -30px rgba(20,184,166,0.28)',
          }}
        >
          <div className="mb-6 space-y-1">
            <h1 className="type-h2 text-white font-extrabold tracking-tight">{title}</h1>
            <p className="type-body text-slate-400">{subtitle}</p>
          </div>

          {children}
        </div>

        {/* Optional Secondary Footer Links */}
        {footer && <div className="text-center type-body text-slate-400">{footer}</div>}

        {/* Subtle Privacy Footnote */}
        <div className="flex items-center justify-center gap-2 type-micro text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-teal-500/80" />
          <span>Secured by Supabase Auth · Local records stay intact</span>
        </div>
      </div>
    </div>
  );
};

export const AuthAlert: React.FC<{ variant: 'error' | 'success'; message: string }> = ({
  variant,
  message,
}) => (
  <div
    role="alert"
    className={`rounded-2xl px-4 py-3 text-xs font-medium leading-relaxed border animate-fade-up ${
      variant === 'error'
        ? 'bg-rose-500/12 border-rose-400/30 text-rose-200'
        : 'bg-emerald-500/12 border-emerald-400/30 text-emerald-200'
    }`}
  >
    {message}
  </div>
);

export const authInputClass =
  'w-full h-11 rounded-2xl bg-white/[0.05] border border-white/[0.11] pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-400/70 focus:ring-2 focus:ring-teal-500/25 transition-all';

export const authPrimaryButtonClass =
  'w-full h-11 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 disabled:opacity-55 disabled:cursor-not-allowed text-slate-950 text-sm font-bold shadow-[0_10px_28px_-10px_rgba(20,184,166,0.6)] transition-all flex items-center justify-center gap-2 cursor-pointer';
