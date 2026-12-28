import React, { useState, useEffect, useRef, useCallback } from 'react';
import { storageService } from './services/storageService';
import { supabaseAuthService } from './services/supabaseAuthService';
import { supabaseDbService } from './services/supabaseDbService';
import { supabaseRealtimeService } from './services/supabaseRealtimeService';
import { Bookmark, UserAccount, UserNote, UserProfile, UserProgress } from './types';

// Layout & Public Components
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { LandingPage } from './components/public/LandingPage';

// Auth & Onboarding Components
import { AuthModal } from './components/auth/AuthModal';
import { ProfileSetupModal } from './components/onboarding/ProfileSetupModal';

// App Core Components
import { PersonalDashboard } from './components/dashboard/PersonalDashboard';
import { CurriculumExplorer } from './components/curriculum/CurriculumExplorer';
import { TextbookReader } from './components/reader/TextbookReader';
import { MyDayArchitecture } from './components/myday/MyDayArchitecture';
import { RavanaMindEngine } from './components/ravanamind/RavanaMindEngine';
import { MasteryRoadmap } from './components/roadmap/MasteryRoadmap';
import { LearningDiscoveryView } from './components/discovery/LearningDiscoveryView';
import { LearningCalendar } from './components/calendar/LearningCalendar';
import { SanCreditsView } from './components/credits/SanCreditsView';
import { UserProfileView } from './components/profile/UserProfileView';
import { ChakraAlignmentModule } from './components/chakra/ChakraAlignmentModule';
import { ParentalControlsDashboard } from './components/parental/ParentalControlsDashboard';
import { SecurityPrivacyModule } from './components/security/SecurityPrivacyModule';

// Modals
import { DasasuryaMentorModal } from './components/dasasurya/DasasuryaMentorModal';
import { DailyBriefingModal } from './components/briefing/DailyBriefingModal';
import { AdminCurriculumConsole } from './components/admin/AdminCurriculumConsole';
import { SettingsModal } from './components/settings/SettingsModal';

