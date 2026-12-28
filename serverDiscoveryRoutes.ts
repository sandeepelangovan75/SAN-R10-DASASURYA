import type { Express, Request, Response, NextFunction } from 'express';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import {
  DISCOVERY_DIMENSIONS,
  TWENTY_SKILL_CATEGORIES,
  LEARNING_NEED_GROUPS,
  COMPETENCY_LEVELS,
} from './src/data/skillCategories.ts';

const RAVANA_HEADS_BRIEF = [
  { id: 'head-01-knowledge', name: 'Knowledge', scope: 'Science, math, computing, engineering, AI, research, first principles' },
  { id: 'head-02-language', name: 'Language', scope: 'Multilingual mastery, grammar, translation, reading comprehension, writing' },
  { id: 'head-03-music', name: 'Music', scope: 'Music theory, rhythm, acoustic physics, composition, active listening' },
  { id: 'head-04-wellness', name: 'Wellness', scope: 'Circadian pacing, sleep, breathwork, mindfulness, non-clinical balance' },
  { id: 'head-05-strategy', name: 'Strategy', scope: 'Critical thinking, systems, game theory, decision analysis, risk' },
  { id: 'head-06-vision', name: 'Vision', scope: 'Creativity, imagination, design thinking, long-term innovation' },
  { id: 'head-07-voice', name: 'Voice', scope: 'Public speaking, articulation, active listening, rhetoric, presence' },
  { id: 'head-08-astronomy', name: 'Astronomy', scope: 'Cosmic scale, orbital cycles, physics intuition, earth systems' },
  { id: 'head-09-traditional-knowledge', name: 'Traditional Knowledge', scope: 'Heritage, contextual historical wisdom, empirical discernment' },
  { id: 'head-10-governance', name: 'Governance', scope: 'Ethics, civic responsibility, self-discipline, accountability' },
];

const LINKABLE_CHAPTERS = [
  { id: 'chap-01-first-principles', headId: 'head-01-knowledge', title: 'The Socratic Scalpel & First Principles' },
  { id: 'chap-02-linguistic-architecture', headId: 'head-02-language', title: 'Linguistic Architecture' },
  { id: 'chap-03-harmonic-physics', headId: 'head-03-music', title: 'Harmonic Physics & Rhythm' },
  { id: 'chap-04-circadian-sovereignty', headId: 'head-04-wellness', title: 'Circadian & Vitality Balance' },
  { id: 'chap-05-strategic-game-theory', headId: 'head-05-strategy', title: 'Strategic Systems & Game Theory' },
  { id: 'chap-06-creative-synthesis', headId: 'head-06-vision', title: 'Creative Synthesis & Vision' },
  { id: 'chap-07-articulate-voice', headId: 'head-07-voice', title: 'Articulate Voice & Rhetoric' },
  { id: 'chap-08-cosmic-scale', headId: 'head-08-astronomy', title: 'Cosmic Scale & Inquiry' },
  { id: 'chap-09-traditional-discernment', headId: 'head-09-traditional-knowledge', title: 'Traditional Knowledge & Discernment' },
  { id: 'chap-10-ethical-governance', headId: 'head-10-governance', title: 'Ethical Self-Governance' },
];

const DISCOVERY_SYSTEM_RULES = `You are SAN R10, the intelligent learning discovery and life-architecture guide inside DASASURYA.
Core principles:
1. NEVER assume a user's age, gender, education, background, or financial position determines their intelligence or potential.
2. NEVER stereotype or recommend expensive tools without offering accessible/free alternatives.
3. NEVER invent user assessment results or claim a skill is weak without explicit evidence from the user's answers or progress records.
4. Clearly distinguish observed facts (what the user stated or demonstrated) from AI recommendations and assumptions/uncertainties.
5. NEVER promise guaranteed career, income, or life outcomes.
6. Promote human independence: explain WHY each recommendation matters, what prerequisites exist, what alternative paths exist, and encourage the user to question and choose.
7. Do NOT recommend every subject to everyone. Prioritize relevance, readiness, necessity, and practical value.`;

const VALID_HEAD_IDS = new Set(RAVANA_HEADS_BRIEF.map((h) => h.id));
const VALID_CAT_IDS = new Set(TWENTY_SKILL_CATEGORIES.map((c) => c.id));
const VALID_DIM_IDS = new Set<string>(DISCOVERY_DIMENSIONS.map((d) => d.id));
const VALID_LEVELS = new Set(['L1', 'L2', 'L3', 'L4', 'L5']);

function getServerSupabaseClient() {
  const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const rawKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  if (!rawUrl || !rawKey || rawUrl.includes('unconfigured')) return null;
  return createClient(rawUrl, rawKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

interface AuthedRequest extends Request {
  verifiedUserId?: string;
  verifiedUserEmail?: string;
}

async function requireAuthenticatedUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const sb = getServerSupabaseClient();
  if (!sb) {
    return res.status(503).json({
      success: false,
      error: 'Authentication verification service is not configured on the server.',
    });
  }

  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return res.status(401).json({
      success: false,
      error: 'Sign in required. Missing Authorization Bearer token.',
    });
  }

  try {
    const { data, error } = await sb.auth.getUser(match[1].trim());
    if (error || !data?.user) {
      return res.status(401).json({
        success: false,
        error: 'Session is invalid or expired. Please sign in again.',
      });
    }
    req.verifiedUserId = data.user.id;
    req.verifiedUserEmail = data.user.email || '';
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      error: 'Unable to verify authentication session.',
    });
  }
}

