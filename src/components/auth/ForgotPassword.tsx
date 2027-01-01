import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Mail, Send } from 'lucide-react';
import { isValidEmail, type AuthResult } from '../../services/authService';
import { AuthAlert, AuthShell, authInputClass, authPrimaryButtonClass } from './AuthShell';

interface ForgotPasswordProps {
  onSendRecovery: (email: string) => Promise<AuthResult>;
  onSwitchToLogin: () => void;
}

export const ForgotPassword: React.FC<ForgotPasswordProps> = ({
  onSendRecovery,
  onSwitchToLogin,
}) => {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!isValidEmail(email)) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    const res = await onSendRecovery(email);
    setSubmitting(false);

    if (res.error) {
      setLocalError(res.error);
      return;
    }

    setSentTo(email.trim().toLowerCase());
  };

  if (sentTo) {
    return (
      <AuthShell
        overline="Recovery Email Sent"
        title="Check your inbox"
        subtitle="Follow the link to choose a new password."
      >
        <div className="space-y-5 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-teal-500/15 border border-teal-400/30 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-teal-400" />
          </div>
          <p className="type-body text-slate-300">
            If an account exists for <span className="font-semibold text-white">{sentTo}</span>, a
            password reset link has been sent.
          </p>
          <p className="type-micro text-slate-500">
            Open the link on this device to finish resetting your password.
          </p>
          <button type="button" onClick={onSwitchToLogin} className={authPrimaryButtonClass}>
            <ArrowLeft className="w-4 h-4" />
            Back to Sign In
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      overline="Account Recovery"
      title="Forgot your password?"
      subtitle="Enter your email and we’ll send a reset link."
      footer={
        <button
          type="button"
          onClick={onSwitchToLogin}
          className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white font-semibold cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to sign in
        </button>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {localError && <AuthAlert variant="error" message={localError} />}

        <div className="space-y-1.5">
          <label htmlFor="forgot-email" className="type-label text-slate-300 block">
            Email Address
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="forgot-email"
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

        <div className="pt-2">
          <button type="submit" disabled={submitting} className={authPrimaryButtonClass}>
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Sending reset link...
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                Send Recovery Email
              </>
            )}
          </button>
        </div>
      </form>
    </AuthShell>
  );
};
