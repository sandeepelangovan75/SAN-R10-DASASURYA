-- ============================================================================
-- DASASURYA — INTELLIGENT LEARNING DISCOVERY & PERSONALIZED ROADMAP MIGRATION
-- ============================================================================
-- Additive & Idempotent Migration:
--   - Does NOT modify, rename, duplicate, or drop any of the 17 existing tables.
--   - Preserves all existing user records and RLS policies.
--   - Adds 8 normalized, strictly user-isolated tables with Row Level Security.
--
-- Execution: Supabase Dashboard -> SQL Editor -> New Query -> Paste & Run
-- Prerequisite: supabase_schema.sql has already been executed.
-- ============================================================================

-- 1. public.learning_discovery_sessions
-- Tracks each user's progressive adaptive interview session.
CREATE TABLE IF NOT EXISTS public.learning_discovery_sessions (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'analyzing', 'completed', 'archived')),
  language TEXT NOT NULL DEFAULT 'en',
  covered_dimensions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  skipped_dimensions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  current_question JSONB,
  question_count INTEGER NOT NULL DEFAULT 0 CHECK (question_count >= 0),
  max_questions INTEGER NOT NULL DEFAULT 15 CHECK (max_questions >= 1 AND max_questions <= 30),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_discovery_sessions_user_updated
  ON public.learning_discovery_sessions(user_id, updated_at DESC);