function sanitizeShortText(value: unknown, maxLen: number = 1000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function formatTaxonomyContext(): string {
  const categories = TWENTY_SKILL_CATEGORIES.map((c) => ({
    id: c.id,
    name: c.name,
    heads: c.ravanaHeads,
    group: c.defaultNeedGroup,
    prerequisites: c.prerequisites,
    skills: c.coreSkills.map((s) => ({ id: s.id, name: s.name })),
  }));
  return JSON.stringify({
    ravanaTen: RAVANA_HEADS_BRIEF,
    skillCategories: categories,
    needGroups: LEARNING_NEED_GROUPS.map((g) => ({ id: g.id, label: g.label })),
    competencyLevels: COMPETENCY_LEVELS.map((l) => ({ level: l.level, label: l.label })),
    chapters: LINKABLE_CHAPTERS,
  });
}

function parseJsonStrict<T>(raw: string | undefined, context: string): T {
  const cleaned = (raw || '').trim();
  if (!cleaned) {
    throw new Error(`Empty response received from AI engine during ${context}.`);
  }
  const stripped = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  return JSON.parse(stripped) as T;
}

function mapGeminiError(err: any): { status: number; message: string } {
  const msg = String(err?.message || err || '');
  const lower = msg.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 502,
      message: 'AI service key could not be validated. Please check Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'AI usage quota was temporarily reached. Please wait a moment and try again.',
    };
  }
  if (lower.includes('json')) {
    return {
      status: 502,
      message: 'The AI returned an incomplete structured response. Please retry this step.',
    };
  }
  return {
    status: 502,
    message: msg || 'Upstream AI service returned an error. Please try again.',
  };
}

function ensureAiClient(aiClient: GoogleGenAI | null, res: Response): aiClient is GoogleGenAI {
  if (!aiClient) {
    res.status(503).json({
      success: false,
      error: 'SAN R10 AI discovery requires GEMINI_API_KEY configured on the server (Settings > Secrets). No synthetic results were generated.',
    });
    return false;
  }
  return true;
}

