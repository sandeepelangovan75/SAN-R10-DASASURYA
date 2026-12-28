import React, { useState, useEffect } from 'react';
import { storageService, calculateAge } from '../../services/storageService';
import { supabaseAuthService } from '../../services/supabaseAuthService';
import { supabaseDbService } from '../../services/supabaseDbService';
import { LanguageCode, UserAccount, VerificationChannel } from '../../types';
import { SUPPORTED_LANGUAGES } from '../../data/languages';
import { 
  X, 
  Lock, 
  Mail, 
  Phone, 
  User, 
  ShieldCheck, 
  AlertCircle, 
  Calendar, 
  Globe, 
  CheckCircle2, 
  KeyRound, 
  Info,
  Clock,
  RotateCcw,
  Database,
  Check,
  Key
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  mode: 'signin' | 'register';
  recoveryMode?: boolean;
  initialNotice?: { type: 'success' | 'error' | 'info'; text: string } | null;
  initialVerifyEmail?: string | null;
  initialShowVerifyView?: boolean;
  onClose: () => void;
  onSuccess: (user: UserAccount, isNewRegistration: boolean) => void;
  onSwitchMode: (mode: 'signin' | 'register') => void;
  onRecoveryComplete?: () => void;
  onClearInitialNotice?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  mode,
  recoveryMode = false,
  initialNotice = null,
  initialVerifyEmail = null,
  initialShowVerifyView = false,
  onClose,
  onSuccess,
  onSwitchMode,
  onRecoveryComplete,
  onClearInitialNotice,
}) => {
  // Registration Form Fields
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [verificationChannel, setVerificationChannel] = useState<VerificationChannel>('email');
  const [contactValue, setContactValue] = useState(''); // Email or Phone
  const [dateOfBirth, setDateOfBirth] = useState('2000-01-01');
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>('en');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  
  // Under-12 Parent Fields
  const [parentName, setParentName] = useState('');
  const [parentContact, setParentContact] = useState('');

  // Sign In Fields
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Password Reset & Recovery State
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Verification Step State
  const [isVerifying, setIsVerifying] = useState(false);
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [providerStatus, setProviderStatus] = useState<string | null>(null);
  const [testCodeNotice, setTestCodeNotice] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Status & Error
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Calculate age
  const calculatedAge = calculateAge(dateOfBirth);
  const isUnder12 = calculatedAge < 12;

  // Handle countdown timer for resend
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown(prev => prev - 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCooldown]);

  // Apply external notices (e.g., expired confirmation link, email verified, signed out)
  useEffect(() => {
    if (!isOpen) {
      setIsVerifying(false);
      setIsResettingPassword(false);
      setShowOtpInput(false);
      setError(null);
      setSuccessNotice(null);
      setResetSuccessMessage(null);
      return;
    }
    if (initialNotice) {
      if (initialNotice.type === 'error') {
        setError(initialNotice.text);
        setSuccessNotice(null);
      } else {
        setSuccessNotice(initialNotice.text);
        setError(null);
      }
      onClearInitialNotice?.();
    }
    if (initialVerifyEmail) {
      setContactValue(initialVerifyEmail);
      setVerificationChannel('email');
    }
    if (initialShowVerifyView) {
      setIsVerifying(true);
      setIsResettingPassword(false);
      setVerificationChannel('email');
    }
  }, [isOpen, initialNotice, initialVerifyEmail, initialShowVerifyView, onClearInitialNotice]);

  if (!isOpen) return null;

  const resetState = () => {
    setError(null);
    setSuccessNotice(null);
    setResetSuccessMessage(null);
    setIsVerifying(false);
    setShowOtpInput(false);
    setVerificationCode('');
    setTestCodeNotice(null);
    setProviderStatus(null);
  };

  // STEP 1: Send Verification Request
  const handleInitiateRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    setLoading(true);

    if (!fullName.trim()) {
      setError('Please provide your full display name.');
      setLoading(false);
      return;
    }
    if (!username.trim() || username.length < 3) {
      setError('Username must be at least 3 characters.');
      setLoading(false);
      return;
    }
    if (!contactValue.trim()) {
      setError(`Please provide your ${verificationChannel === 'email' ? 'email address' : 'phone number'}.`);
      setLoading(false);
      return;
    }
    if (!dateOfBirth) {
      setError('Date of birth is required for age-appropriate safety customization.');
      setLoading(false);
      return;
    }
    if (isUnder12 && (!parentName.trim() || !parentContact.trim())) {
      setError('For learners under 12, parent or guardian details are required for authorization.');
      setLoading(false);
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      setLoading(false);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match. Please re-enter.');
      setLoading(false);
      return;
    }

    try {
      // Always use official Supabase Auth client (never call dead /api/auth/* endpoints or blind res.json())
      if (!supabaseAuthService.isConfigured()) {
        throw new Error(
          supabaseAuthService.getConfigError() ||
            'Supabase Auth is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY and redeploy.'
        );
      }

      if (verificationChannel === 'email') {
        const cleanEmail = contactValue.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          throw new Error('Please enter a valid email address.');
        }

        const supRes = await supabaseAuthService.signUp({
          email: cleanEmail,
          password,
          fullName,
          username,
          dateOfBirth,
          preferredLanguage,
          parentName: isUnder12 ? parentName : undefined,
          parentContact: isUnder12 ? parentContact : undefined,
        });

        if (!supRes.success) {
          throw new Error(supRes.error || 'Registration failed.');
        }

        setProviderStatus(
          supRes.message || `We sent a verification link to ${cleanEmail}. Please click the link in your email to verify your account.`
        );
        if (!supRes.requiresOtp && supRes.session && supRes.user && supabaseAuthService.isUserVerified(supRes.user)) {
          const regRes = storageService.registerAccount({
            fullName,
            username,
            email: cleanEmail,
            verificationChannel,
            password: '',
            dateOfBirth,
            preferredLanguage,
            parentName: isUnder12 ? parentName : undefined,
            parentContact: isUnder12 ? parentContact : undefined,
          });
          if (regRes.success && regRes.user) {
            const activeUser = {
              ...regRes.user,
              id: supRes.user.id,
              passwordHash: '',
              isVerified: true,
              verifiedAt: supRes.user.email_confirmed_at || new Date().toISOString(),
            };
            storageService.saveAccount(activeUser);
            storageService.setActiveSession(activeUser.id);
            const prof = storageService.getProfile(activeUser.id);
            if (prof) {
              await supabaseDbService.upsertProfile({ ...prof, userId: activeUser.id });
            }
            onSuccess(activeUser, true);
            return;
          }
        }
        setSuccessNotice(
          `Verification email sent to ${cleanEmail}. Open your inbox and click the confirmation link before signing in.`
        );
        setShowOtpInput(false);
        setIsVerifying(true);
        setResendCooldown(60);
        return;
      } else {
        const supOtp = await supabaseAuthService.sendOtp(contactValue, 'phone');
        if (!supOtp.success) {
          throw new Error(supOtp.error || 'Failed to dispatch SMS verification code.');
        }
        setProviderStatus(supOtp.message || 'SMS verification code sent.');
        setShowOtpInput(true);
        setIsVerifying(true);
        setResendCooldown(60);
        return;
      }
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('unexpected token') || msg.toLowerCase().includes('not valid json')) {
        setError(
          'Received an invalid non-JSON response during signup. Verify VITE_SUPABASE_URL points to your Supabase project (https://<project-ref>.supabase.co) and redeploy/refresh.'
        );
      } else {
        setError(msg || 'Error creating account. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Resend verification email / SMS code handler
  const handleResendCode = async () => {
    if (resendCooldown > 0) return;
    setError(null);
    setSuccessNotice(null);

    if (!contactValue.trim()) {
      setError(`Please enter your ${verificationChannel === 'email' ? 'email address' : 'phone number'} to resend the verification.`);
      return;
    }

    setLoading(true);

    try {
      if (!supabaseAuthService.isConfigured()) {
        throw new Error(
          supabaseAuthService.getConfigError() ||
            'Supabase Auth is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY and redeploy.'
        );
      }

      const resendRes =
        verificationChannel === 'email'
          ? await supabaseAuthService.resendVerificationEmail(contactValue)
          : await supabaseAuthService.sendOtp(contactValue, 'phone');
      if (!resendRes.success) {
        throw new Error(resendRes.error || 'Failed to resend verification email.');
      }
      setProviderStatus(resendRes.message || 'Verification email resent.');
      setSuccessNotice(resendRes.message || 'A new verification email has been sent. Please check your inbox and spam folder.');
      setResendCooldown(60);
    } catch (err: any) {
      setError(err?.message || 'Failed to resend verification email.');
    } finally {
      setLoading(false);
    }
  };

  // Server-side verification check after user clicks email confirmation link
  const handleCheckVerificationStatus = async () => {
    setError(null);
    setSuccessNotice(null);
    setLoading(true);

    try {
      const checkRes = await supabaseAuthService.checkEmailVerification();
      if (!checkRes.success || !checkRes.user) {
        setError(
          checkRes.error ||
            'Your email is not verified yet. Please click the link sent to your inbox, then sign in.'
        );
        return;
      }

      const supUser = checkRes.user;
      const cloudProfile = await supabaseDbService.getProfile(supUser.id);
      const meta = supUser.user_metadata || {};

      const verifiedAccount: UserAccount = {
        id: supUser.id,
        fullName: cloudProfile?.fullName || meta.full_name || fullName || 'Learner',
        username: cloudProfile?.username || meta.username || username || supUser.email?.split('@')[0] || 'learner',
        email: supUser.email || contactValue,
        phone: supUser.phone || meta.phone,
        verificationChannel: 'email',
        isVerified: true,
        verifiedAt: supUser.email_confirmed_at || new Date().toISOString(),
        dateOfBirth: cloudProfile?.dateOfBirth || meta.date_of_birth || dateOfBirth || '2000-01-01',
        age: cloudProfile?.age || calculateAge(meta.date_of_birth || dateOfBirth || '2000-01-01'),
        isUnder12: Boolean(cloudProfile?.isUnder12),
        isMinor: (cloudProfile?.age || 20) < 18,
        passwordHash: '',
        role: (cloudProfile?.role as any) || 'learner',
        consentRecords: [],
        languagePreferences: cloudProfile?.languagePreferences || {
          interfaceLanguage: preferredLanguage || 'en',
          responseLanguage: preferredLanguage || 'en',
          learningLanguage: preferredLanguage || 'en',
        },
        createdAt: supUser.created_at || new Date().toISOString(),
      };

      storageService.saveAccount(verifiedAccount);
      storageService.setActiveSession(verifiedAccount.id);
      if (cloudProfile) {
        storageService.saveProfile(cloudProfile);
      }

      onSuccess(verifiedAccount, !cloudProfile);
    } catch (err: any) {
      setError(err?.message || 'Unable to verify status right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // STEP 2: Verify Code and Finalize Registration
  const handleConfirmVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verificationCode.trim()) {
      setError('Please enter the 6-digit verification code.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      let authenticatedSupabaseUser: any = null;

      // Verify via official Supabase Auth client exclusively (no dead /api/auth/* fallback)
      if (!supabaseAuthService.isConfigured()) {
        throw new Error(
          supabaseAuthService.getConfigError() ||
            'Supabase Auth is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY and redeploy.'
        );
      }

      const supVerify = await supabaseAuthService.verifyOtp(contactValue, verificationCode.trim(), verificationChannel);
      if (!supVerify.success || !supVerify.user) {
        throw new Error(supVerify.error || 'Verification code is invalid or expired. Please try again.');
      }
      authenticatedSupabaseUser = supVerify.user;

      // 2. Build local shadow profile cache (never stores passwords for Supabase users)
      const safeUsername = username.trim() || contactValue.split('@')[0] || 'learner';
      const regRes = storageService.registerAccount({
        fullName: fullName.trim() || authenticatedSupabaseUser?.user_metadata?.full_name || 'Learner',
        username: safeUsername,
        email: verificationChannel === 'email' ? contactValue : `${safeUsername}@sanr10.local`,
        phone: verificationChannel === 'phone' ? contactValue : undefined,
        verificationChannel,
        password: supabaseAuthService.isConfigured() ? '' : password,
        dateOfBirth,
        preferredLanguage,
        parentName: isUnder12 ? parentName : undefined,
        parentContact: isUnder12 ? parentContact : undefined,
      });

      if (!regRes.success || !regRes.user) {
        throw new Error(regRes.error || 'Failed to initialize account.');
      }

      const activeUser = regRes.user;
      if (authenticatedSupabaseUser?.id) {
        activeUser.id = authenticatedSupabaseUser.id;
        activeUser.passwordHash = '';
        activeUser.isVerified = true;
        storageService.saveAccount(activeUser);
        storageService.setActiveSession(activeUser.id);
      }

      // 3. Persist profile to Supabase profiles table
      const profile = storageService.getProfile(regRes.user.id) || storageService.getProfile(activeUser.id);
      if (profile) {
        const cloudProfile = { ...profile, id: activeUser.id, userId: activeUser.id };
        storageService.saveProfile(cloudProfile);
        await supabaseDbService.upsertProfile(cloudProfile);
      }

      onSuccess(activeUser, true);
    } catch (err: any) {
      setError(err.message || 'Verification failed. Please check code.');
    } finally {
      setLoading(false);
    }
  };

  // Sign In Submission
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (!loginIdentifier.trim() || !loginPassword) {
      setError('Please enter your email, phone, or username, and password.');
      setLoading(false);
      return;
    }

    try {
      let authenticatedUser: UserAccount | null = null;

      // Authenticate exclusively via Supabase Auth (never bypass with local mock auth)
      if (!supabaseAuthService.isConfigured()) {
        throw new Error(
          supabaseAuthService.getConfigError() ||
            'Supabase Auth is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY and redeploy.'
        );
      }

      const supRes = await supabaseAuthService.signInWithPassword(loginIdentifier, loginPassword);
      if (supRes.success && supRes.user) {
        const supUser = supRes.user;
        const cloudProfile = await supabaseDbService.getProfile(supUser.id);

        let account = storageService.getAccounts().find(a =>
          a.id === supUser.id ||
          (supUser.email && a.email.toLowerCase() === supUser.email.toLowerCase())
        );

        if (!account) {
          const meta = supUser.user_metadata || {};
          account = {
            id: supUser.id,
            fullName: cloudProfile?.fullName || meta.full_name || 'Learner',
            username: cloudProfile?.username || meta.username || supUser.email?.split('@')[0] || 'learner',
            email: supUser.email || '',
            phone: supUser.phone || meta.phone,
            verificationChannel: supUser.phone ? 'phone' : 'email',
            isVerified: true,
            verifiedAt: supUser.email_confirmed_at || supUser.phone_confirmed_at || new Date().toISOString(),
            dateOfBirth: cloudProfile?.dateOfBirth || meta.date_of_birth || '2000-01-01',
            age: cloudProfile?.age || 20,
            isUnder12: Boolean(cloudProfile?.isUnder12),
            isMinor: (cloudProfile?.age || 20) < 18,
            passwordHash: '',
            role: (cloudProfile?.role as any) || 'learner',
            consentRecords: [],
            languagePreferences: cloudProfile?.languagePreferences || {
              interfaceLanguage: 'en',
              responseLanguage: 'en',
              learningLanguage: 'en',
            },
            createdAt: supUser.created_at || new Date().toISOString(),
          };
          storageService.saveAccount(account);
        } else {
          account.id = supUser.id;
          account.passwordHash = '';
          account.isVerified = true;
          storageService.saveAccount(account);
        }

        if (cloudProfile) {
          storageService.saveProfile(cloudProfile);
        }

        storageService.setActiveSession(account.id);
        authenticatedUser = account;
      } else if (supRes.requiresOtp) {
        setContactValue(loginIdentifier.trim());
        setVerificationChannel(loginIdentifier.includes('@') ? 'email' : 'phone');
        setProviderStatus(
          'Your email address has not been confirmed yet. Please click the verification link in your inbox or request a new email below.'
        );
        setShowOtpInput(false);
        setIsVerifying(true);
        setError(supRes.error || 'Email not yet confirmed. Please verify your email before signing in.');
        setLoading(false);
        return;
      } else {
        throw new Error(supRes.error || 'Invalid email or password.');
      }

      onSuccess(authenticatedUser, false);
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  // Password Reset Handler
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.trim() || !resetEmail.includes('@')) {
      setError('Please provide a valid registered email address.');
      return;
    }

    setLoading(true);
    setError(null);
    setResetSuccessMessage(null);

    try {
      const res = await supabaseAuthService.resetPassword(resetEmail);
      if (!res.success) {
        throw new Error(res.error || 'Failed to dispatch password reset link.');
      }
      setResetSuccessMessage(res.message || 'Password reset link dispatched! Please check your email inbox.');
    } catch (err: any) {
      setError(err.message || 'Password reset request failed.');
    } finally {
      setLoading(false);
    }
  };

  // Complete Password Recovery Handler (after PASSWORD_RECOVERY email redirect)
  const handleUpdateRecoveredPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match. Please re-enter.');
      return;
    }

    setLoading(true);
    try {
      const res = await supabaseAuthService.updatePassword(newPassword);
      if (!res.success) {
        throw new Error(res.error || 'Unable to update password.');
      }
      setSuccessNotice('Password updated! You can now continue securely.');
      setNewPassword('');
      setConfirmNewPassword('');
      setTimeout(() => {
        onRecoveryComplete?.();
        onClose();
      }, 1200);
    } catch (err: any) {
      setError(err.message || 'Unable to update password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto">
      <div 
        className="w-full max-w-lg bg-[#0C101A] border border-white/10 rounded-2xl shadow-2xl p-6 sm:p-8 relative my-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
          aria-label="Close auth dialog"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="space-y-1.5 mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono text-violet-400 font-semibold tracking-wide">
              <span>SAN_R-10</span>
              <span>·</span>
              <span>DASASURYA IDENTITY & SECURITY</span>
            </div>
            {supabaseAuthService.isConfigured() ? (
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
                <Database className="w-3 h-3 text-emerald-400" />
                <span>Supabase Auth & RLS Connected</span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-950/60 border border-amber-500/30 text-[10px] font-mono text-amber-300">
                <AlertCircle className="w-3 h-3 text-amber-400" />
                <span>Supabase Config Missing</span>
              </div>
            )}
          </div>
          {!supabaseAuthService.isConfigured() && (
            <div className="mt-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 leading-relaxed">
              {supabaseAuthService.getConfigError()}
            </div>
          )}
          <h3 className="text-2xl font-bold text-white tracking-tight">
            {recoveryMode
              ? 'Set New Password'
              : isResettingPassword 
                ? 'Reset Your Password'
                : isVerifying
                  ? verificationChannel === 'email'
                    ? 'Verify Your Email'
                    : 'Confirm Verification Code'
                  : mode === 'register' 
                    ? 'Create Secure Account' 
                    : 'Sign In to Your Sanctuary'}
          </h3>
          <p className="text-xs text-slate-400">
            {recoveryMode
              ? 'Choose a strong new password (at least 8 characters) to complete account recovery.'
              : isResettingPassword
                ? 'Receive an authenticated reset link dispatched to your registered email.'
                : isVerifying
                  ? verificationChannel === 'email'
                    ? 'Confirm your email address via Supabase Auth before accessing protected features.'
                    : `Enter the code sent to your ${verificationChannel}.`
                  : mode === 'register'
                    ? 'Configure language, verified credentials, and age safeguards.'
                    : 'Access your sovereign learning roadmaps, chapter notes, and chakra sessions.'}
          </p>
        </div>

        {/* Error notification */}
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        {/* Success notification */}
        {(successNotice || resetSuccessMessage) && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2.5 text-xs text-emerald-300">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{successNotice || resetSuccessMessage}</span>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* VIEW 0: PASSWORD RECOVERY — SET NEW PASSWORD */}
        {/* ------------------------------------------------------------- */}
        {recoveryMode && (
          <form onSubmit={handleUpdateRecoveredPassword} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                New Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full pl-9 pr-3 py-2 bg-black/40 border border-white/10 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Confirm New Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full pl-9 pr-3 py-2 bg-black/40 border border-white/10 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-medium text-sm transition-all shadow-md shadow-violet-950/40"
            >
              {loading ? 'Updating Password...' : 'Update Password'}
            </button>
          </form>
        )}

        {/* ------------------------------------------------------------- */}
        {/* VIEW 1: EMAIL VERIFICATION LINK / RESEND / OPTIONAL OTP CODE */}
        {/* ------------------------------------------------------------- */}
        {!recoveryMode && !isResettingPassword && isVerifying && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-violet-950/20 border border-violet-500/30 space-y-2.5">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="text-violet-300 font-semibold flex items-center gap-1.5">
                  {verificationChannel === 'email' ? <Mail className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                  <span>
                    {verificationChannel === 'email' ? 'Email Verification Required' : 'SMS Verification Required'}
                  </span>
                </span>
                {contactValue && (
                  <span className="text-slate-300 font-mono text-[11px] truncate max-w-[200px]">
                    {contactValue}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {providerStatus ||
                  (verificationChannel === 'email'
                    ? 'Open your email inbox and click the Supabase confirmation link we sent you. If the link expired, enter your email below to resend a new verification link.'
                    : 'Enter the verification code sent to your phone.')}
              </p>

              {/* Developer Test Code Notice (only when local fallback without Supabase is active) */}
              {testCodeNotice && (
                <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center justify-between">
                  <span className="font-mono">Server Verification Code: <strong>{testCodeNotice}</strong></span>
                  <button
                    type="button"
                    onClick={() => setVerificationCode(testCodeNotice)}
                    className="text-[11px] underline hover:text-white"
                  >
                    Auto-Fill
                  </button>
                </div>
              )}
            </div>

            {/* Editable email field so users arriving from expired links can request a fresh email */}
            {verificationChannel === 'email' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Verification Email Address
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    type="email"
                    value={contactValue}
                    onChange={(e) => setContactValue(e.target.value)}
                    placeholder="learner@example.com"
                    className="w-full pl-9 pr-3 py-2 bg-black/40 border border-white/10 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>
            )}

            {/* Primary Actions for Email Confirmation Link Workflow */}
            {verificationChannel === 'email' && supabaseAuthService.isConfigured() && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleCheckVerificationStatus}
                  className="w-full py-2.5 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-medium text-sm transition-all shadow-md shadow-violet-950/40 flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{loading ? 'Checking Status...' : "I've Verified — Continue"}</span>
                </button>

                <button
                  type="button"
                  disabled={resendCooldown > 0 || loading || !contactValue.trim()}
                  onClick={handleResendCode}
                  className="w-full py-2 px-4 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 border border-white/10 text-slate-200 text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    {resendCooldown > 0
                      ? `Resend Verification Email in ${resendCooldown}s`
                      : 'Resend Verification Email'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowOtpInput(prev => !prev)}
                  className="w-full text-center text-[11px] text-slate-400 hover:text-violet-300 transition-colors pt-1"
                >
                  {showOtpInput ? 'Hide 6-digit code entry' : 'Have a 6-digit OTP code from your email instead?'}
                </button>
              </div>
            )}

            {/* Optional 6-Digit OTP Form (required for SMS or unconfigured fallback, optional for email) */}
            {(showOtpInput || verificationChannel === 'phone' || !supabaseAuthService.isConfigured()) && (
              <form onSubmit={handleConfirmVerification} className="space-y-3 pt-2 border-t border-white/[0.06]">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Enter 6-Digit Verification Code
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                      <KeyRound className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      maxLength={8}
                      required
                      value={verificationCode}
                      onChange={(e) => setVerificationCode(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder="123456"
                      className="w-full pl-9 pr-3 py-2 bg-black/40 border border-white/10 rounded-lg text-lg text-white font-mono tracking-widest placeholder-slate-600 focus:outline-none focus:border-violet-500"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || verificationCode.length < 6}
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-medium text-xs transition-all"
                >
                  {loading ? 'Verifying Code...' : 'Verify Code & Activate Account'}
                </button>

                {verificationChannel === 'phone' && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={resendCooldown > 0 || loading}
                      onClick={handleResendCode}
                      className="text-xs text-violet-400 hover:text-violet-300 disabled:opacity-50 flex items-center gap-1 font-mono"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend SMS Code'}</span>
                    </button>
                  </div>
                )}
              </form>
            )}

            <div className="flex items-center justify-between text-xs pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setIsVerifying(false);
                  setShowOtpInput(false);
                  setError(null);
                  onSwitchMode('signin');
                }}
                className="text-slate-400 hover:text-white underline"
              >
                ← Back to Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsVerifying(false);
                  setShowOtpInput(false);
                  setError(null);
                  onSwitchMode('register');
                }}
                className="text-violet-400 hover:text-violet-300 underline"
              >
                Edit Registration Details
              </button>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* VIEW 2: REGISTRATION - INITIAL FORM */}
        {/* ------------------------------------------------------------- */}
        {!recoveryMode && mode === 'register' && !isVerifying && (
          <form onSubmit={handleInitiateRegistration} className="space-y-3.5 max-h-[70vh] overflow-y-auto pr-1">
            
            {/* Display Name & Username */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Display Name
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <User className="w-3.5 h-3.5" />
                  </div>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Sandeep Elangovan"
                    className="w-full pl-8 pr-2.5 py-1.5 bg-black/40 border border-white/10 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Username
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <span className="text-xs font-mono">@</span>
                  </div>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                    placeholder="sandeep_e"
                    className="w-full pl-8 pr-2.5 py-1.5 bg-black/40 border border-white/10 rounded-lg text-xs text-white font-mono placeholder-slate-500 focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>
            </div>

            {/* Verification Channel Choice (Email vs Phone) */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Verification Channel Choice
              </label>
              <div className="grid grid-cols-2 gap-2 mb-2">
                <button
                  type="button"
                  onClick={() => { setVerificationChannel('email'); setContactValue(''); }}
                  className={`py-1.5 px-3 rounded-lg text-xs font-medium border flex items-center justify-center gap-1.5 transition-all ${
                    verificationChannel === 'email'
                      ? 'bg-violet-600/30 border-violet-500 text-white'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Verify via Email</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setVerificationChannel('phone'); setContactValue(''); }}
                  className={`py-1.5 px-3 rounded-lg text-xs font-medium border flex items-center justify-center gap-1.5 transition-all ${
                    verificationChannel === 'phone'
                      ? 'bg-violet-600/30 border-violet-500 text-white'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Verify via Phone (SMS)</span>
                </button>
              </div>

              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  {verificationChannel === 'email' ? <Mail className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                </div>
                <input
                  type={verificationChannel === 'email' ? 'email' : 'tel'}
                  required
                  value={contactValue}
                  onChange={(e) => setContactValue(e.target.value)}
                  placeholder={verificationChannel === 'email' ? 'learner@example.com' : '+1 555-0199'}
                  className="w-full pl-9 pr-3 py-2 bg-black/40 border border-white/10 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            {/* Date of Birth & Language */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">
                    Date of Birth
                  </label>
                  <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                    isUnder12 ? 'bg-amber-950 text-amber-300 border border-amber-500/30 font-semibold' : 'text-slate-400'
                  }`}>
                    Age: {calculatedAge}
                  </span>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Calendar className="w-3.5 h-3.5" />
                  </div>
                  <input
                    type="date"
                    required
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-1.5 bg-black/40 border border-white/10 rounded-lg text-xs text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Preferred Language
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Globe className="w-3.5 h-3.5" />
                  </div>
                  <select
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value as LanguageCode)}
                    className="w-full pl-8 pr-2.5 py-1.5 bg-black/40 border border-white/10 rounded-lg text-xs text-white focus:outline-none focus:border-violet-500"
                  >
                    {SUPPORTED_LANGUAGES.map(lang => (
                      <option key={lang.code} value={lang.code} className="bg-slate-900 text-white">
                        {lang.name} ({lang.nativeName})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Child-Safe Mode & Parental Consent Fields if Under 12 */}
            {isUnder12 && (
              <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/30 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs text-amber-300 font-semibold">
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                  <span>Child Safety Engine: Parent/Guardian Authorization Required</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Because you are under 12, strict child-safe learning is enforced. External links, public sharing, and unguided interactions are restricted until parent authorization is verified.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-0.5">Parent / Guardian Name</label>
                    <input
                      type="text"
                      required
                      value={parentName}
                      onChange={e => setParentName(e.target.value)}
                      placeholder="Guardian Full Name"
                      className="w-full p-1.5 bg-black/60 border border-white/10 rounded text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-0.5">Parent Contact (Email / Phone)</label>
                    <input
                      type="text"
                      required
                      value={parentContact}
                      onChange={e => setParentContact(e.target.value)}
                      placeholder="parent@example.com"
                      className="w-full p-1.5 bg-black/60 border border-white/10 rounded text-xs text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Password Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Lock className="w-3.5 h-3.5" />
                  </div>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-8 pr-2.5 py-1.5 bg-black/40 border border-white/10 rounded-lg text-xs text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Confirm Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Lock className="w-3.5 h-3.5" />
                  </div>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-8 pr-2.5 py-1.5 bg-black/40 border border-white/10 rounded-lg text-xs text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-medium text-sm transition-all shadow-md shadow-violet-950/40 mt-1"
            >
              {loading
                ? 'Creating Account & Sending Email...'
                : verificationChannel === 'email'
                  ? 'Create Account & Send Verification Email'
                  : 'Send Verification Code to Phone'}
            </button>
          </form>
        )}

        {/* ------------------------------------------------------------- */}
        {/* VIEW 3: SIGN IN */}
        {/* ------------------------------------------------------------- */}
        {!recoveryMode && !isResettingPassword && !isVerifying && mode === 'signin' && (
          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Email, Phone or Username
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder="learner@example.com or +1 555-0199"
                  className="w-full pl-9 pr-3 py-2 bg-black/40 border border-white/10 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2 bg-black/40 border border-white/10 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setSuccessNotice(null);
                  setContactValue(loginIdentifier.includes('@') ? loginIdentifier.trim() : '');
                  setVerificationChannel('email');
                  setProviderStatus('Enter your registered email address to request a fresh verification link.');
                  setShowOtpInput(false);
                  setIsVerifying(true);
                }}
                className="text-slate-400 hover:text-violet-300 transition-colors underline text-[11px]"
              >
                Resend verification email
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setResetSuccessMessage(null);
                  setIsResettingPassword(true);
                  setResetEmail(loginIdentifier.includes('@') ? loginIdentifier : '');
                }}
                className="text-violet-400 hover:text-violet-300 transition-colors underline"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-medium text-sm transition-all shadow-md shadow-violet-950/40 mt-2"
            >
              {loading ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>
        )}

        {/* ------------------------------------------------------------- */}
        {/* VIEW 4: FORGOT / RESET PASSWORD */}
        {/* ------------------------------------------------------------- */}
        {!recoveryMode && isResettingPassword && (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Registered Email Address
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="learner@example.com"
                  className="w-full pl-9 pr-3 py-2 bg-black/40 border border-white/10 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                Supabase Auth will dispatch a secure single-use password recovery link to your inbox.
              </p>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setIsResettingPassword(false);
                  setError(null);
                  setResetSuccessMessage(null);
                }}
                className="w-1/3 py-2 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-slate-300 text-xs font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="w-2/3 py-2 px-3 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-medium transition-colors shadow-sm"
              >
                {loading ? 'Dispatching...' : 'Send Recovery Link'}
              </button>
            </div>
          </form>
        )}

        {/* Footer switch */}
        {!recoveryMode && (
          <div className="mt-5 pt-4 border-t border-white/[0.08] text-center text-xs text-slate-400">
            {mode === 'register' ? (
              <p>
                Already verified and have an account?{' '}
                <button
                  type="button"
                  onClick={() => { resetState(); setIsResettingPassword(false); onSwitchMode('signin'); }}
                  className="text-violet-400 hover:text-violet-300 font-medium ml-1 transition-colors"
                >
                  Sign In
                </button>
              </p>
            ) : (
              <p>
                New to SAN_R-10?{' '}
                <button
                  type="button"
                  onClick={() => { resetState(); setIsResettingPassword(false); onSwitchMode('register'); }}
                  className="text-violet-400 hover:text-violet-300 font-medium ml-1 transition-colors"
                >
                  Create Account & Verify
                </button>
              </p>
            )}
          </div>
        )}

      </div>
    </div>
  );
};
