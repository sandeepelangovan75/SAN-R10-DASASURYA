import { supabase, isSupabaseConfigured, sanitizeSafeUrl } from './supabaseClient';
import {
  AuditLogEntry,
  Bookmark,
  CalendarEvent,
  ChakraSession,
  ConsentRecord,
  ContentDraft,
  ConversationSession,
  DailyHabit,
  ExplicitUserMemory,
  LanguagePreferences,
  MultilingualRoadmap,
  ParentalConsentRecord,
  RavanaMindAnalysis,
  SanCreditRecord,
  UserNote,
  UserProfile,
  UserProgress,
  WellnessJournalEntry,
} from '../types';

export interface UploadedDocumentRecord {
  id: string;
  userId: string;
  title: string;
  filename: string;
  bucketId: 'user-documents' | 'avatars';
  storagePath: string;
  mimeType: string;
  fileSize: number;
  isAuthorized: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HydratedUserData {
  profile: UserProfile | null;
  preferences: LanguagePreferences | null;
  progress: UserProgress | null;
  roadmaps: MultilingualRoadmap[];
  notes: UserNote[];
  bookmarks: Bookmark[];
  calendarEvents: CalendarEvent[];
  habits: DailyHabit[];
  creditsHistory: SanCreditRecord[];
  ravanaMind: RavanaMindAnalysis[];
  chakraSessions: ChakraSession[];
  wellnessEntries: WellnessJournalEntry[];
  conversations: ConversationSession[];
  memories: ExplicitUserMemory[];
}

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    String(error.message || '').includes('schema cache')
  );
}

function logDbError(context: string, error: any) {
  if (isMissingTableError(error)) return;
  console.warn(`Supabase DB [${context}]:`, error?.message || error);
}

