-- ============================================================================
-- DASASURYA / SAN_R-10 — COMPLETE SUPABASE POSTGRESQL DATABASE SETUP
-- ============================================================================
-- Project: SAN-R10-DASASURYA
-- Execution: Supabase Dashboard -> SQL Editor -> New Query -> Paste & Run
-- Idempotent: Safe to re-run on an existing or brand-new database.
--
-- EXECUTION ORDER:
--   1.  Extensions
--   2.  Generic timestamp utility function (no table dependencies)
--   3.  All 17 application tables (PKs, FKs, CHECK constraints, indexes)
--   4.  Security helper functions & profile-protection trigger
--   5.  Automatic signup provisioning trigger on auth.users
--   6.  Updated-at triggers on mutable tables
--   7.  Row Level Security (RLS) enablement & policies on all 17 tables
--   8.  Explicit table privileges (revoke anon access to private tables)
--   9.  Supabase Storage buckets ('avatars', 'user-documents') & RLS policies
--   10. Supabase Realtime publication setup (10 live-synced tables)
--   11. Post-run verification queries (commented)
-- ============================================================================

-- ============================================================================
-- 1. EXTENSIONS
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 2. GENERIC UTILITY FUNCTION (updated_at)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 3. APPLICATION TABLES (17 tables matching DasaSurya codebase)
-- ============================================================================

-- 3.1 public.profiles
-- Personal profile, learning preferences, age safeguards, and role.
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  username TEXT UNIQUE,
  email TEXT,
  phone TEXT,
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  avatar_storage_path TEXT NOT NULL DEFAULT '',
  occupation TEXT NOT NULL DEFAULT '',
  study_career_goal TEXT NOT NULL DEFAULT '',
  time_zone TEXT NOT NULL DEFAULT 'UTC',
  date_of_birth DATE,
  age INTEGER CHECK (age IS NULL OR (age >= 0 AND age <= 130)),
  is_under_12 BOOLEAN NOT NULL DEFAULT FALSE,
  role TEXT NOT NULL DEFAULT 'learner'
    CHECK (role IN ('core_admin', 'admin', 'curator_admin', 'learner')),
  interests TEXT[] NOT NULL DEFAULT ARRAY['Knowledge', 'Wellness', 'Strategy']::TEXT[],
  preferred_heads TEXT[] NOT NULL DEFAULT ARRAY['head-01-knowledge']::TEXT[],
  learning_goals TEXT NOT NULL DEFAULT '',
  skill_level TEXT NOT NULL DEFAULT 'Foundational'
    CHECK (skill_level IN ('Foundational', 'Practitioner', 'Advanced Architect')),
  preferred_schedule TEXT NOT NULL DEFAULT '30 mins/day',
  accessibility_preferences JSONB NOT NULL
    DEFAULT '{"reducedMotion":false,"highContrast":false,"largeText":false,"screenReaderOptimized":false}'::JSONB,
  language_preferences JSONB NOT NULL
    DEFAULT '{"interfaceLanguage":"en","responseLanguage":"en","learningLanguage":"en"}'::JSONB,
  parental_consent JSONB NOT NULL
    DEFAULT '{"required":false,"authorized":true}'::JSONB,
  consent_records JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Safe column upgrades for pre-existing installs
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_storage_path TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS occupation TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS study_career_goal TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS time_zone TEXT NOT NULL DEFAULT 'UTC';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS accessibility_preferences JSONB NOT NULL DEFAULT '{"reducedMotion":false,"highContrast":false,"largeText":false,"screenReaderOptimized":false}'::JSONB;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS consent_records JSONB NOT NULL DEFAULT '[]'::JSONB;

CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles(username);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

-- 3.2 public.user_preferences
-- Dedicated independent language configuration store.
CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  interface_language TEXT NOT NULL DEFAULT 'en',
  response_language TEXT NOT NULL DEFAULT 'en',
  learning_language TEXT NOT NULL DEFAULT 'en',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 3.3 public.learning_progress
