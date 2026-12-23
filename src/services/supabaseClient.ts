import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Normalize domain if user configured .supabase.com instead of .supabase.co
// and strip accidental trailing slashes or API subpaths (/auth/v1, /rest/v1)
function normalizeSupabaseUrl(url: string): string {
  if (!url) return '';
  let clean = url.trim().replace(/\/+$/, '');
  if (clean.includes('.supabase.com')) {
    clean = clean.replace('.supabase.com', '.supabase.co');
  }
  clean = clean.replace(/\/(auth|rest|storage|functions)\/v1\/?$/i, '');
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

  let parsed: URL;
  try {
    parsed = new URL(SUPABASE_URL);
  } catch {
    return 'Invalid VITE_SUPABASE_URL: please provide a valid Supabase project URL.';
  }

  // Catch accidental app/Vercel URLs pasted into VITE_SUPABASE_URL (which cause 404 plain-text responses)
  const host = parsed.hostname.toLowerCase();
  if (
    host.endsWith('.vercel.app') ||
    host.endsWith('.netlify.app') ||
    host.endsWith('.run.app') ||
    host === 'localhost' ||
    host === '127.0.0.1'
  ) {
    return `Invalid VITE_SUPABASE_URL ("${host}"). Use your Supabase Project URL (https://<project-ref>.supabase.co), not your app hosting URL.`;
  }

  if (!SUPABASE_ANON_KEY) {
    return 'Supabase is not configured: missing VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) environment variable. Add it in your hosting dashboard and redeploy.';
  }
  if (
    SUPABASE_ANON_KEY.toLowerCase().includes('service_role') ||
    SUPABASE_ANON_KEY.startsWith('sb_secret_')
  ) {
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

// Wrap fetch so Supabase Auth/REST never crash with
// `SyntaxError: Unexpected token 'T', "The page c"... is not valid JSON`
// if a proxy, CDN, or misconfigured URL returns plain text or HTML.
const safeSupabaseFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

  // Never alter Storage binary downloads or empty 204/304 responses
  if (
    response.status === 204 ||
    response.status === 304 ||
    urlStr.includes('/storage/v1/object/')
  ) {
    return response;
  }

  const isJsonApiRoute =
    urlStr.includes('/auth/v1/') ||
    urlStr.includes('/rest/v1/') ||
    urlStr.includes('/functions/v1/');

  if (!isJsonApiRoute) {
    return response;
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json') || contentType.includes('+json')) {
    return response;
  }

  // Read non-JSON body safely and convert it into a structured JSON error payload
  const rawText = await response.text();
  if (!rawText.trim() && response.ok) {
    return response;
  }

  const friendlyMessage =
    response.status === 404
      ? 'Authentication endpoint returned 404 (not found). Verify VITE_SUPABASE_URL points to https://<project-ref>.supabase.co and redeploy.'
      : `Unexpected non-JSON response (HTTP ${response.status}) from the authentication service. Please check your Supabase URL and network configuration.`;

  const headers = new Headers(response.headers);
  headers.set('content-type', 'application/json');

  return new Response(
    JSON.stringify({
      error: 'non_json_response',
      error_code: 'non_json_response',
      error_description: friendlyMessage,
      message: friendlyMessage,
      msg: friendlyMessage,
    }),
    {
      status: response.ok ? 502 : response.status,
      statusText: response.statusText || 'Bad Gateway',
      headers,
    }
  );
};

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
  global: {
    fetch: safeSupabaseFetch,
  },
});