export default function App() {
  // Authentication & Profile State
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [currentProfile, setCurrentProfile] = useState<UserProfile | null>(null);
  const [userProgress, setUserProgress] = useState<UserProgress | null>(null);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [notes, setNotes] = useState<UserNote[]>([]);
  const [credits, setCredits] = useState<number>(0);

  // Active View Routing
  const [activeView, setActiveView] = useState<string>('home');
  const [activeChapterId, setActiveChapterId] = useState<string>('chap-01-first-principles');

  // Modals
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [authRecoveryMode, setAuthRecoveryMode] = useState(false);
  const [authModalNotice, setAuthModalNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [authVerifyEmail, setAuthVerifyEmail] = useState<string | null>(null);
  const [authShowVerifyView, setAuthShowVerifyView] = useState(false);
  const [authBanner, setAuthBanner] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [dasasuryaOpen, setDasasuryaOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [dasasuryaContext, setDasasuryaContext] = useState<{
    question?: string;
    concept?: string;
    currentHead?: string;
    codeSnippet?: string;
  } | undefined>(undefined);
  const [dailyBriefOpen, setDailyBriefOpen] = useState(false);
  const [adminConsoleOpen, setAdminConsoleOpen] = useState(false);

  // Derived strict verification gate (unverified accounts can never access protected features)
  const isVerifiedUser = Boolean(currentUser && currentUser.isVerified);

  // Refs to prevent concurrent double-hydration and post-unmount timer/state updates
  const hydratingUserIdRef = useRef<string | null>(null);
  const authBannerTimerRef = useRef<number | null>(null);
  const handleClearInitialNotice = useCallback(() => setAuthModalNotice(null), []);

  // Load existing session on mount with Supabase email verification callback & server-side status check
  useEffect(() => {
    let isMounted = true;

    const hydrateVerifiedUser = async (supUser: any, showVerifiedBanner: boolean = false) => {
      if (!isMounted || !supUser) return false;
      if (hydratingUserIdRef.current === supUser.id) {
        return false;
      }
      hydratingUserIdRef.current = supUser.id;
      try {
      if (!supabaseAuthService.isUserVerified(supUser)) {
        await supabaseAuthService.signOut();
        setCurrentUser(null);
        setCurrentProfile(null);
        setActiveView('home');
        setAuthVerifyEmail(supUser?.email || null);
        setAuthShowVerifyView(true);
        setAuthModalNotice({
          type: 'error',
          text: 'Please verify your email address before accessing protected DASASURYA features.',
        });
        setAuthModalOpen(true);
        return false;
      }

      const cloudProfile = await supabaseDbService.getProfile(supUser.id);
      await storageService.hydrateFromCloud(supUser.id);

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
          verificationChannel: supUser.phone && !supUser.email ? 'phone' : 'email',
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
        account.verifiedAt = supUser.email_confirmed_at || supUser.phone_confirmed_at || account.verifiedAt || new Date().toISOString();
        storageService.saveAccount(account);
      }

      storageService.setActiveSession(account.id);
      setCurrentUser(account);
      setCurrentProfile(cloudProfile || storageService.getProfile(account.id));
      refreshUserData(account.id);
        if (!isMounted) return false;
        setAuthModalOpen(false);
        setAuthShowVerifyView(false);
        setAuthRecoveryMode(false);

        if (showVerifiedBanner) {
          setAuthBanner({
            type: 'success',
            text: 'Your email has been verified! Welcome to your DASASURYA dashboard.',
          });
          if (authBannerTimerRef.current) {
            window.clearTimeout(authBannerTimerRef.current);
          }
          authBannerTimerRef.current = window.setTimeout(() => {
            if (isMounted) setAuthBanner(null);
          }, 6000);
        }

        setActiveView('dashboard');
        return true;
      } finally {
        if (hydratingUserIdRef.current === supUser.id) {
          hydratingUserIdRef.current = null;
        }
      }
    };

    async function initSession() {
      // 1. Check Supabase authenticated session and URL verification callbacks
      if (supabaseAuthService.isConfigured()) {
        try {
          const callbackResult = await supabaseAuthService.handleAuthRedirectCallback();

          if (callbackResult.kind === 'error') {
            setAuthMode('signin');
            setAuthShowVerifyView(true);
            setAuthVerifyEmail(callbackResult.email || null);
            setAuthModalNotice({
              type: 'error',
              text: callbackResult.message || 'Verification link is invalid or has expired. Please request a new email below.',
            });
            setAuthModalOpen(true);
            return;
          }

          if (callbackResult.kind === 'recovery') {
            setAuthRecoveryMode(true);
            setAuthShowVerifyView(false);
            setAuthModalNotice({
              type: 'info',
              text: callbackResult.message || 'Recovery link verified. Please set a new password.',
            });
            setAuthModalOpen(true);
            return;
          }

          if (callbackResult.kind === 'email_verified' && callbackResult.user) {
            await hydrateVerifiedUser(callbackResult.user, true);
            return;
          }

          // No URL callback — validate any persisted session directly against Supabase Auth server
          const { session } = await supabaseAuthService.getSession();
          if (session?.user) {
            const { user: serverUser, error: userErr } = await supabaseAuthService.getUser();
            if (userErr || !serverUser) {
              await supabaseAuthService.signOut();
              return;
            }
            await hydrateVerifiedUser(serverUser, false);
          }
        } catch (e) {
          console.warn('Supabase session initialization note:', e);
        }
        return;
      }

      // 2. Fallback to local session only when Supabase is unconfigured
      const user = storageService.getActiveUser();
      if (user) {
        setCurrentUser(user);
        const prof = storageService.getProfile(user.id);
        setCurrentProfile(prof);
        refreshUserData(user.id);
        setActiveView('dashboard');
      }
    }

    initSession();

    // Subscribe to auth state transitions (SIGNED_IN, SIGNED_OUT, PASSWORD_RECOVERY, USER_UPDATED)
    const { data: authListener } = supabaseAuthService.onAuthStateChange(async (event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setAuthRecoveryMode(true);
        setAuthShowVerifyView(false);
        setAuthModalOpen(true);
        return;
      }

      if (event === 'SIGNED_OUT') {
        supabaseRealtimeService.unsubscribe();
        storageService.signOut();
        setCurrentUser(null);
        setCurrentProfile(null);
        setUserProgress(null);
        setBookmarks([]);
        setNotes([]);
        setCredits(0);
        setActiveView('home');
      } else if (event === 'SIGNED_IN' && session?.user) {
        // Confirm real server-side email verification status before granting access
        const { user: serverUser } = await supabaseAuthService.getUser();
        if (serverUser && supabaseAuthService.isUserVerified(serverUser)) {
          await hydrateVerifiedUser(serverUser, false);
        }
      } else if (event === 'USER_UPDATED' && session?.user) {
        const cloudProfile = await supabaseDbService.getProfile(session.user.id);
        if (cloudProfile) {
          setCurrentProfile(cloudProfile);
        }
      }
    });

    return () => {
      isMounted = false;
      if (authBannerTimerRef.current) {
        window.clearTimeout(authBannerTimerRef.current);
        authBannerTimerRef.current = null;
      }
      authListener?.subscription?.unsubscribe();
      supabaseRealtimeService.unsubscribe();
    };
  }, []);

  // Subscribe to Supabase Realtime updates while signed in
  useEffect(() => {
    if (!currentUser?.id || !supabaseRealtimeService.isConfigured()) return;

    const unsubscribe = supabaseRealtimeService.subscribeToUserUpdates(currentUser.id, {
      onDataChange: async () => {
        await storageService.hydrateFromCloud(currentUser.id);
        refreshUserData(currentUser.id);
      },
    });

    return () => {
      unsubscribe();
    };
  }, [currentUser?.id]);

  const refreshUserData = (userId: string) => {
    const prog = storageService.getProgress(userId);
    setUserProgress(prog);
    setBookmarks(storageService.getBookmarks(userId));
    setNotes(storageService.getNotes(userId));
    const creds = storageService.getCredits(userId);
    setCredits(creds.total);
  };

  const handleAuthSuccess = async (user: UserAccount, isNewRegistration: boolean) => {
    if (supabaseAuthService.isConfigured() && !user.isVerified) {
      setAuthVerifyEmail(user.email || null);
      setAuthShowVerifyView(true);
      setAuthModalNotice({
        type: 'error',
        text: 'Please verify your email address before accessing DASASURYA.',
      });
      setAuthModalOpen(true);
      return;
    }

    setCurrentUser(user);
    if (supabaseAuthService.isConfigured() && !isNewRegistration) {
      await storageService.hydrateFromCloud(user.id);
    }
    const prof = storageService.getProfile(user.id);
    setCurrentProfile(prof);
    refreshUserData(user.id);
    setAuthModalOpen(false);
    setAuthRecoveryMode(false);
    setAuthShowVerifyView(false);

    if (isNewRegistration) {
      setOnboardingOpen(true);
    } else {
      setActiveView('dashboard');
    }
  };

  const handleSignOut = async () => {
    try {
      await supabaseAuthService.signOut();
    } catch (e) {}
    storageService.signOut();
    setCurrentUser(null);
    setCurrentProfile(null);
    setUserProgress(null);
    setBookmarks([]);
    setNotes([]);
    setCredits(0);
    setAuthShowVerifyView(false);
    setAuthVerifyEmail(null);
    setActiveView('home');
    setAuthBanner({
      type: 'info',
      text: 'You have been signed out securely.',
    });
    setTimeout(() => setAuthBanner(null), 4000);
  };

  const handleOpenChapter = (chapterId: string) => {
    setActiveChapterId(chapterId);
    setActiveView('reader');
  };

  const handleOpenDasasuryaWithContext = (context: {
    question?: string;
    concept?: string;
    currentHead?: string;
    codeSnippet?: string;
  }) => {
    setDasasuryaContext(context);
    setDasasuryaOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-200 flex flex-col font-sans selection:bg-violet-600/40 selection:text-white">
      
      {/* 3-Zone Navigation Header */}
      {activeView !== 'reader' && (
        <Navbar
          user={isVerifiedUser ? currentUser : null}
          profile={isVerifiedUser ? currentProfile : null}
          credits={credits}
          activeView={activeView}
          onNavigate={(view) => {
            const publicViews = ['home', 'tenheads', 'methodology', 'faq'];
            if (!isVerifiedUser && !publicViews.includes(view)) {
              setAuthShowVerifyView(false);
              setAuthMode('signin');
              setAuthModalOpen(true);
              return;
            }
            if (view === 'home' && isVerifiedUser) {
              setActiveView('dashboard');
            } else {
              setActiveView(view);
            }
          }}
          onOpenAuth={(mode) => {
            setAuthRecoveryMode(false);
            setAuthShowVerifyView(false);
            setAuthMode(mode);
            setAuthModalOpen(true);
          }}
          onSignOut={handleSignOut}
          onOpenDailyBrief={() => setDailyBriefOpen(true)}
          onOpenDasasurya={() => {
            if (!isVerifiedUser) {
              setAuthMode('signin');
              setAuthModalOpen(true);
              return;
            }
            setDasasuryaContext(undefined);
            setDasasuryaOpen(true);
          }}
          onOpenSettings={() => {
            if (!isVerifiedUser) {
              setAuthMode('signin');
              setAuthModalOpen(true);
              return;
            }
            setSettingsModalOpen(true);
          }}
        />
      )}

      {/* Auth Status Banner (Email verified / Sign out confirmation / Errors) */}
      {authBanner && (
        <div className={`px-4 py-2.5 text-xs border-b flex items-center justify-between gap-3 ${
          authBanner.type === 'success'
            ? 'bg-emerald-950/70 border-emerald-500/30 text-emerald-200'
            : authBanner.type === 'error'
            ? 'bg-rose-950/70 border-rose-500/30 text-rose-200'
            : 'bg-violet-950/70 border-violet-500/30 text-violet-200'
        }`}>
          <span className="max-w-5xl mx-auto flex-1 text-center font-medium">{authBanner.text}</span>
          <button
            type="button"
            onClick={() => setAuthBanner(null)}
            className="text-slate-300 hover:text-white px-1.5"
            aria-label="Dismiss message"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main View Router */}
      <div className="flex-1 flex flex-col">
        
        {/* Public Landing Page (also guards any protected view when unauthenticated or unverified) */}
        {!isVerifiedUser && (
          <LandingPage
            onOpenAuth={(mode) => {
              setAuthRecoveryMode(false);
              setAuthShowVerifyView(false);
              setAuthMode(mode);
              setAuthModalOpen(true);
            }}
            onExploreHead={(headId) => {
              setAuthRecoveryMode(false);
              setAuthShowVerifyView(false);
              setAuthMode('register');
              setAuthModalOpen(true);
            }}
          />
        )}

        {/* Authenticated & Verified Dashboard */}
        {activeView === 'dashboard' && isVerifiedUser && currentUser && userProgress && (
          <PersonalDashboard
            user={currentUser}
            profile={currentProfile}
            progress={userProgress}
            bookmarks={bookmarks}
            notes={notes}
            credits={credits}
            onOpenChapter={handleOpenChapter}
            onNavigate={(view) => setActiveView(view)}
            onOpenDasasurya={() => {
              setDasasuryaContext(undefined);
              setDasasuryaOpen(true);
            }}
            onOpenRavanaMind={() => setActiveView('ravanamind')}
          />
        )}

        {/* Authenticated & Verified Protected Views */}
        {isVerifiedUser && currentUser && (
          <>
            {/* Curriculum Explorer */}
            {activeView === 'learn' && (
              <CurriculumExplorer
                user={currentUser}
                onSelectChapter={handleOpenChapter}
                onBackToDashboard={() => setActiveView('dashboard')}
              />
            )}

            {/* Book-Style Digital Reader (THE CORE FEATURE) */}
            {activeView === 'reader' && (
              <TextbookReader
                initialChapterId={activeChapterId}
                user={currentUser}
                onOpenDasasuryaWithContext={handleOpenDasasuryaWithContext}
                onNavigateBack={() => {
                  refreshUserData(currentUser.id);
                  setActiveView('dashboard');
                }}
              />
            )}

            {/* My Day (Calm Sustainable Architecture) */}
            {activeView === 'myday' && userProgress && (
              <MyDayArchitecture
                user={currentUser}
                profile={currentProfile}
                progress={userProgress}
                onOpenChapter={handleOpenChapter}
                onBackToDashboard={() => setActiveView('dashboard')}
              />
            )}

            {/* Ravana Mind (Multi-Perspective Analytical Matrix) */}
            {activeView === 'ravanamind' && (
              <RavanaMindEngine
                user={currentUser}
                onBackToDashboard={() => setActiveView('dashboard')}
              />
            )}

            {/* Intelligent Learning Discovery & Personalized Assessment */}
            {activeView === 'discovery' && (
              <LearningDiscoveryView
                user={currentUser}
                profile={currentProfile}
                onRoadmapApproved={() => setActiveView('roadmap')}
                onBackToDashboard={() => setActiveView('dashboard')}
              />
            )}

            {/* Mastery Roadmap */}
            {activeView === 'roadmap' && userProgress && (
              <MasteryRoadmap
                user={currentUser}
                profile={currentProfile}
                progress={userProgress}
                onSelectChapter={handleOpenChapter}
                onOpenDiscovery={() => setActiveView('discovery')}
                onBackToDashboard={() => setActiveView('dashboard')}
              />
            )}

            {/* Integrated Learning Calendar */}
            {activeView === 'calendar' && (
              <LearningCalendar
                user={currentUser}
                onOpenChapter={handleOpenChapter}
                onBackToDashboard={() => setActiveView('dashboard')}
              />
            )}

            {/* SAN Credits & Ethical Progression */}
            {activeView === 'credits' && (
              <SanCreditsView
                user={currentUser}
                onBackToDashboard={() => setActiveView('dashboard')}
              />
            )}

            {/* User Profile & Journal */}
            {activeView === 'profile' && currentProfile && userProgress && (
              <UserProfileView
                user={currentUser}
                profile={currentProfile}
                progress={userProgress}
                bookmarks={bookmarks}
                notes={notes}
                credits={credits}
                onUpdateProfile={(updated) => {
                  setCurrentProfile(updated);
                  storageService.saveProfile(updated);
                }}
                onOpenChapter={handleOpenChapter}
                onBackToDashboard={() => setActiveView('dashboard')}
              />
            )}

            {/* CHAKRA Alignment Module (Head 03 & Vitality Centers) */}
            {activeView === 'chakra' && (
              <ChakraAlignmentModule
                user={currentUser}
                profile={currentProfile}
                onBackToDashboard={() => setActiveView('dashboard')}
              />
            )}

            {/* Child Safety & Parental Authorization Controls */}
            {activeView === 'parental' && (
              <ParentalControlsDashboard
                user={currentUser}
                profile={currentProfile}
                onUpdateUser={(updatedUser) => {
                  setCurrentUser(updatedUser);
                  storageService.saveAccount(updatedUser);
                }}
                onAccountDeleted={handleSignOut}
                onBackToDashboard={() => setActiveView('dashboard')}
              />
            )}

            {/* Security, Privacy & Independent Language Preferences */}
            {activeView === 'security' && (
              <SecurityPrivacyModule
                user={currentUser}
                profile={currentProfile}
                onUpdateUser={(updatedUser) => {
                  setCurrentUser(updatedUser);
                  storageService.saveAccount(updatedUser);
                }}
                onAccountDeleted={handleSignOut}
                onBackToDashboard={() => setActiveView('dashboard')}
              />
            )}
          </>
        )}

      </div>

      {/* Footer (Quiet, ethical notices, discreet curator link) */}
      {activeView !== 'reader' && (
        <Footer
          onNavigate={(view) => {
            const publicViews = ['home', 'tenheads', 'methodology', 'faq'];
            if (!isVerifiedUser && !publicViews.includes(view)) {
              setAuthShowVerifyView(false);
              setAuthMode('signin');
              setAuthModalOpen(true);
              return;
            }
            setActiveView(view);
          }}
          onOpenAdmin={() => setAdminConsoleOpen(true)}
        />
      )}

      {/* Auth Modal (Real Registration, Email Verification, Sign In & Password Recovery) */}
      <AuthModal
        isOpen={authModalOpen}
        mode={authMode}
        recoveryMode={authRecoveryMode}
        initialNotice={authModalNotice}
        initialVerifyEmail={authVerifyEmail}
        initialShowVerifyView={authShowVerifyView}
        onClearInitialNotice={handleClearInitialNotice}
        onClose={() => {
          setAuthModalOpen(false);
          setAuthRecoveryMode(false);
          setAuthShowVerifyView(false);
        }}
        onSuccess={handleAuthSuccess}
        onSwitchMode={(mode) => {
          setAuthRecoveryMode(false);
          setAuthShowVerifyView(false);
          setAuthMode(mode);
        }}
        onRecoveryComplete={() => {
          setAuthRecoveryMode(false);
        }}
      />

      {/* Guided Profile Onboarding Modal */}
      {isVerifiedUser && currentUser && (
        <ProfileSetupModal
          user={currentUser}
          isOpen={onboardingOpen}
          onComplete={(profile) => {
            setCurrentProfile(profile);
            setOnboardingOpen(false);
            refreshUserData(currentUser.id);
            setActiveView('dashboard');
          }}
        />
      )}

      {/* Dasasurya Socratic Mentor Modal */}
      {isVerifiedUser && currentUser && userProgress && (
        <DasasuryaMentorModal
          isOpen={dasasuryaOpen}
          onClose={() => setDasasuryaOpen(false)}
          user={currentUser}
          profile={currentProfile}
          progress={userProgress}
          context={dasasuryaContext}
        />
      )}

      {/* Daily Briefing Modal */}
      <DailyBriefingModal
        isOpen={dailyBriefOpen}
        onClose={() => setDailyBriefOpen(false)}
        userInterests={currentProfile?.interests || []}
      />

      {/* Curator Administration Portal (Separated from normal flow) */}
      {adminConsoleOpen && (
        <AdminCurriculumConsole
          user={isVerifiedUser ? currentUser : null}
          profile={isVerifiedUser ? currentProfile : null}
          onClose={() => setAdminConsoleOpen(false)}
        />
      )}

      {/* Global Language & Preferences Settings Modal */}
      {isVerifiedUser && currentUser && (
        <SettingsModal
          isOpen={settingsModalOpen}
          onClose={() => setSettingsModalOpen(false)}
          user={currentUser}
          profile={currentProfile}
          onUpdateUser={(updatedUser) => {
            setCurrentUser(updatedUser);
            storageService.saveAccount(updatedUser);
          }}
        />
      )}

    </div>
  );
}
