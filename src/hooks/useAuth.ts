import { useCallback, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  getCurrentSession,
  sendPasswordRecoveryEmail,
  signInWithEmail,
  signOutUser,
  signUpWithEmail,
  subscribeToAuthChanges,
  updateAccountPassword,
  type AuthResult,
  type RegisterPayload,
  type RegisterResponse,
} from '../services/authService';

function detectRecoveryUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash || '';
  const search = window.location.search || '';
  return hash.includes('type=recovery') || search.includes('type=recovery');
}

function clearRecoveryUrlParams(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (url.hash.includes('type=recovery') || url.hash.includes('access_token=')) {
    url.hash = '';
  }
  url.searchParams.delete('type');
  url.searchParams.delete('code');
  window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
}

export interface UseAuthReturn {
  isConfigured: boolean;
  session: Session | null;
  user: User | null;
  loading: boolean;
  isRecovery: boolean;
  error: string | null;
  clearError: () => void;
  signUp: (payload: RegisterPayload) => Promise<AuthResult<RegisterResponse>>;
  signIn: (email: string, password: string) => Promise<AuthResult<{ user: User; session: Session }>>;
  signOut: () => Promise<AuthResult>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  completePasswordReset: (newPassword: string) => Promise<AuthResult<User>>;
  cancelPasswordReset: () => void;
}

export function useAuth(): UseAuthReturn {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [isRecovery, setIsRecovery] = useState<boolean>(() =>
    isSupabaseConfigured ? detectRecoveryUrl() : false
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let active = true;

    getCurrentSession().then(({ data, error: sessionErr }) => {
      if (!active) return;
      if (sessionErr) setError(sessionErr);
      setSession(data ?? null);
      setUser(data?.user ?? null);
      setLoading(false);
    });

    const unsubscribe = subscribeToAuthChanges((event, nextSession) => {
      if (!active) return;

      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovery(true);
      } else if (event === 'SIGNED_OUT') {
        setIsRecovery(false);
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        setError(null);
      }

      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      setLoading(false);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const signUp = useCallback(async (payload: RegisterPayload) => {
    setError(null);
    const res = await signUpWithEmail(payload);
    if (res.error) setError(res.error);
    return res;
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    setError(null);
    const res = await signInWithEmail(email, password);
    if (res.error) setError(res.error);
    return res;
  }, []);

  const signOut = useCallback(async () => {
    setError(null);
    const res = await signOutUser();
    if (res.error) {
      setError(res.error);
      return res;
    }
    setSession(null);
    setUser(null);
    setIsRecovery(false);
    return res;
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    setError(null);
    const res = await sendPasswordRecoveryEmail(email);
    if (res.error) setError(res.error);
    return res;
  }, []);

  const completePasswordReset = useCallback(async (newPassword: string) => {
    setError(null);
    const res = await updateAccountPassword(newPassword);
    if (res.error) {
      setError(res.error);
      return res;
    }
    clearRecoveryUrlParams();
    if (res.data) setUser(res.data);
    return res;
  }, []);

  const cancelPasswordReset = useCallback(() => {
    clearRecoveryUrlParams();
    setIsRecovery(false);
    setError(null);
  }, []);

  return {
    isConfigured: isSupabaseConfigured,
    session,
    user,
    loading,
    isRecovery,
    error,
    clearError,
    signUp,
    signIn,
    signOut,
    requestPasswordReset,
    completePasswordReset,
    cancelPasswordReset,
  };
}