-- Chapter reading percentages, quizzes, practice, reflections, and streak state.
CREATE TABLE IF NOT EXISTS public.learning_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  chapter_progress JSONB NOT NULL DEFAULT '{}'::JSONB,
  last_active_chapter_id TEXT DEFAULT 'chap-01-first-principles',
  last_active_head_id TEXT DEFAULT 'head-01-knowledge',
  streak_days INTEGER NOT NULL DEFAULT 1 CHECK (streak_days >= 0),
  last_active_date DATE NOT NULL DEFAULT CURRENT_DATE,
  total_reading_minutes INTEGER NOT NULL DEFAULT 0 CHECK (total_reading_minutes >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_learning_progress_user ON public.learning_progress(user_id);

-- 3.4 public.learning_roadmaps
-- Personalized multi-stage multilingual learning roadmaps.
CREATE TABLE IF NOT EXISTS public.learning_roadmaps (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  goal TEXT NOT NULL,
  target_language TEXT NOT NULL DEFAULT 'en',
  explanation_level TEXT NOT NULL DEFAULT 'intermediate'
    CHECK (explanation_level IN ('beginner', 'intermediate', 'advanced')),
  current_knowledge TEXT NOT NULL DEFAULT '',
  available_minutes_per_day INTEGER NOT NULL DEFAULT 30
    CHECK (available_minutes_per_day > 0 AND available_minutes_per_day <= 720),
  target_deadline_weeks INTEGER NOT NULL DEFAULT 4
    CHECK (target_deadline_weeks > 0 AND target_deadline_weeks <= 260),
  is_age_appropriate BOOLEAN NOT NULL DEFAULT TRUE,
  stages JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_learning_roadmaps_user_created
  ON public.learning_roadmaps(user_id, created_at DESC);

-- 3.5 public.activity_history
-- SAN Credits ledger and learning activity log.
CREATE TABLE IF NOT EXISTS public.activity_history (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL DEFAULT 0,
  action TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_activity_history_user_created
  ON public.activity_history(user_id, created_at DESC);

-- 3.6 public.user_notes
-- Learner chapter notes created inside the Textbook Reader.
CREATE TABLE IF NOT EXISTS public.user_notes (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL,
  chapter_title TEXT NOT NULL DEFAULT '',
  head_id TEXT NOT NULL DEFAULT 'head-01-knowledge',
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_user_notes_user_created
  ON public.user_notes(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_notes_user_chapter
  ON public.user_notes(user_id, chapter_id);

-- 3.7 public.bookmarks
-- Saved chapter bookmarks (one per user + chapter).
CREATE TABLE IF NOT EXISTS public.bookmarks (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL,
  chapter_title TEXT NOT NULL DEFAULT '',
  head_id TEXT NOT NULL DEFAULT 'head-01-knowledge',
  head_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT bookmarks_user_chapter_unique UNIQUE (user_id, chapter_id)
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_user_created
  ON public.bookmarks(user_id, created_at DESC);

-- 3.8 public.calendar_events
-- Integrated learning calendar events.
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  type TEXT NOT NULL
    CHECK (type IN ('learning', 'practice', 'review', 'reflection', 'vitality')),
  event_date DATE NOT NULL,
  event_time TEXT,
  chapter_id TEXT,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  is_missed BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_user_date
  ON public.calendar_events(user_id, event_date);

-- 3.9 public.daily_habits
-- Daily habits tracked in the MY DAY module.
CREATE TABLE IF NOT EXISTS public.daily_habits (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  head_id TEXT NOT NULL DEFAULT 'head-01-knowledge',
  target_per_week INTEGER NOT NULL DEFAULT 5
    CHECK (target_per_week >= 1 AND target_per_week <= 7),
  completed_days TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_daily_habits_user
  ON public.daily_habits(user_id);

-- 3.10 public.ravana_mind_analyses
-- Multi-perspective problem decomposition analyses.
CREATE TABLE IF NOT EXISTS public.ravana_mind_analyses (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  problem TEXT NOT NULL,
  user_goal TEXT,
  facts JSONB NOT NULL DEFAULT '[]'::JSONB,
  assumptions JSONB NOT NULL DEFAULT '[]'::JSONB,
  unknowns JSONB NOT NULL DEFAULT '[]'::JSONB,
  selected_heads TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  analysis_text TEXT NOT NULL DEFAULT '',
  approaches JSONB NOT NULL DEFAULT '[]'::JSONB,
  action_plan JSONB NOT NULL DEFAULT '[]'::JSONB,
  user_decision TEXT,
  reflection_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_ravana_mind_user_created
  ON public.ravana_mind_analyses(user_id, created_at DESC);

-- 3.11 public.chakra_sessions
-- Guided mindfulness / chakra alignment sessions.
CREATE TABLE IF NOT EXISTS public.chakra_sessions (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  chakra_id TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0 AND duration_minutes <= 180),
  guidance_style TEXT NOT NULL
    CHECK (guidance_style IN ('gentle-breathing', 'mindful-focus', 'silent-contemplation')),
  language TEXT NOT NULL DEFAULT 'en',
  completed_duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (completed_duration_seconds >= 0),
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  terminated_early BOOLEAN NOT NULL DEFAULT FALSE,
  session_date TEXT NOT NULL,
  reflection_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_chakra_sessions_user_created
  ON public.chakra_sessions(user_id, created_at DESC);

-- 3.12 public.wellness_journal_entries
-- Private contemplative wellness reflections (strictly isolated per user).
CREATE TABLE IF NOT EXISTS public.wellness_journal_entries (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  chakra_id TEXT,
  chakra_name TEXT,
  focus_rating INTEGER NOT NULL CHECK (focus_rating >= 1 AND focus_rating <= 5),
  calmness_rating INTEGER NOT NULL CHECK (calmness_rating >= 1 AND calmness_rating <= 5),
  voluntary_reflection TEXT NOT NULL DEFAULT '',
  entry_date TEXT NOT NULL,
  is_private BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_wellness_journal_user_created
  ON public.wellness_journal_entries(user_id, created_at DESC);

-- 3.13 public.conversation_sessions
-- SAN_R-10 / DASASURYA AI mentor conversation history.
CREATE TABLE IF NOT EXISTS public.conversation_sessions (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'learning',
  messages JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_updated
  ON public.conversation_sessions(user_id, updated_at DESC);

-- 3.14 public.explicit_user_memories
-- User-approved persistent context notes for DASASURYA.
CREATE TABLE IF NOT EXISTS public.explicit_user_memories (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  content TEXT NOT NULL,
  is_approved BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_explicit_memories_user_created
  ON public.explicit_user_memories(user_id, created_at DESC);

-- 3.15 public.uploaded_documents
-- Metadata for private files stored in Supabase Storage ('user-documents' / 'avatars').
CREATE TABLE IF NOT EXISTS public.uploaded_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  filename TEXT NOT NULL,
  bucket_id TEXT NOT NULL DEFAULT 'user-documents'
    CHECK (bucket_id IN ('user-documents', 'avatars')),
  storage_path TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
  is_authorized BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_uploaded_documents_user_created
  ON public.uploaded_documents(user_id, created_at DESC);

-- 3.16 public.content_drafts
-- Admin/Curator curriculum studio drafts and published curriculum items.
CREATE TABLE IF NOT EXISTS public.content_drafts (
  id TEXT PRIMARY KEY,
  head_id TEXT NOT NULL,
  title TEXT NOT NULL,
  draft_type TEXT NOT NULL
    CHECK (draft_type IN ('course', 'chapter', 'challenge', 'roadmap')),
  content JSONB NOT NULL DEFAULT '{}'::JSONB,
  author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'under_review', 'approved', 'published')),
  reviewer_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_content_drafts_status_updated
  ON public.content_drafts(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_content_drafts_author
  ON public.content_drafts(author_id);

-- 3.17 public.audit_logs
-- Security & administrative action trail.
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT 'learner',
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created
  ON public.audit_logs(actor_id, created_at DESC);

-- ============================================================================
-- 4. SECURITY HELPER FUNCTIONS (created AFTER public.profiles exists)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role IN ('core_admin', 'admin', 'curator_admin')
  );
$$;

-- Prevent non-admin users from self-escalating their role or changing profile ID
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Only administrators may modify account roles.';
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Profile ID cannot be changed.';
    END IF;
  END IF;
  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 5. AUTOMATIC SIGNUP PROVISIONING TRIGGER ON auth.users
-- Always assigns 'learner' role; never trusts client metadata for privileged roles.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name TEXT;
  v_base_username TEXT;
  v_username TEXT;
  v_dob DATE;
  v_age INTEGER;
  v_phone TEXT;
BEGIN
  v_full_name := LEFT(COALESCE(NEW.raw_user_meta_data->>'full_name', ''), 120);
  v_base_username := REGEXP_REPLACE(
    LOWER(COALESCE(NEW.raw_user_meta_data->>'username', split_part(COALESCE(NEW.email, 'user'), '@', 1))),
    '[^a-z0-9_]',
    '',
    'g'
  );
  IF v_base_username = '' THEN
    v_base_username := 'learner';
  END IF;
  v_username := LEFT(v_base_username, 28) || '_' || SUBSTRING(REPLACE(NEW.id::TEXT, '-', ''), 1, 6);
  v_phone := NULLIF(COALESCE(NEW.raw_user_meta_data->>'phone', NEW.phone, ''), '');

  BEGIN
    v_dob := NULLIF(NEW.raw_user_meta_data->>'date_of_birth', '')::DATE;
    IF v_dob IS NOT NULL THEN
      v_age := GREATEST(0, DATE_PART('year', AGE(CURRENT_DATE, v_dob))::INTEGER);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_dob := NULL;
    v_age := NULL;
  END;

  INSERT INTO public.profiles (
    id, full_name, username, email, phone, date_of_birth, age, is_under_12, role, created_at, updated_at
  ) VALUES (
    NEW.id,
    v_full_name,
    v_username,
    LOWER(NEW.email),
    v_phone,
    v_dob,
    v_age,
    COALESCE(v_age < 12, FALSE),
    'learner',
    timezone('utc'::text, now()),
    timezone('utc'::text, now())
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = EXCLUDED.email,
    updated_at = timezone('utc'::text, now());

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 6. TABLE TRIGGERS (role protection + updated_at maintenance)
-- ============================================================================
DROP TRIGGER IF EXISTS trg_profiles_protect_fields ON public.profiles;
CREATE TRIGGER trg_profiles_protect_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_privileged_fields();

DROP TRIGGER IF EXISTS trg_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_learning_progress_updated_at ON public.learning_progress;
CREATE TRIGGER trg_learning_progress_updated_at
  BEFORE UPDATE ON public.learning_progress
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_user_notes_updated_at ON public.user_notes;
CREATE TRIGGER trg_user_notes_updated_at
  BEFORE UPDATE ON public.user_notes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_conversations_updated_at ON public.conversation_sessions;
CREATE TRIGGER trg_conversations_updated_at
  BEFORE UPDATE ON public.conversation_sessions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_uploaded_documents_updated_at ON public.uploaded_documents;
CREATE TRIGGER trg_uploaded_documents_updated_at
  BEFORE UPDATE ON public.uploaded_documents
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_content_drafts_updated_at ON public.content_drafts;
CREATE TRIGGER trg_content_drafts_updated_at
  BEFORE UPDATE ON public.content_drafts
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================================
-- 7. ROW LEVEL SECURITY (RLS) — ENABLE & POLICIES FOR ALL 17 TABLES
-- ============================================================================

-- 7.1 profiles (strict self/admin access; drop any legacy public SELECT policy)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can view usernames and display names for community/mentoring" ON public.profiles;
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can delete their own profile" ON public.profiles;

CREATE POLICY "Users can view their own profile"
  ON public.profiles FOR SELECT
  USING ((SELECT auth.uid()) = id OR public.is_admin());
CREATE POLICY "Users can insert their own profile"
  ON public.profiles FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = id AND role = 'learner');
CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE
  USING ((SELECT auth.uid()) = id OR public.is_admin())
  WITH CHECK ((SELECT auth.uid()) = id OR public.is_admin());
CREATE POLICY "Users can delete their own profile"
  ON public.profiles FOR DELETE
  USING ((SELECT auth.uid()) = id);

-- 7.2 user_preferences
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own preferences" ON public.user_preferences;
DROP POLICY IF EXISTS "Users can insert or update their own preferences" ON public.user_preferences;
DROP POLICY IF EXISTS "Users can insert their own preferences" ON public.user_preferences;
DROP POLICY IF EXISTS "Users can update their own preferences" ON public.user_preferences;
DROP POLICY IF EXISTS "Users can delete their own preferences" ON public.user_preferences;

CREATE POLICY "Users can view their own preferences"
  ON public.user_preferences FOR SELECT USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can insert their own preferences"
  ON public.user_preferences FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can update their own preferences"
  ON public.user_preferences FOR UPDATE
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can delete their own preferences"
  ON public.user_preferences FOR DELETE USING ((SELECT auth.uid()) = user_id);

-- 7.3 learning_progress
ALTER TABLE public.learning_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own learning progress" ON public.learning_progress;
DROP POLICY IF EXISTS "Users can insert their own learning progress" ON public.learning_progress;
DROP POLICY IF EXISTS "Users can update their own learning progress" ON public.learning_progress;
DROP POLICY IF EXISTS "Users can delete their own learning progress" ON public.learning_progress;

CREATE POLICY "Users can view their own learning progress"
  ON public.learning_progress FOR SELECT USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can insert their own learning progress"
  ON public.learning_progress FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can update their own learning progress"
  ON public.learning_progress FOR UPDATE
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can delete their own learning progress"
  ON public.learning_progress FOR DELETE USING ((SELECT auth.uid()) = user_id);

-- 7.4 learning_roadmaps
ALTER TABLE public.learning_roadmaps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own roadmaps" ON public.learning_roadmaps;
DROP POLICY IF EXISTS "Users can insert their own roadmaps" ON public.learning_roadmaps;
DROP POLICY IF EXISTS "Users can update their own roadmaps" ON public.learning_roadmaps;
DROP POLICY IF EXISTS "Users can delete their own roadmaps" ON public.learning_roadmaps;

CREATE POLICY "Users can view their own roadmaps"
  ON public.learning_roadmaps FOR SELECT USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can insert their own roadmaps"
  ON public.learning_roadmaps FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can update their own roadmaps"
  ON public.learning_roadmaps FOR UPDATE
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can delete their own roadmaps"
  ON public.learning_roadmaps FOR DELETE USING ((SELECT auth.uid()) = user_id);

-- 7.5 activity_history
ALTER TABLE public.activity_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own activity history" ON public.activity_history;
DROP POLICY IF EXISTS "Users can insert their own activity records" ON public.activity_history;
DROP POLICY IF EXISTS "Users can delete their own activity records" ON public.activity_history;

CREATE POLICY "Users can view their own activity history"
  ON public.activity_history FOR SELECT USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can insert their own activity records"
  ON public.activity_history FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can delete their own activity records"
  ON public.activity_history FOR DELETE USING ((SELECT auth.uid()) = user_id);

-- 7.6 user_notes
ALTER TABLE public.user_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage their own notes" ON public.user_notes;
CREATE POLICY "Users can manage their own notes"
  ON public.user_notes FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 7.7 bookmarks
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage their own bookmarks" ON public.bookmarks;
CREATE POLICY "Users can manage their own bookmarks"
  ON public.bookmarks FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 7.8 calendar_events
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage their own calendar events" ON public.calendar_events;
CREATE POLICY "Users can manage their own calendar events"
  ON public.calendar_events FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 7.9 daily_habits
ALTER TABLE public.daily_habits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage their own habits" ON public.daily_habits;
CREATE POLICY "Users can manage their own habits"
  ON public.daily_habits FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 7.10 ravana_mind_analyses
ALTER TABLE public.ravana_mind_analyses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage their own ravana mind analyses" ON public.ravana_mind_analyses;
CREATE POLICY "Users can manage their own ravana mind analyses"
  ON public.ravana_mind_analyses FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 7.11 chakra_sessions
ALTER TABLE public.chakra_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage their own chakra sessions" ON public.chakra_sessions;
CREATE POLICY "Users can manage their own chakra sessions"
  ON public.chakra_sessions FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 7.12 wellness_journal_entries (strictly private per user)
ALTER TABLE public.wellness_journal_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage their own wellness journal" ON public.wellness_journal_entries;
CREATE POLICY "Users can manage their own wellness journal"
  ON public.wellness_journal_entries FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 7.13 conversation_sessions
ALTER TABLE public.conversation_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage their own conversations" ON public.conversation_sessions;
CREATE POLICY "Users can manage their own conversations"
  ON public.conversation_sessions FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 7.14 explicit_user_memories
ALTER TABLE public.explicit_user_memories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage their own memories" ON public.explicit_user_memories;
CREATE POLICY "Users can manage their own memories"
  ON public.explicit_user_memories FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 7.15 uploaded_documents
ALTER TABLE public.uploaded_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage their own uploaded documents" ON public.uploaded_documents;
CREATE POLICY "Users can manage their own uploaded documents"
  ON public.uploaded_documents FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 7.16 content_drafts (published readable by authenticated users; write restricted to admins)
ALTER TABLE public.content_drafts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can read published drafts" ON public.content_drafts;
DROP POLICY IF EXISTS "Admins can manage content drafts" ON public.content_drafts;

CREATE POLICY "Authenticated users can read published drafts"
  ON public.content_drafts FOR SELECT
  USING (status = 'published' OR (SELECT auth.uid()) = author_id OR public.is_admin());
CREATE POLICY "Admins can manage content drafts"
  ON public.content_drafts FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 7.17 audit_logs (users insert/read their own; admins read all)
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own audit logs or admins all" ON public.audit_logs;
DROP POLICY IF EXISTS "Users can insert their own audit logs" ON public.audit_logs;

CREATE POLICY "Users can view their own audit logs or admins all"
  ON public.audit_logs FOR SELECT
  USING ((SELECT auth.uid()) = actor_id OR public.is_admin());
CREATE POLICY "Users can insert their own audit logs"
  ON public.audit_logs FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = actor_id);

-- ============================================================================
-- 8. EXPLICIT TABLE PRIVILEGES (defense in depth: block anon on private tables)
-- ============================================================================
REVOKE ALL ON TABLE
  public.profiles,
  public.user_preferences,
  public.learning_progress,
  public.learning_roadmaps,
  public.activity_history,
  public.user_notes,
  public.bookmarks,
  public.calendar_events,
  public.daily_habits,
  public.ravana_mind_analyses,
  public.chakra_sessions,
  public.wellness_journal_entries,
  public.conversation_sessions,
  public.explicit_user_memories,
  public.uploaded_documents,
  public.content_drafts,
  public.audit_logs
FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.user_preferences,
  public.learning_progress,
  public.learning_roadmaps,
  public.user_notes,
  public.bookmarks,
  public.calendar_events,
  public.daily_habits,
  public.ravana_mind_analyses,
  public.chakra_sessions,
  public.wellness_journal_entries,
  public.conversation_sessions,
  public.explicit_user_memories,
  public.uploaded_documents,
  public.content_drafts
TO authenticated;

GRANT SELECT, INSERT, DELETE ON TABLE public.activity_history TO authenticated;
GRANT SELECT, INSERT ON TABLE public.audit_logs TO authenticated;

-- Restrict direct RPC execution of trigger functions
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_profile_privileged_fields() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ============================================================================
-- 9. SUPABASE STORAGE BUCKETS & POLICIES
-- (storage.objects already has RLS enabled by Supabase — do not ALTER it.)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  TRUE,
  2097152, -- 2 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'user-documents',
  'user-documents',
  FALSE, -- Private bucket; accessed via temporary signed URLs
  10485760, -- 10 MB
  ARRAY['application/pdf', 'text/plain', 'text/markdown', 'application/json', 'image/png', 'image/jpeg']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS: avatars (public read, owner-folder write/update/delete)
DROP POLICY IF EXISTS "Public read avatars" ON storage.objects;
DROP POLICY IF EXISTS "Users upload own avatar" ON storage.objects;
DROP POLICY IF EXISTS "Users update own avatar" ON storage.objects;
DROP POLICY IF EXISTS "Users delete own avatar" ON storage.objects;

CREATE POLICY "Public read avatars"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');
CREATE POLICY "Users upload own avatar"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'avatars'
    AND (SELECT auth.role()) = 'authenticated'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  );
CREATE POLICY "Users update own avatar"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  );
CREATE POLICY "Users delete own avatar"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  );

-- Storage RLS: user-documents (strictly private, owner-folder only)
DROP POLICY IF EXISTS "Users read own documents" ON storage.objects;
DROP POLICY IF EXISTS "Users upload own documents" ON storage.objects;
DROP POLICY IF EXISTS "Users update own documents" ON storage.objects;
DROP POLICY IF EXISTS "Users delete own documents" ON storage.objects;

CREATE POLICY "Users read own documents"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'user-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  );
CREATE POLICY "Users upload own documents"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'user-documents'
    AND (SELECT auth.role()) = 'authenticated'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  );
CREATE POLICY "Users update own documents"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'user-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  )
  WITH CHECK (
    bucket_id = 'user-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  );
CREATE POLICY "Users delete own documents"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'user-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  );

-- ============================================================================
-- 10. SUPABASE REALTIME PUBLICATION (Idempotent)
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
  realtime_tables TEXT[] := ARRAY[
    'learning_progress',
    'learning_roadmaps',
    'user_notes',
    'bookmarks',
    'calendar_events',
    'daily_habits',
    'activity_history',
    'uploaded_documents',
    'chakra_sessions',
    'wellness_journal_entries'
  ];
BEGIN
  FOREACH tbl IN ARRAY realtime_tables LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 11. VERIFICATION QUERIES (Run separately after executing the script above)
-- ============================================================================
-- SELECT tablename, rowsecurity
-- FROM pg_tables
-- WHERE schemaname = 'public'
-- ORDER BY tablename;
--
-- SELECT id, name, public, file_size_limit, allowed_mime_types
-- FROM storage.buckets
-- ORDER BY id;
--
-- SELECT tablename
-- FROM pg_publication_tables
-- WHERE pubname = 'supabase_realtime'
-- ORDER BY tablename;
--
-- -- Optional: Promote your own account to core_admin after signing up:
-- -- UPDATE public.profiles SET role = 'core_admin' WHERE email = 'sandeepelangovan75@gmail.com';
