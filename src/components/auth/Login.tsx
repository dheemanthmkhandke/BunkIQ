import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { isValidEmail } from '../../services/authService';
import type { AuthResult } from '../../services/authService';
import type { Session, User } from '@supabase/supabase-js';
import { AuthAlert, AuthShell, authInputClass, authPrimaryButtonClass } from './AuthShell';

interface LoginProps {
  onSignIn: (
    email: string,
    password: string
  ) => Promise<AuthResult<{ user: User; session: Session }>>;
  onSwitchToRegister: () => void;
  onSwitchToForgot: () => void;
  externalError?: string | null;
}

export const Login: React.FC<LoginProps> = ({
  onSignIn,
  onSwitchToRegister,
  onSwitchToForgot,
  externalError,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const errorMessage = localError || externalError;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!isValidEmail(email)) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    const res = await onSignIn(email, password);
    setSubmitting(false);

    if (res.error) {
      setLocalError(res.error);
    }
  };

  return (
    <AuthShell
      overline="Personal Attendance Vault"
      title="Welcome back"
      subtitle="Sign in to access your BunkIQ workspace."
      footer={
        <span>
          New to BunkIQ?{' '}
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="text-teal-400 hover:text-teal-300 font-semibold cursor-pointer"
          >
            Create an account
          </button>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {errorMessage && <AuthAlert variant="error" message={errorMessage} />}

        <div className="space-y-1.5">
          <label htmlFor="login-email" className="type-label text-slate-300 block">
            Email Address
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-email"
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
          <div className="flex items-center justify-between">
            <label htmlFor="login-password" className="type-label text-slate-300">
              Password
            </label>
            <button
              type="button"
              onClick={onSwitchToForgot}
              className="type-micro text-teal-400 hover:text-teal-300 font-semibold cursor-pointer"
            >
              Forgot password?
            </button>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="Enter your password"
              className={`${authInputClass} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-200 transition-colors cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="pt-2">
          <button type="submit" disabled={submitting} className={authPrimaryButtonClass}>
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Signing in...
              </>
            ) : (
              <>
                Sign In
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </AuthShell>
  );
};
