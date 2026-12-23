import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Normalize domain if user configured .supabase.com instead of .supabase.co
function normalizeSupabaseUrl(url: string): string {
  if (!url) return '';
  let clean = url.trim().replace(/\/+$/, '');
  if (clean.includes('.supabase.com')) {
    clean = clean.replace('.supabase.com', '.supabase.co');
  }
  return clean;
}

// Validate external/asset URLs before rendering in <img> or <a> tags
export function sanitizeSafeUrl(url: string | null | undefined): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

const rawUrl = import.meta.env.VITE_SUPABASE_URL || '';
const rawKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  '';

export const SUPABASE_URL = normalizeSupabaseUrl(rawUrl);
export const SUPABASE_ANON_KEY = rawKey.trim();

export function getSupabaseConfigError(): string | null {
  if (!SUPABASE_URL) {
    return 'Supabase is not configured: missing VITE_SUPABASE_URL environment variable. Add it in your hosting dashboard (e.g., Vercel -> Settings -> Environment Variables) and redeploy.';
  }
  if (!SUPABASE_URL.startsWith('https://')) {
    return 'Invalid VITE_SUPABASE_URL: it must start with https://.';
  }
  try {
    new URL(SUPABASE_URL);
  } catch {
    return 'Invalid VITE_SUPABASE_URL: please provide a valid Supabase project URL.';
  }
  if (!SUPABASE_ANON_KEY) {
    return 'Supabase is not configured: missing VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) environment variable. Add it in your hosting dashboard and redeploy.';
  }
  if (SUPABASE_ANON_KEY.toLowerCase().includes('service_role') || SUPABASE_ANON_KEY.startsWith('sb_secret_')) {
    return 'Refusing to initialize with a privileged server key in frontend code. Use the publishable/anon key.';
  }
  if (SUPABASE_ANON_KEY.length < 16) {
    return 'VITE_SUPABASE_ANON_KEY appears incomplete.';
  }
  return null;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfigError() === null;
}

// Reusable Supabase client initialization (never uses service_role or hardcoded keys)
const safeClientUrl = isSupabaseConfigured() ? SUPABASE_URL : 'https://unconfigured.invalid';
const safeClientKey = isSupabaseConfigured() ? SUPABASE_ANON_KEY : 'unconfigured-publishable-key';

export const supabase: SupabaseClient = createClient(safeClientUrl, safeClientKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'dasasurya_supabase_auth_token',
  },
});
