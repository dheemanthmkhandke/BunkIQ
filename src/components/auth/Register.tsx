import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import {
  getPasswordStrength,
  isValidEmail,
  type AuthResult,
  type RegisterPayload,
  type RegisterResponse,
} from '../../services/authService';
import { AuthAlert, AuthShell, authInputClass, authPrimaryButtonClass } from './AuthShell';

interface RegisterProps {
  onSignUp: (payload: RegisterPayload) => Promise<AuthResult<RegisterResponse>>;
  onSwitchToLogin: () => void;
}

export const Register: React.FC<RegisterProps> = ({ onSignUp, onSwitchToLogin }) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(true);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (fullName.trim().length < 2) {
      setLocalError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!isValidEmail(email)) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setLocalError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    const res = await onSignUp({ fullName, email, password });
    setSubmitting(false);

    if (res.error) {
      setLocalError(res.error);
      return;
    }

    setRegisteredEmail(email.trim().toLowerCase());
    setNeedsVerification(res.data?.requiresEmailVerification ?? true);
  };

  if (registeredEmail) {
    return (
      <AuthShell
        overline="Registration Complete"
        title={needsVerification ? 'Verify your email' : 'Account created'}
        subtitle={
          needsVerification
            ? 'We sent a confirmation link to activate your account.'
            : 'Your BunkIQ account is ready to use.'
        }
      >
        <div className="space-y-5 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-emerald-400" />
          </div>

          <div className="space-y-2">
            <p className="type-body text-slate-300">
              {needsVerification ? (
                <>
                  Check your inbox at{' '}
                  <span className="font-semibold text-white">{registeredEmail}</span> and click the
                  verification link before signing in.
                </>
              ) : (
                <>Welcome aboard, <span className="font-semibold text-white">{fullName.trim()}</span>!</>
              )}
            </p>
            {needsVerification && (
              <p className="type-micro text-slate-500">
                Don’t see it? Check your spam or promotions folder.
              </p>
            )}
          </div>

          <button type="button" onClick={onSwitchToLogin} className={authPrimaryButtonClass}>
            Back to Sign In
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      overline="Create Account"
      title="Get started with BunkIQ"
      subtitle="Set up your personal attendance account."
      footer={
        <span>
          Already have an account?{' '}
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="text-teal-400 hover:text-teal-300 font-semibold cursor-pointer"
          >
            Sign in
          </button>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {localError && <AuthAlert variant="error" message={localError} />}

        <div className="space-y-1.5">
          <label htmlFor="reg-name" className="type-label text-slate-300 block">
            Full Name
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              required
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="Your full name"
              className={authInputClass}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reg-email" className="type-label text-slate-300 block">
            Email Address
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="you@example.com"
              className={authInputClass}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reg-password" className="type-label text-slate-300 block">
            Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-password"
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

          {/* Password Strength Indicator */}
          {password && (
            <div className="space-y-2 pt-1 animate-fade-up">
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4].map((seg) => (
                  <div
                    key={seg}
                    className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                      strength.score >= seg ? strength.colorClass : 'bg-white/[0.08]'
                    }`}
                  />
                ))}
                <span className="type-micro text-slate-300 font-semibold ml-1 w-14 text-right">
                  {strength.label}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 type-micro">
                {[
                  { ok: strength.checks.minLength, text: '8+ characters' },
                  { ok: strength.checks.hasUpper && strength.checks.hasLower, text: 'Upper & lowercase' },
                  { ok: strength.checks.hasNumber, text: 'At least 1 number' },
                  { ok: strength.checks.hasSymbol, text: 'Special symbol' },
                ].map((c) => (
                  <div
                    key={c.text}
                    className={`flex items-center gap-1.5 ${
                      c.ok ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    <Check className={`w-3 h-3 ${c.ok ? 'opacity-100' : 'opacity-30'}`} />
                    <span>{c.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reg-confirm" className="type-label text-slate-300 block">
            Confirm Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-confirm"
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="Re-enter password"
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
          {confirmPassword && confirmPassword !== password && (
            <p className="type-micro text-rose-400">Passwords do not match.</p>
          )}
        </div>

        <div className="pt-2">
          <button type="submit" disabled={submitting} className={authPrimaryButtonClass}>
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Creating account...
              </>
            ) : (
              <>
                Create Account
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </AuthShell>
  );
};
