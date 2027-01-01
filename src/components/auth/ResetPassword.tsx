import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { getPasswordStrength, type AuthResult } from '../../services/authService';
import { AuthAlert, AuthShell, authInputClass, authPrimaryButtonClass } from './AuthShell';

interface ResetPasswordProps {
  onUpdatePassword: (newPassword: string) => Promise<AuthResult<User>>;
  onDone: () => void;
}

export const ResetPassword: React.FC<ResetPasswordProps> = ({ onUpdatePassword, onDone }) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (password.length < 8) {
      setLocalError('New password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    const res = await onUpdatePassword(password);
    setSubmitting(false);

    if (res.error) {
      setLocalError(res.error);
      return;
    }

    setUpdated(true);
  };

  if (updated) {
    return (
      <AuthShell
        overline="Password Updated"
        title="You’re all set"
        subtitle="Your password has been changed successfully."
      >
        <div className="space-y-5 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-emerald-400" />
          </div>
          <p className="type-body text-slate-300">
            Continue to your BunkIQ dashboard with your updated credentials.
          </p>
          <button type="button" onClick={onDone} className={authPrimaryButtonClass}>
            Open Dashboard
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      overline="Password Recovery"
      title="Set a new password"
      subtitle="Choose a strong password for your BunkIQ account."
      footer={
        <button
          type="button"
          onClick={onDone}
          className="text-slate-400 hover:text-white font-semibold cursor-pointer"
        >
          Cancel and return
        </button>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {localError && <AuthAlert variant="error" message={localError} />}

        <div className="space-y-1.5">
          <label htmlFor="reset-password" className="type-label text-slate-300 block">
            New Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reset-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="At least 8 characters"
              className={`${authInputClass} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-200 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {password && (
            <div className="flex items-center gap-1.5 pt-1">
              {[1, 2, 3, 4].map((seg) => (
                <div
                  key={seg}
                  className={`h-1.5 flex-1 rounded-full transition-all ${
                    strength.score >= seg ? strength.colorClass : 'bg-white/[0.08]'
                  }`}
                />
              ))}
              <span className="type-micro text-slate-300 font-semibold ml-1 w-14 text-right">
                {strength.label}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reset-confirm" className="type-label text-slate-300 block">
            Confirm New Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reset-confirm"
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="Re-enter new password"
              className={`${authInputClass} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-200 cursor-pointer"
            >
              {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="pt-2">
          <button type="submit" disabled={submitting} className={authPrimaryButtonClass}>
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Updating password...
              </>
            ) : (
              <>
                Update Password
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </AuthShell>
  );
};
