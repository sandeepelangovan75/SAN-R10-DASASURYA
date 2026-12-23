import { supabase, isSupabaseConfigured, getSupabaseConfigError } from './supabaseClient';
import { VerificationChannel } from '../types';

export interface SupabaseAuthResult {
  success: boolean;
  user?: any;
  session?: any;
  requiresOtp?: boolean;
  alreadyExists?: boolean;
  isConfigOrNetworkError?: boolean;
  message?: string;
  error?: string;
}

export interface AuthCallbackResult {
  kind: 'none' | 'email_verified' | 'recovery' | 'error';
  user?: any;
  session?: any;
  email?: string;
  errorCode?: string;
  message?: string;
}

// Always returns the clean origin URL (matches both exact and wildcard Supabase Redirect URL allowlists)
export function getAuthRedirectUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/`;
}

// Scrub Supabase callback tokens, codes, and errors from the URL bar after processing
export function clearAuthUrlParams(): void {
  if (typeof window === 'undefined') return;
  try {
    const cleanUrl = `${window.location.origin}${window.location.pathname}`;
    window.history.replaceState({}, document.title, cleanUrl);
  } catch {
    // Ignore history API restrictions
  }
}

function formatAuthError(error: any, fallback: string): { message: string; isNetwork: boolean } {
  const raw = (error?.message || fallback || '').trim();
  const code = String(error?.code || '').toLowerCase();
  const lower = raw.toLowerCase();

  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('network request failed')) {
    return {
      message: 'Unable to reach Supabase Auth. Please check your internet connection and verify VITE_SUPABASE_URL.',
      isNetwork: true,
    };
  }
  if (lower.includes('unexpected token') || lower.includes('not valid json') || lower.includes('invalid json')) {
    return {
      message: 'Received an unexpected non-JSON response from the authentication server. Verify VITE_SUPABASE_URL points to your Supabase project (https://<project>.supabase.co) and redeploy.',
      isNetwork: true,
    };
  }
  if (
    code === 'email_address_invalid' ||
    lower.includes('unable to validate email') ||
    lower.includes('invalid email') ||
    lower.includes('email address is invalid')
  ) {
    return {
      message: 'Please enter a valid email address.',
      isNetwork: false,
    };
  }
  if (
    code === 'weak_password' ||
    lower.includes('password should be at least') ||
    lower.includes('password is too weak') ||
    lower.includes('weak password')
  ) {
    return {
      message: raw || 'Password is too weak. Please use at least 6 characters with a stronger mix of letters and numbers.',
      isNetwork: false,
    };
  }
  if (
    code === 'otp_expired' ||
    lower.includes('token has expired') ||
    lower.includes('otp_expired') ||
    lower.includes('link is invalid or has expired') ||
    lower.includes('expired')
  ) {
    return {
      message: 'This verification link or code has expired or was already used. Please request a new verification email below.',
      isNetwork: false,
    };
  }
  if (lower.includes('invalid token') || lower.includes('token is invalid')) {
    return {
      message: 'Invalid verification code or link. Please check your latest email and try again.',
      isNetwork: false,
    };
  }
  if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('over_email_send_rate_limit')) {
    return {
      message: 'Too many requests in a short time. Please wait a minute before requesting another email.',
      isNetwork: false,
    };
  }
  if (lower.includes('sms') && (lower.includes('provider') || lower.includes('unsupported') || lower.includes('disabled'))) {
    return {
      message: 'SMS authentication is not enabled in this Supabase project. Please verify via email instead.',
      isNetwork: false,
    };
  }
  if (lower.includes('email not confirmed')) {
    return {
      message: 'Your email address has not been verified yet. Please click the confirmation link in your inbox or resend the verification email.',
      isNetwork: false,
    };
  }
  if (lower.includes('invalid login credentials')) {
    return {
      message: 'Invalid email or password. Please check your credentials and try again.',
      isNetwork: false,
    };
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return {
      message: 'An account with this email already exists. Please sign in or reset your password.',
      isNetwork: false,
    };
  }
  if (lower.includes('redirect') && lower.includes('not allowed')) {
    return {
      message: 'This redirect URL is not allowlisted in Supabase Auth settings. Add the app URL under Authentication -> URL Configuration -> Redirect URLs.',
      isNetwork: false,
    };
  }
  return { message: raw || fallback, isNetwork: false };
}

export const supabaseAuthService = {
  isConfigured(): boolean {
    return isSupabaseConfigured();
  },

  getConfigError(): string | null {
    return getSupabaseConfigError();
  },

  // Strictly verify actual Supabase email/phone confirmation timestamps (never fake or assume)
  isUserVerified(user: any): boolean {
    if (!user) return false;
    if (user.email) {
      return Boolean(user.email_confirmed_at);
    }
    return Boolean(user.phone_confirmed_at);
  },

  // Get currently active session
  async getSession() {
    if (!this.isConfigured()) return { session: null, error: null };
    try {
      const { data, error } = await supabase.auth.getSession();
      return { session: data?.session || null, error };
    } catch (err: any) {
      return { session: null, error: err };
    }
  },

  // Always fetch authoritative user record from Supabase Auth server (checks live email_confirmed_at)
  async getUser() {
    if (!this.isConfigured()) return { user: null, error: null };
    try {
      const { data, error } = await supabase.auth.getUser();
      return { user: data?.user || null, error };
    } catch (err: any) {
      return { user: null, error: err };
    }
  },

  // Refresh session and verify whether email has been confirmed on the Supabase server
  async checkEmailVerification(): Promise<SupabaseAuthResult> {
    if (!this.isConfigured()) {
      return { success: false, error: getSupabaseConfigError() || 'Supabase client is not configured.' };
    }

    try {
      // Refresh session if present so updated email_confirmed_at claim is fetched
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session) {
        await supabase.auth.refreshSession();
      }

      const { data: userData, error } = await supabase.auth.getUser();
      if (error || !userData?.user) {
        return {
          success: false,
          error: 'No active session found yet. Click the verification link in your email inbox, then sign in with your email and password.',
        };
      }

      if (!this.isUserVerified(userData.user)) {
        return {
          success: false,
          requiresOtp: true,
          user: userData.user,
          error: 'Your email is still pending verification. Please open your inbox and click the confirmation link.',
        };
      }

      const { data: latestSession } = await supabase.auth.getSession();
      return {
        success: true,
        user: userData.user,
        session: latestSession?.session || null,
        message: 'Email verified successfully.',
      };
    } catch (err: any) {
      const formatted = formatAuthError(err, 'Unable to verify email status.');
      return { success: false, error: formatted.message };
    }
  },

  // Inspect URL query/hash for Supabase email confirmation, PKCE code, recovery, or expired-link errors
  async handleAuthRedirectCallback(): Promise<AuthCallbackResult> {
    if (!this.isConfigured() || typeof window === 'undefined') {
      return { kind: 'none' };
    }

    const searchParams = new URLSearchParams(window.location.search);
    const rawHash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
    const hashParams = new URLSearchParams(rawHash);

    const urlError = hashParams.get('error') || searchParams.get('error');
    const urlErrorCode = hashParams.get('error_code') || searchParams.get('error_code') || '';
    const urlErrorDesc = hashParams.get('error_description') || searchParams.get('error_description') || '';

    // 1. Handle expired / invalid / already-used verification or recovery links
    if (urlError || urlErrorCode || urlErrorDesc) {
      const formatted = formatAuthError(
        { code: urlErrorCode, message: urlErrorDesc.replace(/\+/g, ' ') || urlError || '' },
        'The verification link is invalid or has expired. Please request a new verification email.'
      );
      clearAuthUrlParams();
      return {
        kind: 'error',
        errorCode: urlErrorCode || urlError || 'auth_callback_error',
        message: formatted.message,
      };
    }

    const tokenHash = searchParams.get('token_hash') || hashParams.get('token_hash');
    const typeParam = (searchParams.get('type') || hashParams.get('type') || '').toLowerCase();
    const pkceCode = searchParams.get('code');
    const hasAccessToken = hashParams.has('access_token');

    // 2. Explicit token_hash verification (custom email templates)
    if (tokenHash && ['signup', 'email', 'recovery', 'email_change', 'invite'].includes(typeParam)) {
      try {
        const { data, error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: typeParam as any,
        });
        clearAuthUrlParams();

        if (error) {
          const formatted = formatAuthError(error, 'This verification link is invalid or has expired.');
          return { kind: 'error', errorCode: error.code || 'otp_invalid', message: formatted.message };
        }

        if (typeParam === 'recovery') {
          return {
            kind: 'recovery',
            user: data?.user,
            session: data?.session,
            message: 'Recovery link verified. Please set a new password.',
          };
        }

        if (data?.user && this.isUserVerified(data.user)) {
          return {
            kind: 'email_verified',
            user: data.user,
            session: data.session,
            email: data.user.email,
            message: 'Your email has been verified successfully!',
          };
        }

        return {
          kind: 'error',
          message: 'Email verification could not be confirmed. Please try again or request a new link.',
        };
      } catch (err: any) {
        clearAuthUrlParams();
        const formatted = formatAuthError(err, 'Verification failed.');
        return { kind: 'error', message: formatted.message };
      }
    }

    // 3. PKCE ?code= exchange (Supabase default confirmation & recovery link format)
    if (pkceCode) {
      try {
        // Wait briefly for detectSessionInUrl or exchange explicitly if not yet exchanged
        let { data: sessionRes } = await supabase.auth.getSession();
        if (!sessionRes?.session) {
          const exchanged = await supabase.auth.exchangeCodeForSession(pkceCode);
          if (exchanged.error) {
            clearAuthUrlParams();
            const formatted = formatAuthError(
              exchanged.error,
              'This verification link is invalid or has expired. Please request a new email.'
            );
            return { kind: 'error', errorCode: exchanged.error.code, message: formatted.message };
          }
          sessionRes = { session: exchanged.data?.session || null };
        }

        const { data: userRes } = await supabase.auth.getUser();
        clearAuthUrlParams();

        if (typeParam === 'recovery') {
          return {
            kind: 'recovery',
            user: userRes?.user,
            session: sessionRes?.session,
            message: 'Recovery link verified. Please choose a new password.',
          };
        }

        if (userRes?.user && this.isUserVerified(userRes.user)) {
          return {
            kind: 'email_verified',
            user: userRes.user,
            session: sessionRes?.session,
            email: userRes.user.email,
            message: 'Your email has been verified successfully!',
          };
        }

        return {
          kind: 'error',
          message: 'Email verification is still pending. Please try signing in or request a new link.',
        };
      } catch (err: any) {
        clearAuthUrlParams();
        const formatted = formatAuthError(err, 'Could not complete email verification.');
        return { kind: 'error', message: formatted.message };
      }
    }

    // 4. Implicit hash callback (#access_token=...&type=signup|recovery|email)
    if (hasAccessToken) {
      try {
        await supabase.auth.getSession();
        const { data: userRes } = await supabase.auth.getUser();
        const { data: latestSession } = await supabase.auth.getSession();
        clearAuthUrlParams();

        if (typeParam === 'recovery') {
          return {
            kind: 'recovery',
            user: userRes?.user,
            session: latestSession?.session,
            message: 'Recovery link verified. Please set a new password.',
          };
        }

        if (userRes?.user && this.isUserVerified(userRes.user)) {
          return {
            kind: 'email_verified',
            user: userRes.user,
            session: latestSession?.session,
            email: userRes.user.email,
            message: 'Your email has been verified successfully!',
          };
        }
      } catch (err: any) {
        clearAuthUrlParams();
        const formatted = formatAuthError(err, 'Unable to verify confirmation link.');
        return { kind: 'error', message: formatted.message };
      }
    }

    return { kind: 'none' };
  },

  // Listen to auth state transitions (SIGNED_IN, SIGNED_OUT, PASSWORD_RECOVERY, etc.)
  onAuthStateChange(callback: (event: string, session: any) => void) {
    if (!this.isConfigured()) {
      return { data: { subscription: { unsubscribe: () => {} } } };
    }
    return supabase.auth.onAuthStateChange((event, session) => {
      callback(event, session);
    });
  },

  // Register with Email and Password
  async signUp(params: {
    email: string;
    password: string;
    fullName: string;
    username: string;
    phone?: string;
    dateOfBirth: string;
    preferredLanguage: string;
    parentName?: string;
    parentContact?: string;
  }): Promise<SupabaseAuthResult> {
    if (!this.isConfigured()) {
      return {
        success: false,
        isConfigOrNetworkError: true,
        error: getSupabaseConfigError() || 'Supabase client is not configured.',
      };
    }

    const cleanEmail = params.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return {
        success: false,
        error: 'Please enter a valid email address.',
      };
    }
    if (!params.password || params.password.length < 6) {
      return {
        success: false,
        error: 'Password must be at least 6 characters long.',
      };
    }

    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: params.password,
        options: {
          emailRedirectTo: getAuthRedirectUrl(),
          data: {
            full_name: params.fullName.trim().slice(0, 120),
            username: params.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 32),
            phone: params.phone?.trim() || undefined,
            date_of_birth: params.dateOfBirth,
            preferred_language: params.preferredLanguage,
            parent_name: params.parentName?.trim() || undefined,
            parent_contact: params.parentContact?.trim() || undefined,
          },
        },
      });

      if (error) {
        const formatted = formatAuthError(error, 'Registration failed.');
        return { success: false, isConfigOrNetworkError: formatted.isNetwork, error: formatted.message };
      }

      const user = data.user;

      // Supabase returns empty identities array when email is already registered (with Confirm Email ON)
      if (user && Array.isArray(user.identities) && user.identities.length === 0) {
        return {
          success: false,
          alreadyExists: true,
          error: 'An account with this email may already exist. Please sign in, reset your password, or check your inbox for an existing verification link.',
        };
      }

      const isVerifiedNow = this.isUserVerified(user);
      const requiresOtp = !isVerifiedNow;

      // If Supabase returned a session for an unverified email (defensive safeguard), sign out immediately
      if (data.session && !isVerifiedNow) {
        await supabase.auth.signOut();
      }

      return {
        success: true,
        user,
        session: isVerifiedNow ? data.session : null,
        requiresOtp,
        message: requiresOtp
          ? `We sent a verification link to ${cleanEmail}. Please click the link in your inbox (and check spam) to activate your account.`
          : 'Registration successful and email confirmed.',
      };
    } catch (err: any) {
      const formatted = formatAuthError(err, 'Registration failed.');
      return { success: false, isConfigOrNetworkError: formatted.isNetwork, error: formatted.message };
    }
  },

  // Resend signup confirmation email / OTP
  async resendVerificationEmail(email: string): Promise<SupabaseAuthResult> {
    if (!this.isConfigured()) {
      return { success: false, error: getSupabaseConfigError() || 'Supabase client is not configured.' };
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, error: 'Please enter a valid email address.' };
    }

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: {
          emailRedirectTo: getAuthRedirectUrl(),
        },
      });
      if (error) {
        const formatted = formatAuthError(error, 'Failed to resend verification email.');
        return { success: false, error: formatted.message };
      }
      return {
        success: true,
        requiresOtp: true,
        message: `A new verification email has been sent to ${cleanEmail}. Please check your inbox and spam folder.`,
      };
    } catch (err: any) {
      const formatted = formatAuthError(err, 'Failed to resend verification email.');
      return { success: false, error: formatted.message };
    }
  },

  // Request Email or Phone OTP
  async sendOtp(contact: string, channel: VerificationChannel): Promise<SupabaseAuthResult> {
    if (!this.isConfigured()) {
      return { success: false, error: getSupabaseConfigError() || 'Supabase client is not configured.' };
    }

    const cleanContact = contact.trim();
    try {
      if (channel === 'email') {
        const { error } = await supabase.auth.signInWithOtp({
          email: cleanContact.toLowerCase(),
          options: {
            shouldCreateUser: true,
            emailRedirectTo: getAuthRedirectUrl(),
          },
        });
        if (error) {
          const formatted = formatAuthError(error, 'Failed to send email OTP.');
          return { success: false, isConfigOrNetworkError: formatted.isNetwork, error: formatted.message };
        }
        return { success: true, requiresOtp: true, message: `Verification email sent to ${cleanContact}.` };
      } else {
        const { error } = await supabase.auth.signInWithOtp({
          phone: cleanContact,
          options: {
            channel: 'sms',
            shouldCreateUser: true,
          },
        });
        if (error) {
          const formatted = formatAuthError(error, 'Failed to send SMS OTP.');
          return { success: false, isConfigOrNetworkError: formatted.isNetwork, error: formatted.message };
        }
        return { success: true, requiresOtp: true, message: `SMS verification code sent to ${cleanContact}.` };
      }
    } catch (err: any) {
      const formatted = formatAuthError(err, 'Failed to dispatch OTP.');
      return { success: false, isConfigOrNetworkError: formatted.isNetwork, error: formatted.message };
    }
  },

  // Verify OTP code for Email or Phone (when email template includes {{ .Token }})
  async verifyOtp(contact: string, token: string, channel: VerificationChannel): Promise<SupabaseAuthResult> {
    if (!this.isConfigured()) {
      return { success: false, error: getSupabaseConfigError() || 'Supabase client is not configured.' };
    }

    const cleanContact = contact.trim();
    const cleanToken = token.trim();

    if (!/^\d{6,8}$/.test(cleanToken)) {
      return { success: false, error: 'Please enter a valid 6-to-8 digit verification code.' };
    }

    try {
      if (channel === 'email') {
        let { data, error } = await supabase.auth.verifyOtp({
          email: cleanContact.toLowerCase(),
          token: cleanToken,
          type: 'signup',
        });

        if (error) {
          const retry = await supabase.auth.verifyOtp({
            email: cleanContact.toLowerCase(),
            token: cleanToken,
            type: 'email',
          });
          if (retry.error) {
            const formatted = formatAuthError(retry.error, error.message);
            return { success: false, isConfigOrNetworkError: formatted.isNetwork, error: formatted.message };
          }
          data = retry.data;
        }

        if (!this.isUserVerified(data?.user)) {
          return {
            success: false,
            error: 'Email verification was not confirmed by the server. Please try the confirmation link in your email.',
          };
        }

        return {
          success: true,
          user: data?.user,
          session: data?.session,
          message: 'Email verified successfully.',
        };
      } else {
        const { data, error } = await supabase.auth.verifyOtp({
          phone: cleanContact,
          token: cleanToken,
          type: 'sms',
        });

        if (error) {
          const formatted = formatAuthError(error, 'Phone OTP verification failed.');
          return { success: false, isConfigOrNetworkError: formatted.isNetwork, error: formatted.message };
        }

        return {
          success: true,
          user: data?.user,
          session: data?.session,
          message: 'Phone number verified successfully.',
        };
      }
    } catch (err: any) {
      const formatted = formatAuthError(err, 'OTP verification failed.');
      return { success: false, isConfigOrNetworkError: formatted.isNetwork, error: formatted.message };
    }
  },

  // Password Sign In (strictly verifies email_confirmed_at with Supabase Auth)
  async signInWithPassword(identifier: string, password: string): Promise<SupabaseAuthResult> {
    if (!this.isConfigured()) {
      return {
        success: false,
        isConfigOrNetworkError: true,
        error: getSupabaseConfigError() || 'Supabase client is not configured.',
      };
    }

    const cleanId = identifier.trim();

    try {
      if (cleanId.includes('@')) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanId.toLowerCase(),
          password,
        });

        if (error) {
          if (error.message.toLowerCase().includes('email not confirmed')) {
            return {
              success: false,
              requiresOtp: true,
              error: 'Your email address has not been verified yet. Please click the confirmation link in your inbox or resend the verification email below.',
            };
          }
          const formatted = formatAuthError(error, 'Sign in failed.');
          return { success: false, isConfigOrNetworkError: formatted.isNetwork, error: formatted.message };
        }

        // Authoritative server check of email confirmation status
        const { data: verifiedUserRes } = await supabase.auth.getUser();
        const verifiedUser = verifiedUserRes?.user || data.user;

        if (!this.isUserVerified(verifiedUser)) {
          await supabase.auth.signOut();
          return {
            success: false,
            requiresOtp: true,
            error: 'Please verify your email address before signing in. You can resend the verification link below.',
          };
        }

        return {
          success: true,
          user: verifiedUser,
          session: data.session,
        };
      }

      if (cleanId.startsWith('+') || /^[0-9\-\(\)\s]{8,15}$/.test(cleanId)) {
        const { data, error } = await supabase.auth.signInWithPassword({
          phone: cleanId,
          password,
        });

        if (error) {
          const formatted = formatAuthError(error, 'Sign in failed.');
          return { success: false, isConfigOrNetworkError: formatted.isNetwork, error: formatted.message };
        }
        return { success: true, user: data.user, session: data.session };
      }

      return {
        success: false,
        error: 'Please sign in using your registered email address or phone number.',
      };
    } catch (err: any) {
      const formatted = formatAuthError(err, 'Sign in failed.');
      return { success: false, isConfigOrNetworkError: formatted.isNetwork, error: formatted.message };
    }
  },

  // Request Password Reset Email
  async resetPassword(email: string): Promise<{ success: boolean; message?: string; error?: string }> {
    if (!this.isConfigured()) {
      return { success: false, error: getSupabaseConfigError() || 'Supabase client is not configured.' };
    }

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: getAuthRedirectUrl(),
      });

      if (error) {
        const formatted = formatAuthError(error, 'Password reset request failed.');
        return { success: false, error: formatted.message };
      }
      return {
        success: true,
        message: 'If an account matches this email, a single-use password reset link has been sent. Please check your inbox and spam folder.',
      };
    } catch (err: any) {
      const formatted = formatAuthError(err, 'Password reset request failed.');
      return { success: false, error: formatted.message };
    }
  },

  // Complete Password Recovery (called after clicking email recovery link / PASSWORD_RECOVERY event)
  async updatePassword(newPassword: string): Promise<{ success: boolean; message?: string; error?: string }> {
    if (!this.isConfigured()) {
      return { success: false, error: getSupabaseConfigError() || 'Supabase client is not configured.' };
    }
    if (!newPassword || newPassword.length < 8) {
      return { success: false, error: 'New password must be at least 8 characters long.' };
    }

    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        const formatted = formatAuthError(error, 'Failed to update password.');
        return { success: false, error: formatted.message };
      }
      return {
        success: true,
        message: 'Your password has been updated successfully.',
      };
    } catch (err: any) {
      const formatted = formatAuthError(err, 'Failed to update password.');
      return { success: false, error: formatted.message };
    }
  },

  // Logout
  async signOut(): Promise<{ success: boolean; error?: string }> {
    if (!this.isConfigured()) return { success: true };
    try {
      const { error } = await supabase.auth.signOut();
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  },
};
