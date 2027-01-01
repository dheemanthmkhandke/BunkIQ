import type { AuthChangeEvent, AuthError, Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, requireSupabase, supabase } from '../lib/supabase';

export interface AuthResult<T = void> {
  data?: T;
  error: string | null;
}

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
}

export interface RegisterResponse {
  user: User | null;
  session: Session | null;
  requiresEmailVerification: boolean;
}

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too weak' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  colorClass: string;
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
  };
}

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function getPasswordStrength(password: string): PasswordStrength {
  const checks = {
    minLength: password.length >= 8,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };

  if (!password) {
    return { score: 0, label: 'Too weak', colorClass: 'bg-slate-600', checks };
  }

  let points = 0;
  if (checks.minLength) points++;
  if (checks.hasUpper && checks.hasLower) points++;
  if (checks.hasNumber) points++;
  if (checks.hasSymbol) points++;
  if (password.length >= 12 && points >= 3) points = 4;

  const score = Math.min(4, Math.max(password.length < 6 ? 0 : 1, points)) as 0 | 1 | 2 | 3 | 4;

  const map: Record<0 | 1 | 2 | 3 | 4, { label: PasswordStrength['label']; colorClass: string }> = {
    0: { label: 'Too weak', colorClass: 'bg-rose-500' },
    1: { label: 'Weak', colorClass: 'bg-rose-500' },
    2: { label: 'Fair', colorClass: 'bg-amber-500' },
    3: { label: 'Good', colorClass: 'bg-teal-400' },
    4: { label: 'Strong', colorClass: 'bg-emerald-400' },
  };

  return { score, ...map[score], checks };
}

export function mapAuthError(err: unknown): string {
  if (!err) return 'Something went wrong. Please try again.';

  const authErr =
    typeof err === 'string'
      ? { message: err }
      : (err as Partial<AuthError> & { message?: string; status?: number });
  const msg = (authErr.message || '').toLowerCase();

  if (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('fetch failed') ||
    msg.includes('timeout')
  ) {
    return 'Unable to reach the authentication server. Check your internet connection and try again.';
  }
  if (msg.includes('invalid login credentials') || msg.includes('invalid email or password')) {
    return 'Incorrect email or password. Please double-check and try again.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Please verify your email address before signing in. Check your inbox (and spam folder).';
  }
  if (msg.includes('user already registered') || msg.includes('already exists')) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (msg.includes('signup is disabled') || msg.includes('signups not allowed')) {
    return 'New registrations are currently disabled for this BunkIQ instance.';
  }
  if (msg.includes('password should be at least') || msg.includes('weak password')) {
    return 'Password is too weak. Use at least 8 characters with uppercase, lowercase, numbers, or symbols.';
  }
  if (msg.includes('rate limit') || msg.includes('too many requests') || authErr.status === 429) {
    return 'Too many attempts. Please wait a minute before trying again.';
  }
  if (msg.includes('expired') || msg.includes('invalid token') || msg.includes('otp')) {
    return 'This verification or reset link has expired or is invalid. Request a new one.';
  }
  if (msg.includes('same password') || msg.includes('different from the old')) {
    return 'Your new password must be different from your current password.';
  }

  return authErr.message || 'Authentication failed. Please try again.';
}

function getRedirectOrigin(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.location.origin;
}

export async function getCurrentSession(): Promise<AuthResult<Session | null>> {
  if (!isSupabaseConfigured || !supabase) {
    return { data: null, error: null };
  }
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) return { data: null, error: mapAuthError(error) };
    return { data: data.session, error: null };
  } catch (err) {
    return { data: null, error: mapAuthError(err) };
  }
}

export function subscribeToAuthChanges(
  callback: (event: AuthChangeEvent, session: Session | null) => void
): () => void {
  if (!isSupabaseConfigured || !supabase) return () => undefined;
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return () => {
    data.subscription.unsubscribe();
  };
}

export async function signUpWithEmail(payload: RegisterPayload): Promise<AuthResult<RegisterResponse>> {
  const fullName = payload.fullName.trim();
  const email = payload.email.trim().toLowerCase();
  const password = payload.password;

  if (!fullName || fullName.length < 2) {
    return { error: 'Please enter your full name (at least 2 characters).' };
  }
  if (!isValidEmail(email)) {
    return { error: 'Please enter a valid email address.' };
  }
  if (password.length < 8) {
    return { error: 'Password must be at least 8 characters long.' };
  }

  try {
    const client = requireSupabase();
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        // Passed as display metadata; handle_new_user() trigger populates profiles.student_name.
        data: { full_name: fullName },
        emailRedirectTo: getRedirectOrigin(),
      },
    });

    if (error) return { error: mapAuthError(error) };

    // Supabase returns an empty identities array when email enumeration protection hides duplicates.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return { error: 'An account with this email already exists. Try signing in instead.' };
    }

    return {
      data: {
        user: data.user,
        session: data.session,
        requiresEmailVerification: Boolean(data.user && !data.session),
      },
      error: null,
    };
  } catch (err) {
    return { error: mapAuthError(err) };
  }
}

export async function signInWithEmail(
  emailRaw: string,
  password: string
): Promise<AuthResult<{ user: User; session: Session }>> {
  const email = emailRaw.trim().toLowerCase();
  if (!isValidEmail(email)) {
    return { error: 'Please enter a valid email address.' };
  }
  if (!password) {
    return { error: 'Please enter your password.' };
  }

  try {
    const client = requireSupabase();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) return { error: mapAuthError(error) };
    if (!data.user || !data.session) {
      return { error: 'Sign-in succeeded, but no active session was returned.' };
    }
    return { data: { user: data.user, session: data.session }, error: null };
  } catch (err) {
    return { error: mapAuthError(err) };
  }
}

export async function signOutUser(): Promise<AuthResult> {
  if (!isSupabaseConfigured || !supabase) return { error: null };
  try {
    // Scope 'local' clears session tokens cleanly without touching bunkiq_data_v1 or IndexedDB.
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) return { error: mapAuthError(error) };
    return { error: null };
  } catch (err) {
    return { error: mapAuthError(err) };
  }
}

export async function sendPasswordRecoveryEmail(emailRaw: string): Promise<AuthResult> {
  const email = emailRaw.trim().toLowerCase();
  if (!isValidEmail(email)) {
    return { error: 'Please enter a valid email address.' };
  }

  try {
    const client = requireSupabase();
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: getRedirectOrigin(),
    });
    if (error) return { error: mapAuthError(error) };
    return { error: null };
  } catch (err) {
    return { error: mapAuthError(err) };
  }
}

export async function updateAccountPassword(newPassword: string): Promise<AuthResult<User>> {
  if (newPassword.length < 8) {
    return { error: 'New password must be at least 8 characters long.' };
  }

  try {
    const client = requireSupabase();
    const { data, error } = await client.auth.updateUser({ password: newPassword });
    if (error) return { error: mapAuthError(error) };
    return { data: data.user, error: null };
  } catch (err) {
    return { error: mapAuthError(err) };
  }
}