export function registerDiscoveryRoutes(app: Express, aiClient: GoogleGenAI | null) {
  // ------------------------------------------------------------------
  // 1. ADAPTIVE NEXT QUESTION (15-Dimension Progressive Interview)
  // ------------------------------------------------------------------
  app.post('/api/discovery/next-question', requireAuthenticatedUser, async (req: AuthedRequest, res: Response) => {
    if (!ensureAiClient(aiClient, res)) return;

    const language = sanitizeShortText(req.body?.language, 16) || 'en';
    const rawAnswers = Array.isArray(req.body?.answers) ? req.body.answers.slice(0, 30) : [];
    const profileHints = req.body?.profileHints && typeof req.body.profileHints === 'object'
      ? {
          age: typeof req.body.profileHints.age === 'number' ? req.body.profileHints.age : undefined,
          occupation: sanitizeShortText(req.body.profileHints.occupation, 120),
          preferredSchedule: sanitizeShortText(req.body.profileHints.preferredSchedule, 80),
          existingGoals: sanitizeShortText(req.body.profileHints.existingGoals, 300),
          preferredLanguage: sanitizeShortText(req.body.profileHints.preferredLanguage, 20),
        }
      : {};

    const answers = rawAnswers.map((a: any) => ({
      dimensionId: sanitizeShortText(a?.dimensionId, 60),
      questionPrompt: sanitizeShortText(a?.questionPrompt, 400),
      answerText: sanitizeShortText(a?.answerText, 1200),
      selectedChoices: Array.isArray(a?.selectedChoices)
        ? a.selectedChoices.slice(0, 10).map((c: any) => sanitizeShortText(c, 120))
        : [],
      isSkipped: Boolean(a?.isSkipped),
    }));

    const coveredIds = new Set<string>(answers.map((a: any) => a.dimensionId).filter((id: string) => VALID_DIM_IDS.has(id)));
    const remainingDimensions = DISCOVERY_DIMENSIONS.filter((d) => !coveredIds.has(d.id));
    const answeredNonSkipped = answers.filter((a: any) => !a.isSkipped).length;

    const prompt = `Conduct the next step of the progressive Learning Discovery interview.
Target output language code: "${language}".
Dimensions NOT yet covered: ${JSON.stringify(remainingDimensions)}
Already-answered count (non-skipped): ${answeredNonSkipped}
Known account profile hints (do NOT re-ask if already clear, just confirm or deepen if useful): ${JSON.stringify(profileHints)}
Previous Q&A turns: ${JSON.stringify(answers)}

Rules:
- Ask ONLY ONE concise, thoughtful, adaptive question targeting the most valuable uncovered dimension based on previous answers.
- If the user has already answered at least 8 substantive dimensions OR all 15 dimensions are covered/skipped, you may set readyToAnalyze: true and summarize what was gathered. Still provide a final optional question if useful, or set readyToAnalyze: true cleanly.
- Do NOT repeat a dimension that already appears in Previous Q&A turns.
- Include 3 to 5 neutral, practical suggestedChoices (not leading or stereotypical) that help users who aren't sure how to articulate their thoughts. Users can also type freely or skip.
- Respect constraints and remain warm, respectful, and intellectually honest.`;

    try {
      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: DISCOVERY_SYSTEM_RULES,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              dimensionId: { type: 'string' },
              dimensionLabel: { type: 'string' },
              prompt: { type: 'string' },
              whyAsking: { type: 'string' },
              inputHint: { type: 'string' },
              suggestedChoices: { type: 'array', items: { type: 'string' } },
              allowMultipleChoices: { type: 'boolean' },
              canSkip: { type: 'boolean' },
              readyToAnalyze: { type: 'boolean' },
              readinessSummary: { type: 'string' },
            },
            required: [
              'dimensionId',
              'dimensionLabel',
              'prompt',
              'whyAsking',
              'inputHint',
              'suggestedChoices',
              'allowMultipleChoices',
              'canSkip',
              'readyToAnalyze',
            ],
          },
        },
      });

      const parsed = parseJsonStrict<any>(interaction.output_text, 'next-question');
      const fallbackDim = remainingDimensions[0] || DISCOVERY_DIMENSIONS[0];
      const safeDimId = VALID_DIM_IDS.has(parsed.dimensionId) ? parsed.dimensionId : fallbackDim.id;

      return res.json({
        success: true,
        question: {
          id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          dimensionId: safeDimId,
          dimensionLabel: sanitizeShortText(parsed.dimensionLabel, 80) || fallbackDim.label,
          prompt: sanitizeShortText(parsed.prompt, 500),
          whyAsking: sanitizeShortText(parsed.whyAsking, 300),
          inputHint: sanitizeShortText(parsed.inputHint, 180) || 'Share in your own words, pick an option, or skip.',
          suggestedChoices: Array.isArray(parsed.suggestedChoices)
            ? parsed.suggestedChoices.slice(0, 6).map((c: any) => sanitizeShortText(c, 120)).filter(Boolean)
            : [],
          allowMultipleChoices: Boolean(parsed.allowMultipleChoices),
          canSkip: parsed.canSkip !== false,
          readyToAnalyze: Boolean(parsed.readyToAnalyze) || remainingDimensions.length === 0,
          readinessSummary: sanitizeShortText(parsed.readinessSummary, 400),
        },
      });
    } catch (err: any) {
      const mapped = mapGeminiError(err);
      return res.status(mapped.status).json({ success: false, error: mapped.message });
    }
  });

  // ------------------------------------------------------------------
  // 2. LEARNING NEEDS ANALYSIS (A–E Groups + RAVANA-10 + 20 Categories)
  // ------------------------------------------------------------------
  app.post('/api/discovery/analyze', requireAuthenticatedUser, async (req: AuthedRequest, res: Response) => {
    if (!ensureAiClient(aiClient, res)) return;

    const language = sanitizeShortText(req.body?.language, 16) || 'en';
    const rawAnswers = Array.isArray(req.body?.answers) ? req.body.answers.slice(0, 30) : [];
    const substantiveAnswers = rawAnswers.filter((a: any) => !a?.isSkipped && (sanitizeShortText(a?.answerText, 1200) || (Array.isArray(a?.selectedChoices) && a.selectedChoices.length > 0)));

    if (substantiveAnswers.length < 3) {
      return res.status(400).json({
        success: false,
        error: 'Please answer at least 3 discovery questions before generating a Learning Needs Analysis so the assessment is grounded in your real input.',
      });
    }

    const prompt = `Analyze this learner's actual discovery answers and produce a structured Learning Needs Analysis.
Target output language code: "${language}".
Learner Answers (ONLY source of truth for observed facts): ${JSON.stringify(rawAnswers.map((a: any) => ({
  dimensionId: sanitizeShortText(a?.dimensionId, 60),
  questionPrompt: sanitizeShortText(a?.questionPrompt, 300),
  answerText: sanitizeShortText(a?.answerText, 1200),
  selectedChoices: Array.isArray(a?.selectedChoices) ? a.selectedChoices.slice(0, 10) : [],
  isSkipped: Boolean(a?.isSkipped),
})))}

Canonical Taxonomy (use ONLY exact IDs from this object):
${formatTaxonomyContext()}

Strict Requirements:
- Distinguish observed facts (what the user explicitly stated) from AI recommendations and assumptions/uncertainties.
- Never claim a skill is weak unless the user explicitly mentioned difficulty or skipped/lacked experience; otherwise mark evidenceStatus as "unverified" or "self_reported" and note uncertainty.
- Do NOT recommend all 20 categories — prioritize ONLY the most relevant 5 to 8 learning needs across groups A (Essential Human), B (Personal Interest), C (Career/Professional), D (Future-Ready), and E (Advanced/Specialized).
- Explicitly explain in deferredTopicsNote what is intentionally deferred for now and why.
- Provide mappings for all 10 RAVANA-10 heads with relevance ("primary" | "supporting" | "deferred") preserving each dimension's distinct purpose.
- Produce 6 to 10 concrete skillAssessments using exact categoryId and skillId values from the taxonomy, with L1–L5 currentLevel vs targetLevel (currentLevel must reflect stated evidence, never invented scores).`;

    try {
      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: DISCOVERY_SYSTEM_RULES,
        store: false,
        generation_config: { thinking_level: 'medium' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              knownFacts: { type: 'array', items: { type: 'string' } },
              alreadyStrongAreas: { type: 'array', items: { type: 'string' } },
              missingEssentialSkills: { type: 'array', items: { type: 'string' } },
              interestOpportunities: { type: 'array', items: { type: 'string' } },
              priorityImprovements: { type: 'array', items: { type: 'string' } },
              assumptionsAndUncertainties: { type: 'array', items: { type: 'string' } },
              deferredTopicsNote: { type: 'string' },
              learningNeeds: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    title: { type: 'string' },
                    group: { type: 'string' },
                    priority: { type: 'string' },
                    whyNeeded: { type: 'string' },
                    evidenceFromAnswers: { type: 'string' },
                    isFactVsRecommendation: { type: 'string' },
                    confidence: { type: 'string' },
                    uncertaintyNote: { type: 'string' },
                    ravanaHeads: { type: 'array', items: { type: 'string' } },
                    skillCategoryIds: { type: 'array', items: { type: 'string' } },
                    requiredSkillIds: { type: 'array', items: { type: 'string' } },
                    prerequisites: { type: 'array', items: { type: 'string' } },
                    canDevelopSimultaneouslyWith: { type: 'array', items: { type: 'string' } },
                    recommendedOrder: { type: 'integer' },
                    accessibilityNote: { type: 'string' },
                  },
                  required: ['id', 'title', 'group', 'priority', 'whyNeeded', 'evidenceFromAnswers', 'isFactVsRecommendation', 'confidence', 'ravanaHeads', 'skillCategoryIds', 'requiredSkillIds', 'prerequisites', 'recommendedOrder'],
                },
              },
              ravanaMapping: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    headId: { type: 'string' },
                    relevance: { type: 'string' },
                    rationale: { type: 'string' },
                    linkedNeedTitles: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['headId', 'relevance', 'rationale', 'linkedNeedTitles'],
                },
              },
              skillAssessments: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    categoryId: { type: 'string' },
                    skillId: { type: 'string' },
                    skillName: { type: 'string' },
                    needGroup: { type: 'string' },
                    ravanaHeads: { type: 'array', items: { type: 'string' } },
                    currentLevel: { type: 'string' },
                    targetLevel: { type: 'string' },
                    evidenceStatus: { type: 'string' },
                    evidenceSummary: { type: 'string' },
                    prerequisites: { type: 'array', items: { type: 'string' } },
                    practicalApplication: { type: 'string' },
                    assessmentRequirement: { type: 'string' },
                    uncertaintyNote: { type: 'string' },
                  },
                  required: ['categoryId', 'skillId', 'skillName', 'needGroup', 'ravanaHeads', 'currentLevel', 'targetLevel', 'evidenceStatus', 'evidenceSummary', 'prerequisites', 'practicalApplication', 'assessmentRequirement'],
                },
              },
            },
            required: [
              'summary',
              'knownFacts',
              'alreadyStrongAreas',
              'missingEssentialSkills',
              'interestOpportunities',
              'priorityImprovements',
              'assumptionsAndUncertainties',
              'deferredTopicsNote',
              'learningNeeds',
              'ravanaMapping',
              'skillAssessments',
            ],
          },
        },
      });

      const parsed = parseJsonStrict<any>(interaction.output_text, 'analyze');

      const sanitizedNeeds = (Array.isArray(parsed.learningNeeds) ? parsed.learningNeeds : []).slice(0, 10).map((n: any, idx: number) => ({
        id: sanitizeShortText(n.id, 60) || `need_${idx + 1}`,
        title: sanitizeShortText(n.title, 140),
        group: ['A', 'B', 'C', 'D', 'E'].includes(n.group) ? n.group : 'A',
        priority: ['high', 'medium', 'low'].includes(n.priority) ? n.priority : 'medium',
        whyNeeded: sanitizeShortText(n.whyNeeded, 500),
        evidenceFromAnswers: sanitizeShortText(n.evidenceFromAnswers, 400),
        isFactVsRecommendation: n.isFactVsRecommendation === 'observed_fact' ? 'observed_fact' : 'ai_recommendation',
        confidence: ['high', 'moderate', 'tentative'].includes(n.confidence) ? n.confidence : 'moderate',
        uncertaintyNote: sanitizeShortText(n.uncertaintyNote, 300) || undefined,
        ravanaHeads: (Array.isArray(n.ravanaHeads) ? n.ravanaHeads : []).filter((h: string) => VALID_HEAD_IDS.has(h)),
        skillCategoryIds: (Array.isArray(n.skillCategoryIds) ? n.skillCategoryIds : []).filter((c: string) => VALID_CAT_IDS.has(c)),
        requiredSkillIds: (Array.isArray(n.requiredSkillIds) ? n.requiredSkillIds : []).slice(0, 6).map((s: any) => sanitizeShortText(s, 80)),
        prerequisites: (Array.isArray(n.prerequisites) ? n.prerequisites : []).slice(0, 6).map((p: any) => sanitizeShortText(p, 120)),
        canDevelopSimultaneouslyWith: (Array.isArray(n.canDevelopSimultaneouslyWith) ? n.canDevelopSimultaneouslyWith : []).slice(0, 4).map((s: any) => sanitizeShortText(s, 100)),
        recommendedOrder: Number.isFinite(n.recommendedOrder) ? Math.max(1, Math.min(20, Math.round(n.recommendedOrder))) : idx + 1,
        accessibilityNote: sanitizeShortText(n.accessibilityNote, 260) || undefined,
      }));

      const sanitizedRavana = RAVANA_HEADS_BRIEF.map((head) => {
        const match = (Array.isArray(parsed.ravanaMapping) ? parsed.ravanaMapping : []).find((m: any) => m.headId === head.id);
        return {
          headId: head.id,
          relevance: match && ['primary', 'supporting', 'deferred'].includes(match.relevance) ? match.relevance : 'deferred',
          rationale: sanitizeShortText(match?.rationale, 400) || `Not prioritized in this immediate cycle; remains available as interests evolve.`,
          linkedNeedTitles: Array.isArray(match?.linkedNeedTitles) ? match.linkedNeedTitles.slice(0, 5).map((t: any) => sanitizeShortText(t, 120)) : [],
        };
      });

      const sanitizedSkills = (Array.isArray(parsed.skillAssessments) ? parsed.skillAssessments : []).slice(0, 12).map((s: any) => ({
        categoryId: VALID_CAT_IDS.has(s.categoryId) ? s.categoryId : TWENTY_SKILL_CATEGORIES[0].id,
        skillId: sanitizeShortText(s.skillId, 80) || `sk_custom_${Math.random().toString(36).slice(2, 7)}`,
        skillName: sanitizeShortText(s.skillName, 140),
        needGroup: ['A', 'B', 'C', 'D', 'E'].includes(s.needGroup) ? s.needGroup : 'A',
        ravanaHeads: (Array.isArray(s.ravanaHeads) ? s.ravanaHeads : []).filter((h: string) => VALID_HEAD_IDS.has(h)),
        currentLevel: VALID_LEVELS.has(s.currentLevel) ? s.currentLevel : 'L1',
        targetLevel: VALID_LEVELS.has(s.targetLevel) ? s.targetLevel : 'L3',
        evidenceStatus: ['self_reported', 'assessed', 'unverified', 'demonstrated'].includes(s.evidenceStatus) ? s.evidenceStatus : 'unverified',
        evidenceSummary: sanitizeShortText(s.evidenceSummary, 400),
        prerequisites: Array.isArray(s.prerequisites) ? s.prerequisites.slice(0, 6).map((p: any) => sanitizeShortText(p, 120)) : [],
        practicalApplication: sanitizeShortText(s.practicalApplication, 350),
        assessmentRequirement: sanitizeShortText(s.assessmentRequirement, 350),
        uncertaintyNote: sanitizeShortText(s.uncertaintyNote, 260) || undefined,
      }));

      return res.json({
        success: true,
        analysis: {
          summary: sanitizeShortText(parsed.summary, 1000),
          knownFacts: Array.isArray(parsed.knownFacts) ? parsed.knownFacts.slice(0, 12).map((x: any) => sanitizeShortText(x, 260)) : [],
          alreadyStrongAreas: Array.isArray(parsed.alreadyStrongAreas) ? parsed.alreadyStrongAreas.slice(0, 10).map((x: any) => sanitizeShortText(x, 240)) : [],
          missingEssentialSkills: Array.isArray(parsed.missingEssentialSkills) ? parsed.missingEssentialSkills.slice(0, 10).map((x: any) => sanitizeShortText(x, 240)) : [],
          interestOpportunities: Array.isArray(parsed.interestOpportunities) ? parsed.interestOpportunities.slice(0, 10).map((x: any) => sanitizeShortText(x, 240)) : [],
          priorityImprovements: Array.isArray(parsed.priorityImprovements) ? parsed.priorityImprovements.slice(0, 10).map((x: any) => sanitizeShortText(x, 240)) : [],
          assumptionsAndUncertainties: Array.isArray(parsed.assumptionsAndUncertainties) ? parsed.assumptionsAndUncertainties.slice(0, 10).map((x: any) => sanitizeShortText(x, 300)) : [],
          deferredTopicsNote: sanitizeShortText(parsed.deferredTopicsNote, 600),
          learningNeeds: sanitizedNeeds,
          ravanaMapping: sanitizedRavana,
          skillAssessments: sanitizedSkills,
          analyzedAt: new Date().toISOString(),
        },
      });
    } catch (err: any) {
      const mapped = mapGeminiError(err);
      return res.status(mapped.status).json({ success: false, error: mapped.message });
    }
  });

  // ------------------------------------------------------------------
  // 3. ADAPTIVE 5-STAGE PERSONALIZED ROADMAP GENERATOR
  // ------------------------------------------------------------------
  app.post('/api/discovery/generate-roadmap', requireAuthenticatedUser, async (req: AuthedRequest, res: Response) => {
    if (!ensureAiClient(aiClient, res)) return;

    const language = sanitizeShortText(req.body?.language, 16) || 'en';
    const dailyMinutes = Math.max(10, Math.min(360, Number(req.body?.dailyMinutes) || 30));
    const analysis = req.body?.analysis;

    if (!analysis || !Array.isArray(analysis.learningNeeds) || analysis.learningNeeds.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'A completed Learning Needs Analysis is required before generating a personalized roadmap.',
      });
    }

    const prompt = `Create an adaptive, individualized 5-stage learning roadmap based STRICTLY on this learner's analysis.
Target output language code: "${language}".
Daily available learning time: ${dailyMinutes} minutes/day.
Learning Needs Analysis: ${JSON.stringify(analysis)}
Canonical Taxonomy & Chapters: ${formatTaxonomyContext()}

Adaptive Stage Types (order them adaptively for THIS learner's readiness and goals; do not force a rigid order if another sequence fits better):
- essential_foundation (Essential Foundation)
- personal_development (Personal Development)
- goal_oriented (Goal-Oriented Development)
- advanced_intelligence (Advanced Intelligence Development)
- future_readiness (Future Readiness)

Requirements for EVERY stage:
- Provide objective, rationale (why here in sequence), expectedOutcome, prerequisites, alternativeApproach, ravanaHeads, skillCategoryIds, estimatedWeeks, and 3 concrete milestones.
- Across milestones in each stage, include varied types: "lesson", "exercise", "project", "knowledge_check", "reflection".
- Every milestone must include: cadence ("weekly" or "monthly"), weekNumber, skillCategoryId (exact ID), skillName, targetCompetency ("L1"-"L5"), prerequisites, masteryCriteria (EVIDENCE-based — never just reading a lesson!), whyRecommended, alternativePath, accessibilityNote (free/low-cost options), estimatedMinutes, and optional linkedChapterId ONLY if genuinely matching one of the provided chapters.
- Disclose any assumptions and include an independentChoicePrompt inviting the user to question or reshape the roadmap.
- Include a clear noGuaranteeNotice stating no guaranteed income, job, or life outcome is promised.`;

    try {
      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: DISCOVERY_SYSTEM_RULES,
        store: false,
        generation_config: { thinking_level: 'medium' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              summary: { type: 'string' },
              totalEstimatedWeeks: { type: 'integer' },
              prioritySubjects: { type: 'array', items: { type: 'string' } },
              assumptionsDisclosed: { type: 'array', items: { type: 'string' } },
              independentChoicePrompt: { type: 'string' },
              noGuaranteeNotice: { type: 'string' },
              stages: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    stageNumber: { type: 'integer' },
                    canonicalStageType: { type: 'string' },
                    title: { type: 'string' },
                    objective: { type: 'string' },
                    rationale: { type: 'string' },
                    expectedOutcome: { type: 'string' },
                    prerequisites: { type: 'array', items: { type: 'string' } },
                    alternativeApproach: { type: 'string' },
                    ravanaHeads: { type: 'array', items: { type: 'string' } },
                    skillCategoryIds: { type: 'array', items: { type: 'string' } },
                    estimatedWeeks: { type: 'integer' },
                    milestones: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          cadence: { type: 'string' },
                          weekNumber: { type: 'integer' },
                          title: { type: 'string' },
                          milestoneType: { type: 'string' },
                          description: { type: 'string' },
                          skillCategoryId: { type: 'string' },
                          skillName: { type: 'string' },
                          targetCompetency: { type: 'string' },
                          prerequisites: { type: 'array', items: { type: 'string' } },
                          masteryCriteria: { type: 'string' },
                          whyRecommended: { type: 'string' },
                          alternativePath: { type: 'string' },
                          linkedChapterId: { type: 'string' },
                          estimatedMinutes: { type: 'integer' },
                          accessibilityNote: { type: 'string' },
                        },
                        required: [
                          'cadence',
                          'weekNumber',
                          'title',
                          'milestoneType',
                          'description',
                          'skillCategoryId',
                          'skillName',
                          'targetCompetency',
                          'masteryCriteria',
                          'whyRecommended',
                          'alternativePath',
                          'estimatedMinutes',
                        ],
                      },
                    },
                  },
                  required: [
                    'stageNumber',
                    'canonicalStageType',
                    'title',
                    'objective',
                    'rationale',
                    'expectedOutcome',
                    'alternativeApproach',
                    'ravanaHeads',
                    'skillCategoryIds',
                    'estimatedWeeks',
                    'milestones',
                  ],
                },
              },
            },
            required: [
              'title',
              'summary',
              'totalEstimatedWeeks',
              'prioritySubjects',
              'assumptionsDisclosed',
              'independentChoicePrompt',
              'noGuaranteeNotice',
              'stages',
            ],
          },
        },
      });

      const parsed = parseJsonStrict<any>(interaction.output_text, 'generate-roadmap');
      const roadmapId = `rm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const validStageTypes = new Set([
        'essential_foundation',
        'personal_development',
        'goal_oriented',
        'advanced_intelligence',
        'future_readiness',
      ]);
      const validMilestoneTypes = new Set(['lesson', 'exercise', 'project', 'knowledge_check', 'reflection']);
      const validChapterIds = new Set(LINKABLE_CHAPTERS.map((c) => c.id));
      const nowIso = new Date().toISOString();

      const stages = (Array.isArray(parsed.stages) ? parsed.stages : []).slice(0, 5).map((st: any, sIdx: number) => {
        const stageId = `${roadmapId}_st_${sIdx + 1}`;
        const milestones = (Array.isArray(st.milestones) ? st.milestones : []).slice(0, 6).map((ms: any, mIdx: number) => ({
          id: `${stageId}_m_${mIdx + 1}`,
          roadmapId,
          stageId,
          userId: req.verifiedUserId!,
          orderIndex: mIdx,
          cadence: ms.cadence === 'monthly' ? 'monthly' : 'weekly',
          weekNumber: Math.max(1, Math.min(260, Math.round(Number(ms.weekNumber) || sIdx * 3 + mIdx + 1))),
          title: sanitizeShortText(ms.title, 180),
          milestoneType: validMilestoneTypes.has(ms.milestoneType) ? ms.milestoneType : 'lesson',
          description: sanitizeShortText(ms.description, 500),
          skillCategoryId: VALID_CAT_IDS.has(ms.skillCategoryId) ? ms.skillCategoryId : TWENTY_SKILL_CATEGORIES[0].id,
          skillName: sanitizeShortText(ms.skillName, 140),
          targetCompetency: VALID_LEVELS.has(ms.targetCompetency) ? ms.targetCompetency : 'L2',
          prerequisites: Array.isArray(ms.prerequisites) ? ms.prerequisites.slice(0, 5).map((p: any) => sanitizeShortText(p, 120)) : [],
          masteryCriteria: sanitizeShortText(ms.masteryCriteria, 400),
          whyRecommended: sanitizeShortText(ms.whyRecommended, 400),
          alternativePath: sanitizeShortText(ms.alternativePath, 350),
          linkedChapterId: validChapterIds.has(ms.linkedChapterId) ? ms.linkedChapterId : undefined,
          estimatedMinutes: Math.max(10, Math.min(240, Math.round(Number(ms.estimatedMinutes) || dailyMinutes))),
          accessibilityNote: sanitizeShortText(ms.accessibilityNote, 240) || undefined,
          status: 'not_started',
        }));

        return {
          id: stageId,
          roadmapId,
          userId: req.verifiedUserId!,
          stageNumber: sIdx + 1,
          canonicalStageType: validStageTypes.has(st.canonicalStageType) ? st.canonicalStageType : 'essential_foundation',
          title: sanitizeShortText(st.title, 160),
          objective: sanitizeShortText(st.objective, 400),
          rationale: sanitizeShortText(st.rationale, 450),
          expectedOutcome: sanitizeShortText(st.expectedOutcome, 350),
          prerequisites: Array.isArray(st.prerequisites) ? st.prerequisites.slice(0, 6).map((p: any) => sanitizeShortText(p, 120)) : [],
          alternativeApproach: sanitizeShortText(st.alternativeApproach, 350),
          ravanaHeads: (Array.isArray(st.ravanaHeads) ? st.ravanaHeads : []).filter((h: string) => VALID_HEAD_IDS.has(h)),
          skillCategoryIds: (Array.isArray(st.skillCategoryIds) ? st.skillCategoryIds : []).filter((c: string) => VALID_CAT_IDS.has(c)),
          estimatedWeeks: Math.max(1, Math.min(52, Math.round(Number(st.estimatedWeeks) || 3))),
          status: sIdx === 0 ? 'active' : 'locked',
          milestones,
        };
      });

      return res.json({
        success: true,
        roadmap: {
          id: roadmapId,
          userId: req.verifiedUserId!,
          version: 1,
          title: sanitizeShortText(parsed.title, 180),
          summary: sanitizeShortText(parsed.summary, 800),
          status: 'pending_approval',
          language,
          dailyMinutes,
          totalEstimatedWeeks: Math.max(1, Math.min(260, Math.round(Number(parsed.totalEstimatedWeeks) || stages.reduce((acc: number, s: any) => acc + s.estimatedWeeks, 0) || 12))),
          prioritySubjects: Array.isArray(parsed.prioritySubjects) ? parsed.prioritySubjects.slice(0, 10).map((x: any) => sanitizeShortText(x, 120)) : [],
          assumptionsDisclosed: Array.isArray(parsed.assumptionsDisclosed) ? parsed.assumptionsDisclosed.slice(0, 10).map((x: any) => sanitizeShortText(x, 300)) : [],
          independentChoicePrompt: sanitizeShortText(parsed.independentChoicePrompt, 450),
          noGuaranteeNotice: sanitizeShortText(parsed.noGuaranteeNotice, 350) || 'This roadmap supports structured skill development; it does not guarantee specific career, income, or life outcomes.',
          stages,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      });
    } catch (err: any) {
      const mapped = mapGeminiError(err);
      return res.status(mapped.status).json({ success: false, error: mapped.message });
    }
  });

  // ------------------------------------------------------------------
  // 4. ADAPTIVE ROADMAP UPDATE EVALUATOR (Evidence-Based Revisions)
  // ------------------------------------------------------------------
  app.post('/api/discovery/evaluate-update', requireAuthenticatedUser, async (req: AuthedRequest, res: Response) => {
    if (!ensureAiClient(aiClient, res)) return;

    const currentRoadmap = req.body?.currentRoadmap;
    const progressEvidence = req.body?.progressEvidence || {};
    const goalChangeNote = sanitizeShortText(req.body?.goalChangeNote, 1000);

    if (!currentRoadmap || !Array.isArray(currentRoadmap.stages)) {
      return res.status(400).json({
        success: false,
        error: 'An active personalized roadmap is required to evaluate updates.',
      });
    }

    const prompt = `Evaluate whether this learner's active roadmap should be revised based ONLY on concrete evidence.