-- 2. public.learning_discovery_answers
-- Individual Q&A turns per discovery session (supports editing & skipping).
CREATE TABLE IF NOT EXISTS public.learning_discovery_answers (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES public.learning_discovery_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dimension_id TEXT NOT NULL,
  question_prompt TEXT NOT NULL,
  answer_text TEXT NOT NULL DEFAULT '',
  selected_choices TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_skipped BOOLEAN NOT NULL DEFAULT FALSE,
  sequence_order INTEGER NOT NULL DEFAULT 0 CHECK (sequence_order >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_discovery_answers_session_order
  ON public.learning_discovery_answers(session_id, sequence_order ASC);
CREATE INDEX IF NOT EXISTS idx_discovery_answers_user
  ON public.learning_discovery_answers(user_id);

-- 3. public.learning_profiles
-- Synthesized needs analysis, facts vs assumptions, and RAVANA-10 mapping.
CREATE TABLE IF NOT EXISTS public.learning_profiles (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id TEXT REFERENCES public.learning_discovery_sessions(id) ON DELETE SET NULL,
  language TEXT NOT NULL DEFAULT 'en',
  daily_available_minutes INTEGER NOT NULL DEFAULT 30 CHECK (daily_available_minutes > 0 AND daily_available_minutes <= 720),
  preferred_methods TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  constraints_summary TEXT NOT NULL DEFAULT '',
  known_facts JSONB NOT NULL DEFAULT '[]'::JSONB,
  strengths JSONB NOT NULL DEFAULT '[]'::JSONB,
  development_opportunities JSONB NOT NULL DEFAULT '[]'::JSONB,
  assumptions JSONB NOT NULL DEFAULT '[]'::JSONB,
  uncertainties JSONB NOT NULL DEFAULT '[]'::JSONB,
  needs_analysis JSONB NOT NULL DEFAULT '{}'::JSONB,
  ravana_mapping JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_learning_profiles_user
  ON public.learning_profiles(user_id);

-- 4. public.skill_assessments
-- Per-skill competency records linked to the 20 Skill Categories (L1–L5).
CREATE TABLE IF NOT EXISTS public.skill_assessments (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id TEXT REFERENCES public.learning_discovery_sessions(id) ON DELETE SET NULL,
  category_id TEXT NOT NULL,
  skill_id TEXT NOT NULL,
  skill_name TEXT NOT NULL,
  need_group TEXT NOT NULL DEFAULT 'A' CHECK (need_group IN ('A', 'B', 'C', 'D', 'E')),
  ravana_heads TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  current_level TEXT NOT NULL DEFAULT 'L1' CHECK (current_level IN ('L1', 'L2', 'L3', 'L4', 'L5')),
  target_level TEXT NOT NULL DEFAULT 'L3' CHECK (target_level IN ('L1', 'L2', 'L3', 'L4', 'L5')),
  evidence_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (evidence_status IN ('self_reported', 'assessed', 'unverified', 'demonstrated')),
  evidence_summary TEXT NOT NULL DEFAULT '',
  prerequisites TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  practical_application TEXT NOT NULL DEFAULT '',
  assessment_requirement TEXT NOT NULL DEFAULT '',
  uncertainty_note TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT skill_assessments_user_skill_unique UNIQUE (user_id, skill_id)
);

CREATE INDEX IF NOT EXISTS idx_skill_assessments_user_cat
  ON public.skill_assessments(user_id, category_id);

-- 5. public.personalized_roadmaps
-- Adaptive versioned roadmaps requiring explicit user approval.
CREATE TABLE IF NOT EXISTS public.personalized_roadmaps (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id TEXT REFERENCES public.learning_discovery_sessions(id) ON DELETE SET NULL,
  profile_id TEXT REFERENCES public.learning_profiles(id) ON DELETE SET NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN ('draft', 'pending_approval', 'approved', 'superseded', 'archived')),
  language TEXT NOT NULL DEFAULT 'en',
  daily_minutes INTEGER NOT NULL DEFAULT 30 CHECK (daily_minutes > 0 AND daily_minutes <= 720),
  total_estimated_weeks INTEGER NOT NULL DEFAULT 12 CHECK (total_estimated_weeks >= 1 AND total_estimated_weeks <= 260),
  priority_subjects JSONB NOT NULL DEFAULT '[]'::JSONB,
  assumptions_disclosed JSONB NOT NULL DEFAULT '[]'::JSONB,
  independent_choice_prompt TEXT NOT NULL DEFAULT '',
  no_guarantee_notice TEXT NOT NULL DEFAULT '',
  user_approval_notes TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_personalized_roadmaps_user_status
  ON public.personalized_roadmaps(user_id, status, updated_at DESC);

-- 6. public.roadmap_stages
-- Normalized adaptive stages (Stages 1–5, ordered adaptively per learner).
CREATE TABLE IF NOT EXISTS public.roadmap_stages (
  id TEXT PRIMARY KEY,
  roadmap_id TEXT NOT NULL REFERENCES public.personalized_roadmaps(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stage_number INTEGER NOT NULL CHECK (stage_number >= 1 AND stage_number <= 10),
  canonical_stage_type TEXT NOT NULL
    CHECK (canonical_stage_type IN ('essential_foundation', 'personal_development', 'goal_oriented', 'advanced_intelligence', 'future_readiness')),
  title TEXT NOT NULL,
  objective TEXT NOT NULL DEFAULT '',
  rationale TEXT NOT NULL DEFAULT '',
  expected_outcome TEXT NOT NULL DEFAULT '',
  prerequisites JSONB NOT NULL DEFAULT '[]'::JSONB,
  alternative_approach TEXT NOT NULL DEFAULT '',
  ravana_heads TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  skill_category_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  estimated_weeks INTEGER NOT NULL DEFAULT 2 CHECK (estimated_weeks >= 1 AND estimated_weeks <= 52),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('locked', 'active', 'completed'))
);

CREATE INDEX IF NOT EXISTS idx_roadmap_stages_roadmap_order
  ON public.roadmap_stages(roadmap_id, stage_number ASC);
CREATE INDEX IF NOT EXISTS idx_roadmap_stages_user
  ON public.roadmap_stages(user_id);

-- 7. public.learning_milestones
-- Atomic weekly/monthly lessons, exercises, projects, checks, and reflections.
CREATE TABLE IF NOT EXISTS public.learning_milestones (
  id TEXT PRIMARY KEY,
  roadmap_id TEXT NOT NULL REFERENCES public.personalized_roadmaps(id) ON DELETE CASCADE,
  stage_id TEXT NOT NULL REFERENCES public.roadmap_stages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL DEFAULT 0 CHECK (order_index >= 0),
  cadence TEXT NOT NULL DEFAULT 'weekly' CHECK (cadence IN ('weekly', 'monthly')),
  week_number INTEGER NOT NULL DEFAULT 1 CHECK (week_number >= 1),
  title TEXT NOT NULL,
  milestone_type TEXT NOT NULL
    CHECK (milestone_type IN ('lesson', 'exercise', 'project', 'knowledge_check', 'reflection')),
  description TEXT NOT NULL DEFAULT '',
  skill_category_id TEXT NOT NULL DEFAULT '',
  skill_name TEXT NOT NULL DEFAULT '',
  target_competency TEXT NOT NULL DEFAULT 'L2' CHECK (target_competency IN ('L1', 'L2', 'L3', 'L4', 'L5')),
  prerequisites JSONB NOT NULL DEFAULT '[]'::JSONB,
  mastery_criteria TEXT NOT NULL DEFAULT '',
  why_recommended TEXT NOT NULL DEFAULT '',
  alternative_path TEXT NOT NULL DEFAULT '',
  linked_chapter_id TEXT,
  estimated_minutes INTEGER NOT NULL DEFAULT 30 CHECK (estimated_minutes >= 5 AND estimated_minutes <= 600),
  accessibility_note TEXT,
  status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started', 'in_progress', 'evidence_submitted', 'completed')),
  evidence_notes TEXT,
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_learning_milestones_stage_order
  ON public.learning_milestones(stage_id, order_index ASC);
CREATE INDEX IF NOT EXISTS idx_learning_milestones_user_status
  ON public.learning_milestones(user_id, status);

-- 8. public.roadmap_revisions
-- Evidence-based proposed roadmap updates awaiting user review and decision.
CREATE TABLE IF NOT EXISTS public.roadmap_revisions (
  id TEXT PRIMARY KEY,
  roadmap_id TEXT NOT NULL REFERENCES public.personalized_roadmaps(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  from_version INTEGER NOT NULL CHECK (from_version >= 1),
  proposed_version INTEGER NOT NULL CHECK (proposed_version >= 1),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  trigger_reason TEXT NOT NULL DEFAULT '',
  evidence_summary TEXT NOT NULL DEFAULT '',
  sufficient_evidence BOOLEAN NOT NULL DEFAULT FALSE,
  changes JSONB NOT NULL DEFAULT '[]'::JSONB,
  proposed_stages_snapshot JSONB,
  user_decision_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  decided_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_roadmap_revisions_roadmap_created
  ON public.roadmap_revisions(roadmap_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_roadmap_revisions_user
  ON public.roadmap_revisions(user_id);

-- ============================================================================
-- UPDATED_AT TRIGGERS (reusing public.handle_updated_at from supabase_schema.sql)
-- ============================================================================
DROP TRIGGER IF EXISTS trg_discovery_sessions_updated_at ON public.learning_discovery_sessions;
CREATE TRIGGER trg_discovery_sessions_updated_at
  BEFORE UPDATE ON public.learning_discovery_sessions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_discovery_answers_updated_at ON public.learning_discovery_answers;
CREATE TRIGGER trg_discovery_answers_updated_at
  BEFORE UPDATE ON public.learning_discovery_answers
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_learning_profiles_updated_at ON public.learning_profiles;
CREATE TRIGGER trg_learning_profiles_updated_at
  BEFORE UPDATE ON public.learning_profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_skill_assessments_updated_at ON public.skill_assessments;
CREATE TRIGGER trg_skill_assessments_updated_at
  BEFORE UPDATE ON public.skill_assessments
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_personalized_roadmaps_updated_at ON public.personalized_roadmaps;
CREATE TRIGGER trg_personalized_roadmaps_updated_at
  BEFORE UPDATE ON public.personalized_roadmaps
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (STRICT OWNER ISOLATION)
-- ============================================================================
ALTER TABLE public.learning_discovery_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own discovery sessions" ON public.learning_discovery_sessions;
CREATE POLICY "Users manage own discovery sessions"
  ON public.learning_discovery_sessions FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

ALTER TABLE public.learning_discovery_answers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own discovery answers" ON public.learning_discovery_answers;
CREATE POLICY "Users manage own discovery answers"
  ON public.learning_discovery_answers FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

ALTER TABLE public.learning_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own learning profile" ON public.learning_profiles;
CREATE POLICY "Users manage own learning profile"
  ON public.learning_profiles FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

ALTER TABLE public.skill_assessments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own skill assessments" ON public.skill_assessments;
CREATE POLICY "Users manage own skill assessments"
  ON public.skill_assessments FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

ALTER TABLE public.personalized_roadmaps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own personalized roadmaps" ON public.personalized_roadmaps;
CREATE POLICY "Users manage own personalized roadmaps"
  ON public.personalized_roadmaps FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

ALTER TABLE public.roadmap_stages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own roadmap stages" ON public.roadmap_stages;
CREATE POLICY "Users manage own roadmap stages"
  ON public.roadmap_stages FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

ALTER TABLE public.learning_milestones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own learning milestones" ON public.learning_milestones;
CREATE POLICY "Users manage own learning milestones"
  ON public.learning_milestones FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

ALTER TABLE public.roadmap_revisions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own roadmap revisions" ON public.roadmap_revisions;
CREATE POLICY "Users manage own roadmap revisions"
  ON public.roadmap_revisions FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- EXPLICIT PRIVILEGES (block anonymous access; grant to authenticated users)
-- ============================================================================
REVOKE ALL ON TABLE
  public.learning_discovery_sessions,
  public.learning_discovery_answers,
  public.learning_profiles,
  public.skill_assessments,
  public.personalized_roadmaps,
  public.roadmap_stages,
  public.learning_milestones,
  public.roadmap_revisions
FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.learning_discovery_sessions,
  public.learning_discovery_answers,
  public.learning_profiles,
  public.skill_assessments,
  public.personalized_roadmaps,
  public.roadmap_stages,
  public.learning_milestones,
  public.roadmap_revisions
TO authenticated;

-- ============================================================================
-- SUPABASE REALTIME (Idempotent)
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
  discovery_realtime_tables TEXT[] := ARRAY[
    'personalized_roadmaps',
    'learning_milestones',
    'roadmap_revisions'
  ];
BEGIN
  FOREACH tbl IN ARRAY discovery_realtime_tables LOOP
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