export const supabaseDbService = {
  isConfigured(): boolean {
    return isSupabaseConfigured();
  },

  async checkHealth(): Promise<{
    configured: boolean;
    authReachable: boolean;
    databaseReachable: boolean;
    schemaMissing: boolean;
    message: string;
  }> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        authReachable: false,
        databaseReachable: false,
        schemaMissing: false,
        message: 'Supabase environment variables are not configured.',
      };
    }

    try {
      const { error: sessionErr } = await supabase.auth.getSession();
      const { error: dbErr } = await supabase.from('profiles').select('id').limit(1);

      if (dbErr) {
        if (isMissingTableError(dbErr)) {
          return {
            configured: true,
            authReachable: !sessionErr,
            databaseReachable: true,
            schemaMissing: true,
            message: 'Connected to Supabase, but database tables are missing. Run supabase_schema.sql in the SQL Editor.',
          };
        }
        return {
          configured: true,
          authReachable: !sessionErr,
          databaseReachable: false,
          schemaMissing: false,
          message: dbErr.message || 'Unable to query Supabase database.',
        };
      }

      return {
        configured: true,
        authReachable: !sessionErr,
        databaseReachable: true,
        schemaMissing: false,
        message: 'Supabase Auth and database tables are reachable.',
      };
    } catch (err: any) {
      return {
        configured: true,
        authReachable: false,
        databaseReachable: false,
        schemaMissing: false,
        message: err?.message || 'Network error while connecting to Supabase.',
      };
    }
  },

  // --------------------------------------------------------------------------
  // PROFILES
  // --------------------------------------------------------------------------
  async getProfile(userId: string): Promise<UserProfile | null> {
    if (!this.isConfigured() || !userId) return null;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error || !data) {
        if (error) logDbError('getProfile', error);
        return null;
      }

      return {
        id: data.id,
        userId: data.id,
        fullName: data.full_name || '',
        username: data.username || '',
        email: data.email || '',
        phone: data.phone || undefined,
        bio: data.bio || '',
        avatarUrl: sanitizeSafeUrl(data.avatar_url) || `https://api.dicebear.com/7.x/shapes/svg?seed=${encodeURIComponent(data.username || 'user')}`,
        interests: Array.isArray(data.interests) ? data.interests : ['Knowledge', 'Wellness', 'Strategy'],
        preferredHeads: Array.isArray(data.preferred_heads) ? data.preferred_heads : ['head-01-knowledge'],
        learningGoals: data.learning_goals || '',
        skillLevel: data.skill_level || 'Foundational',
        occupation: data.occupation || undefined,
        studyCareerGoal: data.study_career_goal || undefined,
        preferredSchedule: data.preferred_schedule || '30 mins/day',
        timeZone: data.time_zone || undefined,
        accessibilityPreferences: data.accessibility_preferences || undefined,
        dateOfBirth: data.date_of_birth || undefined,
        age: data.age ?? undefined,
        isUnder12: Boolean(data.is_under_12),
        role: data.role || 'learner',
        languagePreferences: data.language_preferences || {
          interfaceLanguage: 'en',
          responseLanguage: 'en',
          learningLanguage: 'en',
        },
        createdAt: data.created_at || new Date().toISOString(),
        updatedAt: data.updated_at || new Date().toISOString(),
      };
    } catch (err) {
      logDbError('getProfile', err);
      return null;
    }
  },

  async upsertProfile(
    profile: Partial<UserProfile> & { userId: string },
    avatarStoragePath?: string
  ): Promise<boolean> {
    if (!this.isConfigured() || !profile.userId) return false;

    const payload: Record<string, any> = {
      id: profile.userId,
      full_name: profile.fullName,
      username: profile.username?.toLowerCase(),
      email: profile.email?.toLowerCase(),
      phone: profile.phone ?? null,
      bio: profile.bio ?? '',
      avatar_url: sanitizeSafeUrl(profile.avatarUrl),
      occupation: profile.occupation ?? '',
      study_career_goal: profile.studyCareerGoal ?? '',
      time_zone: profile.timeZone ?? 'UTC',
      date_of_birth: profile.dateOfBirth || null,
      age: profile.age ?? null,
      is_under_12: Boolean(profile.isUnder12),
      interests: profile.interests,
      preferred_heads: profile.preferredHeads,
      learning_goals: profile.learningGoals ?? '',
      skill_level: profile.skillLevel || 'Foundational',
      preferred_schedule: profile.preferredSchedule || '30 mins/day',
      accessibility_preferences: profile.accessibilityPreferences,
      language_preferences: profile.languagePreferences,
      updated_at: new Date().toISOString(),
    };
    if (avatarStoragePath !== undefined) {
      payload.avatar_storage_path = avatarStoragePath;
    }

    try {
      const { error } = await supabase.from('profiles').upsert(payload, { onConflict: 'id' });
      if (error) {
        logDbError('upsertProfile', error);
        return false;
      }
      return true;
    } catch (err) {
      logDbError('upsertProfile', err);
      return false;
    }
  },

  async updateAvatarUrl(userId: string, avatarUrl: string, storagePath: string): Promise<boolean> {
    if (!this.isConfigured() || !userId) return false;
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          avatar_url: sanitizeSafeUrl(avatarUrl),
          avatar_storage_path: storagePath,
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId);
      if (error) {
        logDbError('updateAvatarUrl', error);
        return false;
      }
      return true;
    } catch (err) {
      logDbError('updateAvatarUrl', err);
      return false;
    }
  },

  async getProfileBundle(userId: string): Promise<{
    profile: UserProfile | null;
    avatarStoragePath: string;
    parentalConsent?: ParentalConsentRecord;
    consentRecords?: ConsentRecord[];
  }> {
    if (!this.isConfigured() || !userId) {
      return { profile: null, avatarStoragePath: '' };
    }
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error || !data) {
        if (error) logDbError('getProfileBundle', error);
        return { profile: null, avatarStoragePath: '' };
      }

      const profile = await this.getProfile(userId);
      return {
        profile,
        avatarStoragePath: data.avatar_storage_path || '',
        parentalConsent: data.parental_consent || undefined,
        consentRecords: Array.isArray(data.consent_records) ? data.consent_records : undefined,
      };
    } catch (err) {
      logDbError('getProfileBundle', err);
      return { profile: null, avatarStoragePath: '' };
    }
  },

  async updateParentalConsent(userId: string, consent: ParentalConsentRecord): Promise<{ success: boolean; error?: string }> {
    if (!this.isConfigured() || !userId) return { success: false, error: 'Supabase is not configured.' };
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ parental_consent: consent, updated_at: new Date().toISOString() })
        .eq('id', userId);
      if (error) {
        logDbError('updateParentalConsent', error);
        return { success: false, error: error.message };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update parental controls.' };
    }
  },

  async updateConsentRecords(userId: string, records: ConsentRecord[]): Promise<{ success: boolean; error?: string }> {
    if (!this.isConfigured() || !userId) return { success: false, error: 'Supabase is not configured.' };
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ consent_records: records, updated_at: new Date().toISOString() })
        .eq('id', userId);
      if (error) {
        logDbError('updateConsentRecords', error);
        return { success: false, error: error.message };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update consent records.' };
    }
  },

  // --------------------------------------------------------------------------
  // USER PREFERENCES
  // --------------------------------------------------------------------------
  async getUserPreferences(userId: string): Promise<LanguagePreferences | null> {
    if (!this.isConfigured() || !userId) return null;
    try {
      const { data, error } = await supabase
        .from('user_preferences')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error || !data) return null;
      return {
        interfaceLanguage: data.interface_language || 'en',
        responseLanguage: data.response_language || 'en',
        learningLanguage: data.learning_language || 'en',
      };
    } catch {
      return null;
    }
  },

  async saveUserPreferences(userId: string, prefs: LanguagePreferences): Promise<boolean> {
    if (!this.isConfigured() || !userId) return false;
    try {
      const { error } = await supabase
        .from('user_preferences')
        .upsert(
          {
            user_id: userId,
            interface_language: prefs.interfaceLanguage,
            response_language: prefs.responseLanguage,
            learning_language: prefs.learningLanguage,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        );

      await supabase
        .from('profiles')
        .update({ language_preferences: prefs, updated_at: new Date().toISOString() })
        .eq('id', userId);

      if (error) logDbError('saveUserPreferences', error);
      return !error;
    } catch (err) {
      logDbError('saveUserPreferences', err);
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // LEARNING PROGRESS
  // --------------------------------------------------------------------------
  async getProgress(userId: string): Promise<UserProgress | null> {
    if (!this.isConfigured() || !userId) return null;
    try {
      const { data, error } = await supabase
        .from('learning_progress')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error || !data) return null;
      return {
        userId: data.user_id,
        chapterProgress: data.chapter_progress || {},
        lastActiveChapterId: data.last_active_chapter_id || 'chap-01-first-principles',
        lastActiveHeadId: data.last_active_head_id || 'head-01-knowledge',
        streakDays: data.streak_days || 1,
        lastActiveDate: data.last_active_date || new Date().toISOString().split('T')[0],
        totalReadingMinutes: data.total_reading_minutes || 0,
      };
    } catch {
      return null;
    }
  },

  async upsertProgress(progress: UserProgress): Promise<boolean> {
    if (!this.isConfigured() || !progress.userId) return false;
    try {
      const { error } = await supabase
        .from('learning_progress')
        .upsert(
          {
            user_id: progress.userId,
            chapter_progress: progress.chapterProgress,
            last_active_chapter_id: progress.lastActiveChapterId,
            last_active_head_id: progress.lastActiveHeadId,
            streak_days: progress.streakDays,
            last_active_date: progress.lastActiveDate,
            total_reading_minutes: progress.totalReadingMinutes,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        );
      if (error) logDbError('upsertProgress', error);
      return !error;
    } catch {
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // LEARNING ROADMAPS
  // --------------------------------------------------------------------------
  async getRoadmaps(userId: string): Promise<MultilingualRoadmap[]> {
    if (!this.isConfigured() || !userId) return [];
    try {
      const { data, error } = await supabase
        .from('learning_roadmaps')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error || !data) return [];
      return data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        goal: d.goal,
        targetLanguage: d.target_language,
        explanationLevel: d.explanation_level,
        currentKnowledge: d.current_knowledge,
        availableMinutesPerDay: d.available_minutes_per_day,
        targetDeadlineWeeks: d.target_deadline_weeks,
        isAgeAppropriate: Boolean(d.is_age_appropriate),
        stages: Array.isArray(d.stages) ? d.stages : [],
        createdAt: d.created_at,
      }));
    } catch {
      return [];
    }
  },

  async saveRoadmap(roadmap: MultilingualRoadmap): Promise<boolean> {
    if (!this.isConfigured() || !roadmap.userId) return false;
    try {
      const { error } = await supabase.from('learning_roadmaps').upsert(
        {
          id: roadmap.id,
          user_id: roadmap.userId,
          goal: roadmap.goal,
          target_language: roadmap.targetLanguage,
          explanation_level: roadmap.explanationLevel,
          current_knowledge: roadmap.currentKnowledge,
          available_minutes_per_day: roadmap.availableMinutesPerDay,
          target_deadline_weeks: roadmap.targetDeadlineWeeks,
          is_age_appropriate: roadmap.isAgeAppropriate,
          stages: roadmap.stages,
          created_at: roadmap.createdAt,
        },
        { onConflict: 'id' }
      );
      if (error) logDbError('saveRoadmap', error);
      return !error;
    } catch {
      return false;
    }
  },

  async deleteRoadmap(roadmapId: string): Promise<boolean> {
    if (!this.isConfigured() || !roadmapId) return false;
    try {
      const { error } = await supabase.from('learning_roadmaps').delete().eq('id', roadmapId);
      if (error) logDbError('deleteRoadmap', error);
      return !error;
    } catch {
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // ACTIVITY HISTORY / SAN CREDITS
  // --------------------------------------------------------------------------
  async addActivityRecord(userId: string, amount: number, action: string, id?: string): Promise<boolean> {
    if (!this.isConfigured() || !userId) return false;
    try {
      const { error } = await supabase.from('activity_history').insert({
        id: id || 'act_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        user_id: userId,
        amount,
        action,
        created_at: new Date().toISOString(),
      });
      if (error) logDbError('addActivityRecord', error);
      return !error;
    } catch {
      return false;
    }
  },

  async getActivityRecords(userId: string): Promise<SanCreditRecord[]> {
    if (!this.isConfigured() || !userId) return [];
    try {
      const { data, error } = await supabase
        .from('activity_history')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error || !data) return [];
      return data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        amount: d.amount,
        action: d.action,
        timestamp: d.created_at,
      }));
    } catch {
      return [];
    }
  },

  // --------------------------------------------------------------------------
  // USER NOTES
  // --------------------------------------------------------------------------
  async getNotes(userId: string): Promise<UserNote[]> {
    if (!this.isConfigured() || !userId) return [];
    try {
      const { data, error } = await supabase
        .from('user_notes')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error || !data) return [];
      return data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        chapterId: d.chapter_id,
        chapterTitle: d.chapter_title,
        headId: d.head_id,
        title: d.title,
        content: d.content,
        createdAt: d.created_at,
        updatedAt: d.updated_at,
      }));
    } catch {
      return [];
    }
  },

  async saveNote(note: UserNote): Promise<boolean> {
    if (!this.isConfigured() || !note.userId) return false;
    try {
      const { error } = await supabase.from('user_notes').upsert(
        {
          id: note.id,
          user_id: note.userId,
          chapter_id: note.chapterId,
          chapter_title: note.chapterTitle,
          head_id: note.headId,
          title: note.title,
          content: note.content,
          created_at: note.createdAt,
          updated_at: note.updatedAt,
        },
        { onConflict: 'id' }
      );
      if (error) logDbError('saveNote', error);
      return !error;
    } catch {
      return false;
    }
  },

  async deleteNote(noteId: string): Promise<boolean> {
    if (!this.isConfigured() || !noteId) return false;
    try {
      const { error } = await supabase.from('user_notes').delete().eq('id', noteId);
      if (error) logDbError('deleteNote', error);
      return !error;
    } catch {
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // BOOKMARKS
  // --------------------------------------------------------------------------
  async getBookmarks(userId: string): Promise<Bookmark[]> {
    if (!this.isConfigured() || !userId) return [];
    try {
      const { data, error } = await supabase
        .from('bookmarks')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error || !data) return [];
      return data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        chapterId: d.chapter_id,
        chapterTitle: d.chapter_title,
        headId: d.head_id,
        headName: d.head_name,
        createdAt: d.created_at,
      }));
    } catch {
      return [];
    }
  },

  async upsertBookmark(bm: Bookmark): Promise<boolean> {
    if (!this.isConfigured() || !bm.userId) return false;
    try {
      const { error } = await supabase.from('bookmarks').upsert(
        {
          id: bm.id,
          user_id: bm.userId,
          chapter_id: bm.chapterId,
          chapter_title: bm.chapterTitle,
          head_id: bm.headId,
          head_name: bm.headName,
          created_at: bm.createdAt,
        },
        { onConflict: 'user_id,chapter_id' }
      );
      if (error) logDbError('upsertBookmark', error);
      return !error;
    } catch {
      return false;
    }
  },

  async deleteBookmark(userId: string, chapterId: string): Promise<boolean> {
    if (!this.isConfigured() || !userId || !chapterId) return false;
    try {
      const { error } = await supabase
        .from('bookmarks')
        .delete()
        .eq('user_id', userId)
        .eq('chapter_id', chapterId);
      if (error) logDbError('deleteBookmark', error);
      return !error;
    } catch {
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // CALENDAR EVENTS
  // --------------------------------------------------------------------------
  async getCalendarEvents(userId: string): Promise<CalendarEvent[]> {
    if (!this.isConfigured() || !userId) return [];
    try {
      const { data, error } = await supabase
        .from('calendar_events')
        .select('*')
        .eq('user_id', userId)
        .order('event_date', { ascending: true });
      if (error || !data) return [];
      return data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        title: d.title,
        type: d.type,
        date: d.event_date,
        time: d.event_time || undefined,
        chapterId: d.chapter_id || undefined,
        isCompleted: Boolean(d.is_completed),
        isMissed: Boolean(d.is_missed),
        notes: d.notes || undefined,
      }));
    } catch {
      return [];
    }
  },

  async upsertCalendarEvent(evt: CalendarEvent): Promise<boolean> {
    if (!this.isConfigured() || !evt.userId) return false;
    try {
      const { error } = await supabase.from('calendar_events').upsert(
        {
          id: evt.id,
          user_id: evt.userId,
          title: evt.title,
          type: evt.type,
          event_date: evt.date,
          event_time: evt.time || null,
          chapter_id: evt.chapterId || null,
          is_completed: evt.isCompleted,
          is_missed: Boolean(evt.isMissed),
          notes: evt.notes || null,
        },
        { onConflict: 'id' }
      );
      if (error) logDbError('upsertCalendarEvent', error);
      return !error;
    } catch {
      return false;
    }
  },

  async deleteCalendarEvent(eventId: string): Promise<boolean> {
    if (!this.isConfigured() || !eventId) return false;
    try {
      const { error } = await supabase.from('calendar_events').delete().eq('id', eventId);
      if (error) logDbError('deleteCalendarEvent', error);
      return !error;
    } catch {
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // DAILY HABITS
  // --------------------------------------------------------------------------
  async getDailyHabits(userId: string): Promise<DailyHabit[]> {
    if (!this.isConfigured() || !userId) return [];
    try {
      const { data, error } = await supabase
        .from('daily_habits')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true });
      if (error || !data) return [];
      return data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        title: d.title,
        headId: d.head_id,
        targetPerWeek: d.target_per_week,
        completedDays: Array.isArray(d.completed_days) ? d.completed_days : [],
        createdAt: d.created_at,
      }));
    } catch {
      return [];
    }
  },

  async upsertDailyHabit(habit: DailyHabit): Promise<boolean> {
    if (!this.isConfigured() || !habit.userId) return false;
    try {
      const { error } = await supabase.from('daily_habits').upsert(
        {
          id: habit.id,
          user_id: habit.userId,
          title: habit.title,
          head_id: habit.headId,
          target_per_week: habit.targetPerWeek,
          completed_days: habit.completedDays,
          created_at: habit.createdAt,
        },
        { onConflict: 'id' }
      );
      if (error) logDbError('upsertDailyHabit', error);
      return !error;
    } catch {
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // RAVANA MIND ANALYSES
  // --------------------------------------------------------------------------
  async getRavanaMindAnalyses(userId: string): Promise<RavanaMindAnalysis[]> {
    if (!this.isConfigured() || !userId) return [];
    try {
      const { data, error } = await supabase
        .from('ravana_mind_analyses')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error || !data) return [];
      return data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        problem: d.problem,
        userGoal: d.user_goal || undefined,
        facts: d.facts || [],
        assumptions: d.assumptions || [],
        unknowns: d.unknowns || [],
        selectedHeads: Array.isArray(d.selected_heads) ? d.selected_heads : [],
        analysisText: d.analysis_text || '',
        approaches: d.approaches || [],
        actionPlan: d.action_plan || [],
        userDecision: d.user_decision || undefined,
        reflectionNotes: d.reflection_notes || undefined,
        createdAt: d.created_at,
      }));
    } catch {
      return [];
    }
  },

  async saveRavanaMindAnalysis(analysis: RavanaMindAnalysis): Promise<boolean> {
    if (!this.isConfigured() || !analysis.userId) return false;
    try {
      const { error } = await supabase.from('ravana_mind_analyses').upsert(
        {
          id: analysis.id,
          user_id: analysis.userId,
          problem: analysis.problem,
          user_goal: analysis.userGoal || null,
          facts: analysis.facts || [],
          assumptions: analysis.assumptions || [],
          unknowns: analysis.unknowns || [],
          selected_heads: analysis.selectedHeads,
          analysis_text: analysis.analysisText,
          approaches: analysis.approaches || [],
          action_plan: analysis.actionPlan || [],
          user_decision: analysis.userDecision || null,
          reflection_notes: analysis.reflectionNotes || null,
          created_at: analysis.createdAt,
        },
        { onConflict: 'id' }
      );
      if (error) logDbError('saveRavanaMindAnalysis', error);
      return !error;
    } catch {
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // CHAKRA SESSIONS & WELLNESS JOURNAL
  // --------------------------------------------------------------------------
  async getChakraSessions(userId: string): Promise<ChakraSession[]> {
    if (!this.isConfigured() || !userId) return [];
    try {
      const { data, error } = await supabase
        .from('chakra_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error || !data) return [];
      return data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        chakraId: d.chakra_id,
        durationMinutes: d.duration_minutes,
        guidanceStyle: d.guidance_style,
        language: d.language,
        completedDurationSeconds: d.completed_duration_seconds,
        completed: Boolean(d.completed),
        terminatedEarly: Boolean(d.terminated_early),
        date: d.session_date,
        reflectionNote: d.reflection_note || undefined,
      }));
    } catch {
      return [];
    }
  },

  async saveChakraSession(session: ChakraSession): Promise<boolean> {
    if (!this.isConfigured() || !session.userId) return false;
    try {
      const { error } = await supabase.from('chakra_sessions').upsert(
        {
          id: session.id,
          user_id: session.userId,
          chakra_id: session.chakraId,
          duration_minutes: session.durationMinutes,
          guidance_style: session.guidanceStyle,
          language: session.language,
          completed_duration_seconds: session.completedDurationSeconds,
          completed: session.completed,
          terminated_early: session.terminatedEarly,
          session_date: session.date,
          reflection_note: session.reflectionNote || null,
        },
        { onConflict: 'id' }
      );
      if (error) logDbError('saveChakraSession', error);
      return !error;
    } catch {
      return false;
    }
  },

  async getWellnessEntries(userId: string): Promise<WellnessJournalEntry[]> {
    if (!this.isConfigured() || !userId) return [];
    try {
      const { data, error } = await supabase
        .from('wellness_journal_entries')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error || !data) return [];
      return data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        chakraId: d.chakra_id || undefined,
        chakraName: d.chakra_name || undefined,
        focusRating: d.focus_rating,
        calmnessRating: d.calmness_rating,
        voluntaryReflection: d.voluntary_reflection || '',
        date: d.entry_date,
        private: Boolean(d.is_private),
      }));
    } catch {
      return [];
    }
  },

  async saveWellnessEntry(entry: WellnessJournalEntry): Promise<boolean> {
    if (!this.isConfigured() || !entry.userId) return false;
    try {
      const { error } = await supabase.from('wellness_journal_entries').upsert(
        {
          id: entry.id,
          user_id: entry.userId,
          chakra_id: entry.chakraId || null,
          chakra_name: entry.chakraName || null,
          focus_rating: entry.focusRating,
          calmness_rating: entry.calmnessRating,
          voluntary_reflection: entry.voluntaryReflection,
          entry_date: entry.date,
          is_private: entry.private,
        },
        { onConflict: 'id' }
      );
      if (error) logDbError('saveWellnessEntry', error);
      return !error;
    } catch {
      return false;
    }
  },

  async deleteWellnessEntry(entryId: string): Promise<boolean> {
    if (!this.isConfigured() || !entryId) return false;
    try {
      const { error } = await supabase.from('wellness_journal_entries').delete().eq('id', entryId);
      if (error) logDbError('deleteWellnessEntry', error);
      return !error;
    } catch {
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // CONVERSATIONS & EXPLICIT USER MEMORIES
  // --------------------------------------------------------------------------
  async getConversations(userId: string): Promise<ConversationSession[]> {
    if (!this.isConfigured() || !userId) return [];
    try {
      const { data, error } = await supabase
        .from('conversation_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });
      if (error || !data) return [];
      return data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        title: d.title,
        mode: d.mode,
        messages: Array.isArray(d.messages) ? d.messages : [],
        createdAt: d.created_at,
        updatedAt: d.updated_at,
      }));
    } catch {
      return [];
    }
  },

  async saveConversation(session: ConversationSession): Promise<boolean> {
    if (!this.isConfigured() || !session.userId) return false;
    try {
      const { error } = await supabase.from('conversation_sessions').upsert(
        {
          id: session.id,
          user_id: session.userId,
          title: session.title,
          mode: session.mode,
          messages: session.messages,
          created_at: session.createdAt,
          updated_at: session.updatedAt,
        },
        { onConflict: 'id' }
      );
      if (error) logDbError('saveConversation', error);
      return !error;
    } catch {
      return false;
    }
  },

  async deleteConversation(sessionId: string): Promise<boolean> {
    if (!this.isConfigured() || !sessionId) return false;
    try {
      const { error } = await supabase.from('conversation_sessions').delete().eq('id', sessionId);
      if (error) logDbError('deleteConversation', error);
      return !error;
    } catch {
      return false;
    }
  },

  async getUserMemories(userId: string): Promise<ExplicitUserMemory[]> {
    if (!this.isConfigured() || !userId) return [];
    try {
      const { data, error } = await supabase
        .from('explicit_user_memories')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error || !data) return [];
      return data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        topic: d.topic,
        content: d.content,
        isApproved: Boolean(d.is_approved),
        createdAt: d.created_at,
      }));
    } catch {
      return [];
    }
  },

  async saveExplicitMemory(memory: ExplicitUserMemory): Promise<boolean> {
    if (!this.isConfigured() || !memory.userId) return false;
    try {
      const { error } = await supabase.from('explicit_user_memories').upsert(
        {
          id: memory.id,
          user_id: memory.userId,
          topic: memory.topic,
          content: memory.content,
          is_approved: memory.isApproved,
          created_at: memory.createdAt,
        },
        { onConflict: 'id' }
      );
      if (error) logDbError('saveExplicitMemory', error);
      return !error;
    } catch {
      return false;
    }
  },

  async deleteExplicitMemory(memoryId: string): Promise<boolean> {
    if (!this.isConfigured() || !memoryId) return false;
    try {
      const { error } = await supabase.from('explicit_user_memories').delete().eq('id', memoryId);
      if (error) logDbError('deleteExplicitMemory', error);
      return !error;
    } catch {
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // UPLOADED DOCUMENTS METADATA
  // --------------------------------------------------------------------------
  async getUploadedDocuments(userId: string): Promise<UploadedDocumentRecord[]> {
    if (!this.isConfigured() || !userId) return [];
    try {
      const { data, error } = await supabase
        .from('uploaded_documents')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error || !data) {
        if (error) logDbError('getUploadedDocuments', error);
        return [];
      }
      return data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        title: d.title,
        filename: d.filename,
        bucketId: d.bucket_id,
        storagePath: d.storage_path,
        mimeType: d.mime_type,
        fileSize: d.file_size,
        isAuthorized: Boolean(d.is_authorized),
        createdAt: d.created_at,
        updatedAt: d.updated_at,
      }));
    } catch {
      return [];
    }
  },

  async insertDocumentRecord(doc: {
    userId: string;
    title: string;
    filename: string;
    bucketId: 'user-documents' | 'avatars';
    storagePath: string;
    mimeType: string;
    fileSize: number;
  }): Promise<{ record: UploadedDocumentRecord | null; error?: string }> {
    if (!this.isConfigured() || !doc.userId) {
      return { record: null, error: 'Supabase is not configured.' };
    }
    try {
      const { data, error } = await supabase
        .from('uploaded_documents')
        .insert({
          user_id: doc.userId,
          title: doc.title,
          filename: doc.filename,
          bucket_id: doc.bucketId,
          storage_path: doc.storagePath,
          mime_type: doc.mimeType,
          file_size: doc.fileSize,
          is_authorized: true,
        })
        .select('*')
        .single();

      if (error || !data) {
        logDbError('insertDocumentRecord', error);
        return { record: null, error: error?.message || 'Failed to save document metadata.' };
      }

      return {
        record: {
          id: data.id,
          userId: data.user_id,
          title: data.title,
          filename: data.filename,
          bucketId: data.bucket_id,
          storagePath: data.storage_path,
          mimeType: data.mime_type,
          fileSize: data.file_size,
          isAuthorized: Boolean(data.is_authorized),
          createdAt: data.created_at,
          updatedAt: data.updated_at,
        },
      };
    } catch (err: any) {
      return { record: null, error: err?.message || 'Failed to save document metadata.' };
    }
  },

  async updateDocumentRecord(
    docId: string,
    updates: { title?: string; filename?: string; storagePath?: string; mimeType?: string; fileSize?: number }
  ): Promise<boolean> {
    if (!this.isConfigured() || !docId) return false;
    try {
      const payload: Record<string, any> = { updated_at: new Date().toISOString() };
      if (updates.title !== undefined) payload.title = updates.title;
      if (updates.filename !== undefined) payload.filename = updates.filename;
      if (updates.storagePath !== undefined) payload.storage_path = updates.storagePath;
      if (updates.mimeType !== undefined) payload.mime_type = updates.mimeType;
      if (updates.fileSize !== undefined) payload.file_size = updates.fileSize;

      const { error } = await supabase.from('uploaded_documents').update(payload).eq('id', docId);
      if (error) logDbError('updateDocumentRecord', error);
      return !error;
    } catch {
      return false;
    }
  },

  async deleteDocumentRecord(docId: string): Promise<boolean> {
    if (!this.isConfigured() || !docId) return false;
    try {
      const { error } = await supabase.from('uploaded_documents').delete().eq('id', docId);
      if (error) logDbError('deleteDocumentRecord', error);
      return !error;
    } catch {
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // CONTENT DRAFTS (ADMIN CURRICULUM STUDIO) & AUDIT LOGS
  // --------------------------------------------------------------------------
  async getContentDrafts(): Promise<ContentDraft[]> {
    if (!this.isConfigured()) return [];
    try {
      const { data, error } = await supabase
        .from('content_drafts')
        .select('*')
        .order('updated_at', { ascending: false });
      if (error || !data) {
        if (error) logDbError('getContentDrafts', error);
        return [];
      }
      return data.map((d: any) => ({
        id: d.id,
        headId: d.head_id,
        title: d.title,
        type: d.draft_type,
        content: d.content || {},
        authorId: d.author_id || '',
        authorName: d.author_name || '',
        status: d.status,
        reviewerNotes: d.reviewer_notes || undefined,
        createdAt: d.created_at,
        updatedAt: d.updated_at,
      }));
    } catch {
      return [];
    }
  },

  async saveContentDraft(draft: ContentDraft): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      const { error } = await supabase.from('content_drafts').upsert(
        {
          id: draft.id,
          head_id: draft.headId,
          title: draft.title,
          draft_type: draft.type,
          content: draft.content,
          author_id: draft.authorId || null,
          author_name: draft.authorName,
          status: draft.status,
          reviewer_notes: draft.reviewerNotes || null,
          created_at: draft.createdAt,
          updated_at: draft.updatedAt,
        },
        { onConflict: 'id' }
      );
      if (error) logDbError('saveContentDraft', error);
      return !error;
    } catch {
      return false;
    }
  },

  async deleteContentDraft(draftId: string): Promise<boolean> {
    if (!this.isConfigured() || !draftId) return false;
    try {
      const { error } = await supabase.from('content_drafts').delete().eq('id', draftId);
      if (error) logDbError('deleteContentDraft', error);
      return !error;
    } catch {
      return false;
    }
  },

  async getAuditLogs(limit: number = 100): Promise<AuditLogEntry[]> {
    if (!this.isConfigured()) return [];
    try {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error || !data) return [];
      return data.map((d: any) => ({
        id: d.id,
        timestamp: d.created_at,
        actorId: d.actor_id || '',
        actorEmail: d.actor_email || '',
        actorRole: d.actor_role || 'learner',
        action: d.action,
        resourceType: d.resource_type,
        resourceId: d.resource_id || undefined,
        details: d.details || undefined,
      }));
    } catch {
      return [];
    }
  },

  async recordAuditLog(entry: AuditLogEntry): Promise<boolean> {
    if (!this.isConfigured() || !entry.actorId) return false;
    try {
      const { error } = await supabase.from('audit_logs').insert({
        id: entry.id,
        actor_id: entry.actorId,
        actor_email: entry.actorEmail,
        actor_role: entry.actorRole,
        action: entry.action,
        resource_type: entry.resourceType,
        resource_id: entry.resourceId || null,
        details: entry.details || null,
        created_at: entry.timestamp,
      });
      if (error) logDbError('recordAuditLog', error);
      return !error;
    } catch {
      return false;
    }
  },

  // --------------------------------------------------------------------------
  // HYDRATE ALL USER DATA ON LOGIN / SESSION RESTORE
  // --------------------------------------------------------------------------
  async hydrateAllUserData(userId: string): Promise<HydratedUserData | null> {
    if (!this.isConfigured() || !userId) return null;
    try {
      const [
        profile,
        preferences,
        progress,
        roadmaps,
        notes,
        bookmarks,
        calendarEvents,
        habits,
        creditsHistory,
        ravanaMind,
        chakraSessions,
        wellnessEntries,
        conversations,
        memories,
      ] = await Promise.all([
        this.getProfile(userId),
        this.getUserPreferences(userId),
        this.getProgress(userId),
        this.getRoadmaps(userId),
        this.getNotes(userId),
        this.getBookmarks(userId),
        this.getCalendarEvents(userId),
        this.getDailyHabits(userId),
        this.getActivityRecords(userId),
        this.getRavanaMindAnalyses(userId),
        this.getChakraSessions(userId),
        this.getWellnessEntries(userId),
        this.getConversations(userId),
        this.getUserMemories(userId),
      ]);

      return {
        profile,
        preferences,
        progress,
        roadmaps,
        notes,
        bookmarks,
        calendarEvents,
        habits,
        creditsHistory,
        ravanaMind,
        chakraSessions,
        wellnessEntries,
        conversations,
        memories,
      };
    } catch (err) {
      logDbError('hydrateAllUserData', err);
      return null;
    }
  },

  // --------------------------------------------------------------------------
  // ACCOUNT DATA ERASURE (User-owned tables; auth.users requires Edge Function)
  // --------------------------------------------------------------------------
  async deleteUserData(userId: string): Promise<{ success: boolean; errors: string[] }> {
    const errors: string[] = [];
    if (!this.isConfigured() || !userId) {
      return { success: false, errors: ['Supabase is not configured.'] };
    }

    const userIdTables = [
      'user_notes',
      'bookmarks',
      'calendar_events',
      'daily_habits',
      'ravana_mind_analyses',
      'chakra_sessions',
      'wellness_journal_entries',
      'conversation_sessions',
      'explicit_user_memories',
      'uploaded_documents',
      'learning_roadmaps',
      'learning_progress',
      'user_preferences',
      'activity_history',
    ];

    for (const tbl of userIdTables) {
      try {
        const { error } = await supabase.from(tbl).delete().eq('user_id', userId);
        if (error && !isMissingTableError(error)) {
          errors.push(`${tbl}: ${error.message}`);
        }
      } catch (err: any) {
        errors.push(`${tbl}: ${err?.message || 'delete failed'}`);
      }
    }

    try {
      const { error } = await supabase.from('profiles').delete().eq('id', userId);
      if (error && !isMissingTableError(error)) {
        errors.push(`profiles: ${error.message}`);
      }
    } catch (err: any) {
      errors.push(`profiles: ${err?.message || 'delete failed'}`);
    }

    return { success: errors.length === 0, errors };
  },
};
