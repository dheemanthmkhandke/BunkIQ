import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const PLACEHOLDER_KEY_PREFIX = 'PLACEHOLDER';

const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const rawPublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';

function validateSupabaseEnv(url: string, key: string): string | null {
  if (!url) {
    return 'Missing VITE_SUPABASE_URL in environment configuration.';
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'VITE_SUPABASE_URL must use https:// or http:// protocol.';
    }
  } catch {
    return 'VITE_SUPABASE_URL is not a valid URL.';
  }
  if (!key) {
    return 'Missing VITE_SUPABASE_PUBLISHABLE_KEY in environment configuration.';
  }
  if (key.toUpperCase().startsWith(PLACEHOLDER_KEY_PREFIX)) {
    return 'VITE_SUPABASE_PUBLISHABLE_KEY is still set to a placeholder value. Update .env.local with your actual publishable key.';
  }
  if (key.toLowerCase().includes('service_role') || key.startsWith('sb_secret_')) {
    return 'Refusing to initialize browser client with a secret/service_role key. Use the public publishable key instead.';
  }
  return null;
}

export const supabaseConfigError: string | null = validateSupabaseEnv(rawUrl, rawPublishableKey);
export const isSupabaseConfigured: boolean = supabaseConfigError === null;

if (supabaseConfigError && import.meta.env.DEV) {
  console.warn(`[BunkIQ Supabase] ${supabaseConfigError} Running in local-only mode.`);
}

/**
 * Shared Supabase client singleton.
 * Null until valid VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are configured
 * so the existing offline/local-first BunkIQ app continues running safely.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, rawPublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/**
 * Returns the initialized Supabase client or throws a descriptive configuration error.
 * Use in Phase 2+ cloud services that explicitly require Supabase connectivity.
 */
export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? 'Supabase client is not configured.');
  }
  return supabase;
}
