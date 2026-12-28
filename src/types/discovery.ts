import type { HeadId, LanguageCode } from './index';

// -------------------------------------------------------------
// DISCOVERY DIMENSIONS (15 Progressive Assessment Areas)
// -------------------------------------------------------------
export type DiscoveryDimensionId =
  | 'background_age'
  | 'education_knowledge'
  | 'existing_skills'
  | 'interests_curiosity'
  | 'career_goals'
  | 'short_long_ambitions'
  | 'challenges_weaknesses'
  | 'daily_time'
  | 'learning_methods'
  | 'language_preferences'
  | 'tech_resources'
  | 'practical_constraints'
  | 'personal_priorities'
  | 'responsibilities_lifestyle'
  | 'desired_capabilities';

export type CompetencyLevel = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';
export type LearningNeedGroup = 'A' | 'B' | 'C' | 'D' | 'E';

export type DiscoverySessionStatus = 'in_progress' | 'analyzing' | 'completed' | 'archived';

export interface DiscoverySession {
  id: string;
  userId: string;
  status: DiscoverySessionStatus;
  language: LanguageCode;
  coveredDimensions: DiscoveryDimensionId[];
  skippedDimensions: DiscoveryDimensionId[];
  currentQuestion: DiscoveryQuestion | null;
  questionCount: number;
  maxQuestions: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface DiscoveryQuestion {
  id: string;
  dimensionId: DiscoveryDimensionId;
  dimensionLabel: string;
  prompt: string;
  whyAsking: string;
  inputHint: string;
  suggestedChoices: string[];
  allowMultipleChoices: boolean;
  canSkip: boolean;
  readyToAnalyze?: boolean;
  readinessSummary?: string;
}

export interface DiscoveryAnswer {
  id: string;
  sessionId: string;
  userId: string;
  dimensionId: DiscoveryDimensionId;
  questionPrompt: string;
  answerText: string;
  selectedChoices: string[];
  isSkipped: boolean;
  sequenceOrder: number;
  createdAt: string;
  updatedAt: string;
}

// -------------------------------------------------------------
// LEARNING NEEDS ANALYSIS & PROFILE
// -------------------------------------------------------------
export interface LearningNeedItem {
  id: string;
  title: string;
  group: LearningNeedGroup;
  priority: 'high' | 'medium' | 'low';
  whyNeeded: string;
  evidenceFromAnswers: string;
  isFactVsRecommendation: 'observed_fact' | 'ai_recommendation';
  confidence: 'high' | 'moderate' | 'tentative';
  uncertaintyNote?: string;
  ravanaHeads: HeadId[];
  skillCategoryIds: string[];
  requiredSkillIds: string[];
  prerequisites: string[];
  canDevelopSimultaneouslyWith: string[];
  recommendedOrder: number;
  accessibilityNote?: string;
}

export interface RavanaDimensionMapping {
  headId: HeadId;
  relevance: 'primary' | 'supporting' | 'deferred';
  rationale: string;
  linkedNeedTitles: string[];
}

export interface SkillAssessment {
  id: string;
  userId: string;
  sessionId?: string;
  categoryId: string;
  skillId: string;
  skillName: string;
  needGroup: LearningNeedGroup;
  ravanaHeads: HeadId[];
  currentLevel: CompetencyLevel;
  targetLevel: CompetencyLevel;
  evidenceStatus: 'self_reported' | 'assessed' | 'unverified' | 'demonstrated';
  evidenceSummary: string;
  prerequisites: string[];
  practicalApplication: string;
  assessmentRequirement: string;
  uncertaintyNote?: string;
  updatedAt: string;
}

export interface LearningNeedsAnalysis {
  summary: string;
  knownFacts: string[];
  alreadyStrongAreas: string[];
  missingEssentialSkills: string[];
  interestOpportunities: string[];
  priorityImprovements: string[];
  assumptionsAndUncertainties: string[];
  deferredTopicsNote: string;
  learningNeeds: LearningNeedItem[];
  ravanaMapping: RavanaDimensionMapping[];
  skillAssessments: Omit<SkillAssessment, 'id' | 'userId' | 'sessionId' | 'updatedAt'>[];
  analyzedAt: string;
}

export interface LearningProfileRecord {
  id: string;
  userId: string;
  sessionId?: string;
  language: LanguageCode;
  dailyAvailableMinutes: number;
  preferredMethods: string[];
  constraintsSummary: string;
  knownFacts: string[];
  strengths: string[];
  developmentOpportunities: string[];
  assumptions: string[];
  uncertainties: string[];
  needsAnalysis: LearningNeedsAnalysis;
  ravanaMapping: RavanaDimensionMapping[];
  createdAt: string;
  updatedAt: string;
}

// -------------------------------------------------------------
// PERSONALIZED ADAPTIVE ROADMAP, STAGES, MILESTONES & REVISIONS
// -------------------------------------------------------------
export type RoadmapStatus = 'draft' | 'pending_approval' | 'approved' | 'superseded' | 'archived';

export type MilestoneType =
  | 'lesson'
  | 'exercise'
  | 'project'
  | 'knowledge_check'
  | 'reflection';

export interface LearningMilestone {
  id: string;
  roadmapId: string;
  stageId: string;
  userId: string;
  orderIndex: number;
  cadence: 'weekly' | 'monthly';
  weekNumber: number;
  title: string;
  milestoneType: MilestoneType;
  description: string;
  skillCategoryId: string;
  skillName: string;
  targetCompetency: CompetencyLevel;
  prerequisites: string[];
  masteryCriteria: string;
  whyRecommended: string;
  alternativePath: string;
  linkedChapterId?: string;
  estimatedMinutes: number;
  accessibilityNote?: string;
  status: 'not_started' | 'in_progress' | 'evidence_submitted' | 'completed';
  evidenceNotes?: string;
  completedAt?: string;
}

export interface RoadmapStagePlan {
  id: string;
  roadmapId: string;
  userId: string;
  stageNumber: number;
  canonicalStageType:
    | 'essential_foundation'
    | 'personal_development'
    | 'goal_oriented'
    | 'advanced_intelligence'
    | 'future_readiness';
  title: string;
  objective: string;
  rationale: string;
  expectedOutcome: string;
  prerequisites: string[];
  alternativeApproach: string;
  ravanaHeads: HeadId[];
  skillCategoryIds: string[];
  estimatedWeeks: number;
  status: 'locked' | 'active' | 'completed';
  milestones: LearningMilestone[];
}

export interface PersonalizedRoadmap {
  id: string;
  userId: string;
  sessionId?: string;
  profileId?: string;
  version: number;
  title: string;
  summary: string;
  status: RoadmapStatus;
  language: LanguageCode;
  dailyMinutes: number;
  totalEstimatedWeeks: number;
  prioritySubjects: string[];
  assumptionsDisclosed: string[];
  independentChoicePrompt: string;
  noGuaranteeNotice: string;
  stages: RoadmapStagePlan[];
  userApprovalNotes?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RoadmapRevisionChange {
  area: string;
  changeType: 'add' | 'reorder' | 'adjust_pace' | 'promote_level' | 'defer' | 'update_goal';
  before: string;
  after: string;
  reason: string;
  evidenceUsed: string;
}

export interface RoadmapRevision {
  id: string;
  roadmapId: string;
  userId: string;
  fromVersion: number;
  proposedVersion: number;
  status: 'pending' | 'approved' | 'declined';
  triggerReason: string;
  evidenceSummary: string;
  sufficientEvidence: boolean;
  changes: RoadmapRevisionChange[];
  proposedStagesSnapshot?: RoadmapStagePlan[];
  userDecisionNotes?: string;
  createdAt: string;
  decidedAt?: string;
}