Current Roadmap Summary: ${JSON.stringify({
  title: currentRoadmap.title,
  version: currentRoadmap.version,
  dailyMinutes: currentRoadmap.dailyMinutes,
  stages: currentRoadmap.stages.map((s: any) => ({
    stageNumber: s.stageNumber,
    title: s.title,
    status: s.status,
    completedMilestones: (s.milestones || []).filter((m: any) => m.status === 'completed').length,
    totalMilestones: (s.milestones || []).length,
    evidenceNotes: (s.milestones || []).filter((m: any) => m.evidenceNotes).map((m: any) => ({ title: m.title, note: m.evidenceNotes })).slice(0, 6),
  })),
})}
Observed Learning Progress Evidence: ${JSON.stringify(progressEvidence)}
New Goal / Interest Change Reported by User: "${goalChangeNote || 'None reported'}"

Strict Stability Rule:
- Do NOT propose unnecessary churn! Set sufficientEvidence: false and return an empty changes array if there is not enough evidence of progress shifts, difficulties, retention gaps, or changed goals.
- If sufficientEvidence IS true, explain the exact triggerReason, evidenceSummary, and specific changes (add, reorder, adjust_pace, promote_level, defer, update_goal) with before/after/reason/evidenceUsed so the human learner can review and decide.`;

    try {
      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: DISCOVERY_SYSTEM_RULES,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              sufficientEvidence: { type: 'boolean' },
              triggerReason: { type: 'string' },
              evidenceSummary: { type: 'string' },
              changes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    area: { type: 'string' },
                    changeType: { type: 'string' },
                    before: { type: 'string' },
                    after: { type: 'string' },
                    reason: { type: 'string' },
                    evidenceUsed: { type: 'string' },
                  },
                  required: ['area', 'changeType', 'before', 'after', 'reason', 'evidenceUsed'],
                },
              },
            },
            required: ['sufficientEvidence', 'triggerReason', 'evidenceSummary', 'changes'],
          },
        },
      });

      const parsed = parseJsonStrict<any>(interaction.output_text, 'evaluate-update');
      const allowedTypes = new Set(['add', 'reorder', 'adjust_pace', 'promote_level', 'defer', 'update_goal']);

      return res.json({
        success: true,
        evaluation: {
          sufficientEvidence: Boolean(parsed.sufficientEvidence),
          triggerReason: sanitizeShortText(parsed.triggerReason, 400),
          evidenceSummary: sanitizeShortText(parsed.evidenceSummary, 600),
          changes: (Array.isArray(parsed.changes) ? parsed.changes : []).slice(0, 8).map((c: any) => ({
            area: sanitizeShortText(c.area, 160),
            changeType: allowedTypes.has(c.changeType) ? c.changeType : 'adjust_pace',
            before: sanitizeShortText(c.before, 300),
            after: sanitizeShortText(c.after, 300),
            reason: sanitizeShortText(c.reason, 350),
            evidenceUsed: sanitizeShortText(c.evidenceUsed, 300),
          })),
        },
      });
    } catch (err: any) {
      const mapped = mapGeminiError(err);
      return res.status(mapped.status).json({ success: false, error: mapped.message });
    }
  });
}
