import { supabase, isSupabaseConfigured } from './supabaseClient';
import type {
  DiscoveryAnswer,
  DiscoverySession,
  LearningMilestone,
  LearningProfileRecord,
  PersonalizedRoadmap,
  RoadmapRevision,
  RoadmapStagePlan,
  SkillAssessment,
} from '../types/discovery';

export interface DiscoveryWriteResult<T = void> {
  success: boolean;
  data?: T;
  schemaMissing?: boolean;
  error?: string;
}

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    String(error.message || '').toLowerCase().includes('schema cache') ||
    String(error.message || '').toLowerCase().includes('does not exist')
  );
}

function formatDbError(error: any): DiscoveryWriteResult<any> {
  if (isMissingTableError(error)) {
    return {
      success: false,
      schemaMissing: true,
      error:
        'Discovery tables are not yet installed in Supabase. Run supabase_discovery_migration.sql in the Supabase SQL Editor to enable cloud sync.',
    };
  }
  return {
    success: false,
    error: error?.message || 'Database operation failed. Please check your connection and try again.',
  };
}

const LOCAL_CACHE_PREFIX = 'dasasurya_discovery_v1_';

function readLocalCache<T>(userId: string, key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`${LOCAL_CACHE_PREFIX}${userId}_${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalCache<T>(userId: string, key: string, value: T): void {
  try {
    localStorage.setItem(`${LOCAL_CACHE_PREFIX}${userId}_${key}`, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export const supabaseDiscoveryDbService = {
  async checkDiscoveryTablesAvailable(): Promise<boolean> {
    if (!isSupabaseConfigured()) return false;
    try {
      const { error } = await supabase.from('learning_discovery_sessions').select('id').limit(1);
      return !isMissingTableError(error);
    } catch {
      return false;
    }
  },

  // ------------------------------------------------------------------
  // DISCOVERY SESSIONS
  // ------------------------------------------------------------------
  async getLatestSession(userId: string): Promise<{ session: DiscoverySession | null; schemaMissing: boolean }> {
    const cached = readLocalCache<DiscoverySession | null>(userId, 'session', null);
    if (!isSupabaseConfigured() || !userId) return { session: cached, schemaMissing: false };

    try {
      const { data, error } = await supabase
        .from('learning_discovery_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        if (isMissingTableError(error)) return { session: cached, schemaMissing: true };
        return { session: cached, schemaMissing: false };
      }

      if (!data) return { session: null, schemaMissing: false };

      const session: DiscoverySession = {
        id: data.id,
        userId: data.user_id,
        status: data.status,
        language: data.language || 'en',
        coveredDimensions: Array.isArray(data.covered_dimensions) ? data.covered_dimensions : [],
        skippedDimensions: Array.isArray(data.skipped_dimensions) ? data.skipped_dimensions : [],
        currentQuestion: data.current_question || null,
        questionCount: data.question_count || 0,
        maxQuestions: data.max_questions || 15,
        notes: data.notes || undefined,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
        completedAt: data.completed_at || undefined,
      };
      writeLocalCache(userId, 'session', session);
      return { session, schemaMissing: false };
    } catch {
      return { session: cached, schemaMissing: false };
    }
  },

  async upsertSession(session: DiscoverySession): Promise<DiscoveryWriteResult<DiscoverySession>> {
    writeLocalCache(session.userId, 'session', session);
    if (!isSupabaseConfigured()) {
      return { success: false, error: 'Supabase is not configured.' };
    }
    try {
      const { error } = await supabase.from('learning_discovery_sessions').upsert(
        {
          id: session.id,
          user_id: session.userId,
          status: session.status,
          language: session.language,
          covered_dimensions: session.coveredDimensions,
          skipped_dimensions: session.skippedDimensions,
          current_question: session.currentQuestion,
          question_count: session.questionCount,
          max_questions: session.maxQuestions,
          notes: session.notes ?? null,
          created_at: session.createdAt,
          updated_at: new Date().toISOString(),
          completed_at: session.completedAt ?? null,
        },
        { onConflict: 'id' }
      );
      if (error) return formatDbError(error);
      return { success: true, data: session };
    } catch (err) {
      return formatDbError(err);
    }
  },

  // ------------------------------------------------------------------
  // DISCOVERY ANSWERS
  // ------------------------------------------------------------------
  async getAnswers(userId: string, sessionId: string): Promise<DiscoveryAnswer[]> {
    const cached = readLocalCache<DiscoveryAnswer[]>(userId, `answers_${sessionId}`, []);
    if (!isSupabaseConfigured() || !userId || !sessionId) return cached;

    try {
      const { data, error } = await supabase
        .from('learning_discovery_answers')
        .select('*')
        .eq('user_id', userId)
        .eq('session_id', sessionId)
        .order('sequence_order', { ascending: true });

      if (error || !data) return cached;

      const answers: DiscoveryAnswer[] = data.map((d: any) => ({
        id: d.id,
        sessionId: d.session_id,
        userId: d.user_id,
        dimensionId: d.dimension_id,
        questionPrompt: d.question_prompt,
        answerText: d.answer_text || '',
        selectedChoices: Array.isArray(d.selected_choices) ? d.selected_choices : [],
        isSkipped: Boolean(d.is_skipped),
        sequenceOrder: d.sequence_order || 0,
        createdAt: d.created_at,
        updatedAt: d.updated_at,
      }));
      writeLocalCache(userId, `answers_${sessionId}`, answers);
      return answers;
    } catch {
      return cached;
    }
  },

  async saveAnswer(answer: DiscoveryAnswer, allSessionAnswers: DiscoveryAnswer[]): Promise<DiscoveryWriteResult> {
    writeLocalCache(answer.userId, `answers_${answer.sessionId}`, allSessionAnswers);
    if (!isSupabaseConfigured()) return { success: false, error: 'Supabase is not configured.' };
    try {
      const { error } = await supabase.from('learning_discovery_answers').upsert(
        {
          id: answer.id,
          session_id: answer.sessionId,
          user_id: answer.userId,
          dimension_id: answer.dimensionId,
          question_prompt: answer.questionPrompt,
          answer_text: answer.answerText,
          selected_choices: answer.selectedChoices,
          is_skipped: answer.isSkipped,
          sequence_order: answer.sequenceOrder,
          created_at: answer.createdAt,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (error) return formatDbError(error);
      return { success: true };
    } catch (err) {
      return formatDbError(err);
    }
  },

  // ------------------------------------------------------------------
  // LEARNING PROFILE
  // ------------------------------------------------------------------
  async getLearningProfile(userId: string): Promise<{ profile: LearningProfileRecord | null; schemaMissing: boolean }> {
    const cached = readLocalCache<LearningProfileRecord | null>(userId, 'learning_profile', null);
    if (!isSupabaseConfigured() || !userId) return { profile: cached, schemaMissing: false };

    try {
      const { data, error } = await supabase
        .from('learning_profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) {
        if (isMissingTableError(error)) return { profile: cached, schemaMissing: true };
        return { profile: cached, schemaMissing: false };
      }
      if (!data) return { profile: null, schemaMissing: false };

      const record: LearningProfileRecord = {
        id: data.id,
        userId: data.user_id,
        sessionId: data.session_id || undefined,
        language: data.language || 'en',
        dailyAvailableMinutes: data.daily_available_minutes || 30,
        preferredMethods: Array.isArray(data.preferred_methods) ? data.preferred_methods : [],
        constraintsSummary: data.constraints_summary || '',
        knownFacts: Array.isArray(data.known_facts) ? data.known_facts : [],
        strengths: Array.isArray(data.strengths) ? data.strengths : [],
        developmentOpportunities: Array.isArray(data.development_opportunities) ? data.development_opportunities : [],
        assumptions: Array.isArray(data.assumptions) ? data.assumptions : [],
        uncertainties: Array.isArray(data.uncertainties) ? data.uncertainties : [],
        needsAnalysis: data.needs_analysis,
        ravanaMapping: Array.isArray(data.ravana_mapping) ? data.ravana_mapping : [],
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
      writeLocalCache(userId, 'learning_profile', record);
      return { profile: record, schemaMissing: false };
    } catch {
      return { profile: cached, schemaMissing: false };
    }
  },

  async saveLearningProfile(profile: LearningProfileRecord): Promise<DiscoveryWriteResult> {
    writeLocalCache(profile.userId, 'learning_profile', profile);
    if (!isSupabaseConfigured()) return { success: false, error: 'Supabase is not configured.' };
    try {
      const { error } = await supabase.from('learning_profiles').upsert(
        {
          id: profile.id,
          user_id: profile.userId,
          session_id: profile.sessionId ?? null,
          language: profile.language,
          daily_available_minutes: profile.dailyAvailableMinutes,
          preferred_methods: profile.preferredMethods,
          constraints_summary: profile.constraintsSummary,
          known_facts: profile.knownFacts,
          strengths: profile.strengths,
          development_opportunities: profile.developmentOpportunities,
          assumptions: profile.assumptions,
          uncertainties: profile.uncertainties,
          needs_analysis: profile.needsAnalysis,
          ravana_mapping: profile.ravanaMapping,
          created_at: profile.createdAt,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
      if (error) return formatDbError(error);
      return { success: true };
    } catch (err) {
      return formatDbError(err);
    }
  },

  // ------------------------------------------------------------------
  // SKILL ASSESSMENTS (20 Skill Categories, L1-L5)
  // ------------------------------------------------------------------
  async getSkillAssessments(userId: string): Promise<SkillAssessment[]> {
    const cached = readLocalCache<SkillAssessment[]>(userId, 'skill_assessments', []);
    if (!isSupabaseConfigured() || !userId) return cached;

    try {
      const { data, error } = await supabase
        .from('skill_assessments')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });

      if (error || !data) return cached;

      const list: SkillAssessment[] = data.map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        sessionId: d.session_id || undefined,
        categoryId: d.category_id,
        skillId: d.skill_id,
        skillName: d.skill_name,
        needGroup: d.need_group,
        ravanaHeads: Array.isArray(d.ravana_heads) ? d.ravana_heads : [],
        currentLevel: d.current_level,
        targetLevel: d.target_level,
        evidenceStatus: d.evidence_status,
        evidenceSummary: d.evidence_summary || '',
        prerequisites: Array.isArray(d.prerequisites) ? d.prerequisites : [],
        practicalApplication: d.practical_application || '',
        assessmentRequirement: d.assessment_requirement || '',
        uncertaintyNote: d.uncertainty_note || undefined,
        updatedAt: d.updated_at,
      }));
      writeLocalCache(userId, 'skill_assessments', list);
      return list;
    } catch {
      return cached;
    }
  },

  async saveSkillAssessments(userId: string, assessments: SkillAssessment[]): Promise<DiscoveryWriteResult> {
    writeLocalCache(userId, 'skill_assessments', assessments);
    if (!isSupabaseConfigured() || assessments.length === 0) return { success: true };
    try {
      const rows = assessments.map((s) => ({
        id: s.id,
        user_id: userId,
        session_id: s.sessionId ?? null,
        category_id: s.categoryId,
        skill_id: s.skillId,
        skill_name: s.skillName,
        need_group: s.needGroup,
        ravana_heads: s.ravanaHeads,
        current_level: s.currentLevel,
        target_level: s.targetLevel,
        evidence_status: s.evidenceStatus,
        evidence_summary: s.evidenceSummary,
        prerequisites: s.prerequisites,
        practical_application: s.practicalApplication,
        assessment_requirement: s.assessmentRequirement,
        uncertainty_note: s.uncertaintyNote ?? null,
        updated_at: new Date().toISOString(),
      }));
      const { error } = await supabase
        .from('skill_assessments')
        .upsert(rows, { onConflict: 'user_id,skill_id' });
      if (error) return formatDbError(error);
      return { success: true };
    } catch (err) {
      return formatDbError(err);
    }
  },

  // ------------------------------------------------------------------
  // PERSONALIZED ROADMAPS, STAGES & MILESTONES
  // ------------------------------------------------------------------
  async getActiveRoadmap(userId: string): Promise<{ roadmap: PersonalizedRoadmap | null; schemaMissing: boolean }> {
    const cached = readLocalCache<PersonalizedRoadmap | null>(userId, 'active_roadmap', null);
    if (!isSupabaseConfigured() || !userId) return { roadmap: cached, schemaMissing: false };

    try {
      const { data: rmRow, error: rmErr } = await supabase
        .from('personalized_roadmaps')
        .select('*')
        .eq('user_id', userId)
        .in('status', ['approved', 'pending_approval', 'draft'])
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (rmErr) {
        if (isMissingTableError(rmErr)) return { roadmap: cached, schemaMissing: true };
        return { roadmap: cached, schemaMissing: false };
      }
      if (!rmRow) return { roadmap: null, schemaMissing: false };

      const [{ data: stageRows }, { data: milestoneRows }] = await Promise.all([
        supabase
          .from('roadmap_stages')
          .select('*')
          .eq('roadmap_id', rmRow.id)
          .eq('user_id', userId)
          .order('stage_number', { ascending: true }),
        supabase
          .from('learning_milestones')
          .select('*')
          .eq('roadmap_id', rmRow.id)
          .eq('user_id', userId)
          .order('order_index', { ascending: true }),
      ]);

      const milestonesByStage = new Map<string, LearningMilestone[]>();
      for (const m of milestoneRows || []) {
        const list = milestonesByStage.get(m.stage_id) || [];
        list.push({
          id: m.id,
          roadmapId: m.roadmap_id,
          stageId: m.stage_id,
          userId: m.user_id,
          orderIndex: m.order_index || 0,
          cadence: m.cadence || 'weekly',
          weekNumber: m.week_number || 1,
          title: m.title,
          milestoneType: m.milestone_type,
          description: m.description || '',
          skillCategoryId: m.skill_category_id || '',
          skillName: m.skill_name || '',
          targetCompetency: m.target_competency || 'L2',
          prerequisites: Array.isArray(m.prerequisites) ? m.prerequisites : [],
          masteryCriteria: m.mastery_criteria || '',
          whyRecommended: m.why_recommended || '',
          alternativePath: m.alternative_path || '',
          linkedChapterId: m.linked_chapter_id || undefined,
          estimatedMinutes: m.estimated_minutes || 30,
          accessibilityNote: m.accessibility_note || undefined,
          status: m.status || 'not_started',
          evidenceNotes: m.evidence_notes || undefined,
          completedAt: m.completed_at || undefined,
        });
        milestonesByStage.set(m.stage_id, list);
      }

      const stages: RoadmapStagePlan[] = (stageRows || []).map((st: any) => ({
        id: st.id,
        roadmapId: st.roadmap_id,
        userId: st.user_id,
        stageNumber: st.stage_number,
        canonicalStageType: st.canonical_stage_type,
        title: st.title,
        objective: st.objective || '',
        rationale: st.rationale || '',
        expectedOutcome: st.expected_outcome || '',
        prerequisites: Array.isArray(st.prerequisites) ? st.prerequisites : [],
        alternativeApproach: st.alternative_approach || '',
        ravanaHeads: Array.isArray(st.ravana_heads) ? st.ravana_heads : [],
        skillCategoryIds: Array.isArray(st.skill_category_ids) ? st.skill_category_ids : [],
        estimatedWeeks: st.estimated_weeks || 2,
        status: st.status || 'active',
        milestones: milestonesByStage.get(st.id) || [],
      }));

      const roadmap: PersonalizedRoadmap = {
        id: rmRow.id,
        userId: rmRow.user_id,
        sessionId: rmRow.session_id || undefined,
        profileId: rmRow.profile_id || undefined,
        version: rmRow.version || 1,
        title: rmRow.title,
        summary: rmRow.summary || '',
        status: rmRow.status,
        language: rmRow.language || 'en',
        dailyMinutes: rmRow.daily_minutes || 30,
        totalEstimatedWeeks: rmRow.total_estimated_weeks || 12,
        prioritySubjects: Array.isArray(rmRow.priority_subjects) ? rmRow.priority_subjects : [],
        assumptionsDisclosed: Array.isArray(rmRow.assumptions_disclosed) ? rmRow.assumptions_disclosed : [],
        independentChoicePrompt: rmRow.independent_choice_prompt || '',
        noGuaranteeNotice: rmRow.no_guarantee_notice || '',
        userApprovalNotes: rmRow.user_approval_notes || undefined,
        approvedAt: rmRow.approved_at || undefined,
        stages,
        createdAt: rmRow.created_at,
        updatedAt: rmRow.updated_at,
      };
      writeLocalCache(userId, 'active_roadmap', roadmap);
      return { roadmap, schemaMissing: false };
    } catch {
      return { roadmap: cached, schemaMissing: false };
    }
  },

  async saveFullRoadmap(roadmap: PersonalizedRoadmap): Promise<DiscoveryWriteResult<PersonalizedRoadmap>> {
    writeLocalCache(roadmap.userId, 'active_roadmap', roadmap);
    if (!isSupabaseConfigured()) return { success: false, error: 'Supabase is not configured.' };

    try {
      const { error: rmErr } = await supabase.from('personalized_roadmaps').upsert(
        {
          id: roadmap.id,
          user_id: roadmap.userId,
          session_id: roadmap.sessionId ?? null,
          profile_id: roadmap.profileId ?? null,
          version: roadmap.version,
          title: roadmap.title,
          summary: roadmap.summary,
          status: roadmap.status,
          language: roadmap.language,
          daily_minutes: roadmap.dailyMinutes,
          total_estimated_weeks: roadmap.totalEstimatedWeeks,
          priority_subjects: roadmap.prioritySubjects,
          assumptions_disclosed: roadmap.assumptionsDisclosed,
          independent_choice_prompt: roadmap.independentChoicePrompt,
          no_guarantee_notice: roadmap.noGuaranteeNotice,
          user_approval_notes: roadmap.userApprovalNotes ?? null,
          approved_at: roadmap.approvedAt ?? null,
          created_at: roadmap.createdAt,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (rmErr) return formatDbError(rmErr);

      if (roadmap.stages.length > 0) {
        const stageRows = roadmap.stages.map((st) => ({
          id: st.id,
          roadmap_id: roadmap.id,
          user_id: roadmap.userId,
          stage_number: st.stageNumber,
          canonical_stage_type: st.canonicalStageType,
          title: st.title,
          objective: st.objective,
          rationale: st.rationale,
          expected_outcome: st.expectedOutcome,
          prerequisites: st.prerequisites,
          alternative_approach: st.alternativeApproach,
          ravana_heads: st.ravanaHeads,
          skill_category_ids: st.skillCategoryIds,
          estimated_weeks: st.estimatedWeeks,
          status: st.status,
        }));
        const { error: stErr } = await supabase.from('roadmap_stages').upsert(stageRows, { onConflict: 'id' });
        if (stErr) return formatDbError(stErr);

        const milestoneRows = roadmap.stages.flatMap((st) =>
          st.milestones.map((ms) => ({
            id: ms.id,
            roadmap_id: roadmap.id,
            stage_id: st.id,
            user_id: roadmap.userId,
            order_index: ms.orderIndex,
            cadence: ms.cadence,
            week_number: ms.weekNumber,
            title: ms.title,
            milestone_type: ms.milestoneType,
            description: ms.description,
            skill_category_id: ms.skillCategoryId,
            skill_name: ms.skillName,
            target_competency: ms.targetCompetency,
            prerequisites: ms.prerequisites,
            mastery_criteria: ms.masteryCriteria,
            why_recommended: ms.whyRecommended,
            alternative_path: ms.alternativePath,
            linked_chapter_id: ms.linkedChapterId ?? null,
            estimated_minutes: ms.estimatedMinutes,
            accessibility_note: ms.accessibilityNote ?? null,
            status: ms.status,
            evidence_notes: ms.evidenceNotes ?? null,
            completed_at: ms.completedAt ?? null,
          }))
        );
        if (milestoneRows.length > 0) {
          const { error: msErr } = await supabase.from('learning_milestones').upsert(milestoneRows, { onConflict: 'id' });
          if (msErr) return formatDbError(msErr);
        }
      }

      return { success: true, data: roadmap };
    } catch (err) {
      return formatDbError(err);
    }
  },

  async updateMilestoneProgress(
    userId: string,
    roadmap: PersonalizedRoadmap,
    milestone: LearningMilestone
  ): Promise<DiscoveryWriteResult> {
    writeLocalCache(userId, 'active_roadmap', roadmap);
    if (!isSupabaseConfigured()) return { success: false, error: 'Supabase is not configured.' };
    try {
      const { error } = await supabase
        .from('learning_milestones')
        .update({
          status: milestone.status,
          evidence_notes: milestone.evidenceNotes ?? null,
          completed_at: milestone.completedAt ?? null,
        })
        .eq('id', milestone.id)
        .eq('user_id', userId);
      if (error) return formatDbError(error);
      return { success: true };
    } catch (err) {
      return formatDbError(err);
    }
  },

  async updateStageStatus(
    userId: string,
    stageId: string,
    status: RoadmapStagePlan['status']
  ): Promise<DiscoveryWriteResult> {
    if (!isSupabaseConfigured()) return { success: false, error: 'Supabase is not configured.' };
    try {
      const { error } = await supabase
        .from('roadmap_stages')
        .update({ status })
        .eq('id', stageId)
        .eq('user_id', userId);
      if (error) return formatDbError(error);
      return { success: true };
    } catch (err) {
      return formatDbError(err);
    }
  },

  // ------------------------------------------------------------------
  // ROADMAP REVISIONS
  // ------------------------------------------------------------------
  async getRevisions(userId: string, roadmapId: string): Promise<RoadmapRevision[]> {
    const cached = readLocalCache<RoadmapRevision[]>(userId, `revisions_${roadmapId}`, []);
    if (!isSupabaseConfigured() || !userId || !roadmapId) return cached;
    try {
      const { data, error } = await supabase
        .from('roadmap_revisions')
        .select('*')
        .eq('user_id', userId)
        .eq('roadmap_id', roadmapId)
        .order('created_at', { ascending: false });

      if (error || !data) return cached;
      const list: RoadmapRevision[] = data.map((r: any) => ({
        id: r.id,
        roadmapId: r.roadmap_id,
        userId: r.user_id,
        fromVersion: r.from_version,
        proposedVersion: r.proposed_version,
        status: r.status,
        triggerReason: r.trigger_reason || '',
        evidenceSummary: r.evidence_summary || '',
        sufficientEvidence: Boolean(r.sufficient_evidence),
        changes: Array.isArray(r.changes) ? r.changes : [],
        proposedStagesSnapshot: r.proposed_stages_snapshot || undefined,
        userDecisionNotes: r.user_decision_notes || undefined,
        createdAt: r.created_at,
        decidedAt: r.decided_at || undefined,
      }));
      writeLocalCache(userId, `revisions_${roadmapId}`, list);
      return list;
    } catch {
      return cached;
    }
  },

  async saveRevision(revision: RoadmapRevision, allRevisions: RoadmapRevision[]): Promise<DiscoveryWriteResult> {
    writeLocalCache(revision.userId, `revisions_${revision.roadmapId}`, allRevisions);
    if (!isSupabaseConfigured()) return { success: false, error: 'Supabase is not configured.' };
    try {
      const { error } = await supabase.from('roadmap_revisions').upsert(
        {
          id: revision.id,
          roadmap_id: revision.roadmapId,
          user_id: revision.userId,
          from_version: revision.fromVersion,
          proposed_version: revision.proposedVersion,
          status: revision.status,
          trigger_reason: revision.triggerReason,
          evidence_summary: revision.evidenceSummary,
          sufficient_evidence: revision.sufficientEvidence,
          changes: revision.changes,
          proposed_stages_snapshot: revision.proposedStagesSnapshot ?? null,
          user_decision_notes: revision.userDecisionNotes ?? null,
          created_at: revision.createdAt,
          decided_at: revision.decidedAt ?? null,
        },
        { onConflict: 'id' }
      );
      if (error) return formatDbError(error);
      return { success: true };
    } catch (err) {
      return formatDbError(err);
    }
  },
};
