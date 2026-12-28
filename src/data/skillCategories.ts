import type { HeadId } from './curriculumBridge';
import type { CompetencyLevel, DiscoveryDimensionId, LearningNeedGroup } from '../types/discovery';

export interface SkillDefinition {
  id: string;
  name: string;
  description: string;
  prerequisites: string[];
  practicalApplication: string;
  assessmentMethod: string;
}

export interface SkillCategoryDefinition {
  id: string;
  number: number;
  name: string;
  description: string;
  ravanaHeads: HeadId[];
  defaultNeedGroup: LearningNeedGroup;
  coreSkills: SkillDefinition[];
  prerequisites: string[];
  assessmentRequirements: string;
}

export interface DiscoveryDimensionDefinition {
  id: DiscoveryDimensionId;
  order: number;
  label: string;
  description: string;
  optional: boolean;
}

export interface CompetencyLevelDefinition {
  level: CompetencyLevel;
  rank: number;
  label: string;
  shortLabel: string;
  description: string;
  evidenceRequired: string;
}

export interface LearningNeedGroupDefinition {
  id: LearningNeedGroup;
  label: string;
  description: string;
  accentColor: string;
}

export const COMPETENCY_LEVELS: CompetencyLevelDefinition[] = [
  {
    level: 'L1',
    rank: 1,
    label: 'L1 — Awareness',
    shortLabel: 'Awareness',
    description: 'Recognizes core terminology, purpose, and where this skill applies in everyday life.',
    evidenceRequired: 'Can identify the concept and explain why it matters in your own words.',
  },
  {
    level: 'L2',
    rank: 2,
    label: 'L2 — Basic Understanding',
    shortLabel: 'Understanding',
    description: 'Understands foundational rules, mechanisms, and common misconceptions.',
    evidenceRequired: 'Passes a foundational concept check or explains how key parts relate.',
  },
  {
    level: 'L3',
    rank: 3,
    label: 'L3 — Practical Competence',
    shortLabel: 'Competence',
    description: 'Applies the skill independently to routine, real-world tasks with acceptable quality.',
    evidenceRequired: 'Completed practical exercise or working artifact reviewed against criteria.',
  },
  {
    level: 'L4',
    rank: 4,
    label: 'L4 — Advanced Proficiency',
    shortLabel: 'Proficiency',
    description: 'Adapts methods across unfamiliar scenarios, evaluates trade-offs, and troubleshoots effectively.',
    evidenceRequired: 'Real-world project demonstrating trade-off analysis, iteration, and reliability.',
  },
  {
    level: 'L5',
    rank: 5,
    label: 'L5 — Mastery',
    shortLabel: 'Mastery',
    description: 'Synthesizes original approaches, handles edge cases calmly, and can teach or mentor others clearly.',
    evidenceRequired: 'Sustained real-world outcomes, reflective critique, and clear explanation/teaching artifact.',
  },
];

export const LEARNING_NEED_GROUPS: LearningNeedGroupDefinition[] = [
  {
    id: 'A',
    label: 'A. Essential Human Skills',
    description: 'Core reasoning, communication, health, and self-governance skills vital for independent living.',
    accentColor: '#38BDF8',
  },
  {
    id: 'B',
    label: 'B. Personal Interest Skills',
    description: 'Curiosity-driven domains that sustain motivation, creativity, and joy in learning.',
    accentColor: '#A855F7',
  },
  {
    id: 'C',
    label: 'C. Career & Professional Skills',
    description: 'Applied competencies that expand opportunity, execution quality, and livelihood options.',
    accentColor: '#F59E0B',
  },
  {
    id: 'D',
    label: 'D. Future-Ready Skills',
    description: 'AI literacy, automation fluency, digital verification, and adaptability for evolving environments.',
    accentColor: '#10B981',
  },
  {
    id: 'E',
    label: 'E. Advanced & Specialized Skills',
    description: 'Deep domain research, systems synthesis, and high-rigor mastery built on strong foundations.',
    accentColor: '#F43F5E',
  },
];

export const DISCOVERY_DIMENSIONS: DiscoveryDimensionDefinition[] = [
  { id: 'background_age', order: 1, label: 'Background & Age Group', description: 'Life stage and context so pacing and tone fit naturally.', optional: false },
  { id: 'education_knowledge', order: 2, label: 'Education & Current Knowledge', description: 'What you have already studied or learned informally.', optional: false },
  { id: 'existing_skills', order: 3, label: 'Existing Skills & Experience', description: 'Practical abilities you already use in daily life, study, or work.', optional: false },
  { id: 'interests_curiosity', order: 4, label: 'Interests & Curiosity', description: 'Topics, questions, or activities that genuinely hold your attention.', optional: false },
  { id: 'career_goals', order: 5, label: 'Career & Professional Goals', description: 'Roles, crafts, or directions you are exploring or working toward.', optional: true },
  { id: 'short_long_ambitions', order: 6, label: 'Short- & Long-Term Ambitions', description: 'What you want to achieve in the next 3 months and over 1–3 years.', optional: false },
  { id: 'challenges_weaknesses', order: 7, label: 'Current Challenges & Friction', description: 'Where you feel stuck, uncertain, or want to strengthen capability.', optional: true },
  { id: 'daily_time', order: 8, label: 'Daily Available Time', description: 'Realistic daily or weekly time you can sustain without burnout.', optional: false },
  { id: 'learning_methods', order: 9, label: 'Preferred Learning Methods', description: 'Reading, hands-on projects, dialogue, visual diagrams, or audio.', optional: true },
  { id: 'language_preferences', order: 10, label: 'Language Preferences', description: 'Languages you think, read, and learn most comfortably in.', optional: false },
  { id: 'tech_resources', order: 11, label: 'Technology & Resources', description: 'Device access, internet reliability, books, or tools available to you.', optional: true },
  { id: 'practical_constraints', order: 12, label: 'Financial & Practical Constraints', description: 'Cost boundaries or access limits so recommendations stay realistic.', optional: true },
  { id: 'personal_priorities', order: 13, label: 'Personal Development Priorities', description: 'What matters most right now: clarity, health, confidence, income, or craft.', optional: false },
  { id: 'responsibilities_lifestyle', order: 14, label: 'Responsibilities & Lifestyle', description: 'Work, family, study, or schedule rhythms affecting consistency.', optional: true },
  { id: 'desired_capabilities', order: 15, label: 'Desired Future Capabilities', description: 'Who you want to become capable of being and doing independently.', optional: false },
];

/**
 * Canonical 20 Skill Categories of DASASURYA.
 * Each category groups distinct individual skills and maps to one or more RAVANA-10 heads.
 */
export const TWENTY_SKILL_CATEGORIES: SkillCategoryDefinition[] = [
  {
    id: 'cat-01-critical-reasoning',
    number: 1,
    name: 'Critical Reasoning & Logic',
    description: 'Evaluating claims, separating facts from assumptions, and spotting reasoning errors.',
    ravanaHeads: ['head-01-knowledge', 'head-05-strategy'],
    defaultNeedGroup: 'A',
    prerequisites: [],
    assessmentRequirements: 'Argument deconstruction exercise distinguishing verified facts, assumptions, and unknowns.',
    coreSkills: [
      { id: 'sk-first-principles', name: 'First-Principles Decomposition', description: 'Breaking problems down to verifiable invariants.', prerequisites: [], practicalApplication: 'Audit a real decision or technical bottleneck.', assessmentMethod: 'Written deconstruction reviewed for hidden assumptions.' },
      { id: 'sk-bias-detection', name: 'Cognitive Bias & Fallacy Detection', description: 'Recognizing common reasoning traps in self and media.', prerequisites: [], practicalApplication: 'Evaluate two conflicting articles on one topic.', assessmentMethod: 'Identify logical gaps with supporting evidence.' },
    ],
  },
  {
    id: 'cat-02-quantitative-literacy',
    number: 2,
    name: 'Quantitative & Mathematical Literacy',
    description: 'Practical numeracy, proportions, probability, and quantitative estimation.',
    ravanaHeads: ['head-01-knowledge', 'head-05-strategy'],
    defaultNeedGroup: 'A',
    prerequisites: [],
    assessmentRequirements: 'Solve real-world estimation and probability problems with step-by-step reasoning.',
    coreSkills: [
      { id: 'sk-applied-numeracy', name: 'Applied Numeracy & Estimation', description: 'Mental math, ratios, compounding, and sanity checks.', prerequisites: [], practicalApplication: 'Compare personal budget or project time trade-offs.', assessmentMethod: 'Worked estimation check with error bounds.' },
      { id: 'sk-probabilistic-thinking', name: 'Probabilistic Thinking & Risk', description: 'Weighing uncertainty, base rates, and expected outcomes.', prerequisites: ['sk-applied-numeracy'], practicalApplication: 'Model risks for a major choice before committing.', assessmentMethod: 'Scenario matrix with explicit probability rationale.' },
    ],
  },
  {
    id: 'cat-03-scientific-inquiry',
    number: 3,
    name: 'Scientific Method & Inquiry',
    description: 'Forming testable hypotheses, interpreting evidence, and understanding natural mechanisms.',
    ravanaHeads: ['head-01-knowledge', 'head-08-astronomy'],
    defaultNeedGroup: 'A',
    prerequisites: ['cat-01-critical-reasoning'],
    assessmentRequirements: 'Design a simple falsifiable test and evaluate confounding variables.',
    coreSkills: [
      { id: 'sk-hypothesis-testing', name: 'Hypothesis Design & Falsification', description: 'Testing beliefs with small controlled experiments.', prerequisites: ['sk-first-principles'], practicalApplication: 'Run a 7-day learning or habit experiment.', assessmentMethod: 'Log hypothesis, measure, outcome, and revision.' },
      { id: 'sk-evidence-literacy', name: 'Research & Evidence Evaluation', description: 'Assessing source credibility, sample size, and causality.', prerequisites: ['sk-bias-detection'], practicalApplication: 'Verify a viral health or technology claim.', assessmentMethod: 'Citation quality check distinguishing correlation from cause.' },
    ],
  },
  {
    id: 'cat-04-reading-comprehension',
    number: 4,
    name: 'Deep Reading & Synthesis',
    description: 'Extracting structure, nuance, and transferable principles from dense texts.',
    ravanaHeads: ['head-02-language', 'head-01-knowledge'],
    defaultNeedGroup: 'A',
    prerequisites: [],
    assessmentRequirements: 'Summarize a chapter accurately in plain language without distorting the author’s claims.',
    coreSkills: [
      { id: 'sk-analytical-reading', name: 'Analytical Reading', description: 'Identifying thesis, definitions, evidence, and counterarguments.', prerequisites: [], practicalApplication: 'Create structured notes from a textbook chapter.', assessmentMethod: 'Teach-back summary with three open questions.' },
      { id: 'sk-cross-source-synthesis', name: 'Cross-Source Synthesis', description: 'Combining ideas from multiple perspectives into coherent understanding.', prerequisites: ['sk-analytical-reading'], practicalApplication: 'Compare two viewpoints into a brief synthesis note.', assessmentMethod: 'Structured memo resolving agreements and conflicts.' },
    ],
  },
  {
    id: 'cat-05-written-expression',
    number: 5,
    name: 'Writing & Structured Communication',
    description: 'Clear, accurate, audience-aware writing across notes, essays, and documentation.',
    ravanaHeads: ['head-02-language', 'head-07-voice'],
    defaultNeedGroup: 'A',
    prerequisites: [],
    assessmentRequirements: 'Produce a concise, structured written explanation tested for clarity and precision.',
    coreSkills: [
      { id: 'sk-clarity-writing', name: 'Clarity & Precision Writing', description: 'Communicating complex ideas simply and accurately.', prerequisites: [], practicalApplication: 'Write a 1-page explainer on a concept you are learning.', assessmentMethod: 'Rubric check on structure, accuracy, and conciseness.' },
      { id: 'sk-persuasive-documentation', name: 'Structured Documentation & Proposals', description: 'Writing actionable plans, briefs, and technical docs.', prerequisites: ['sk-clarity-writing'], practicalApplication: 'Draft a clear project plan or decision memo.', assessmentMethod: 'Peer/mentor clarity audit.' },
    ],
  },
  {
    id: 'cat-06-multilingual-fluency',
    number: 6,
    name: 'Multilingual & Intercultural Fluency',
    description: 'Vocabulary acquisition, grammar mechanics, translation, and cultural nuance.',
    ravanaHeads: ['head-02-language'],
    defaultNeedGroup: 'B',
    prerequisites: [],
    assessmentRequirements: 'Demonstrate accurate comprehension and faithful translation in practical dialogue.',
    coreSkills: [
      { id: 'sk-grammar-roots', name: 'Grammar Systems & Word Roots', description: 'Understanding structural patterns to accelerate language learning.', prerequisites: [], practicalApplication: 'Map 20 root families into practical sentences.', assessmentMethod: 'Context-based usage check.' },
      { id: 'sk-contextual-translation', name: 'Contextual Translation & Nuance', description: 'Preserving meaning and tone across languages.', prerequisites: ['sk-grammar-roots'], practicalApplication: 'Translate a short passage and explain cultural idioms.', assessmentMethod: 'Meaning-preservation critique.' },
    ],
  },
  {
    id: 'cat-07-public-speaking',
    number: 7,
    name: 'Speaking, Rhetoric & Presence',
    description: 'Articulate verbal expression, active listening, storytelling, and calm presentation.',
    ravanaHeads: ['head-07-voice'],
    defaultNeedGroup: 'A',
    prerequisites: [],
    assessmentRequirements: 'Deliver a 2–3 minute structured spoken explanation with clear pacing and takeaways.',
    coreSkills: [
      { id: 'sk-structured-speaking', name: 'Structured Verbal Explanation', description: 'Organizing spoken thoughts cleanly under time limits.', prerequisites: [], practicalApplication: 'Record a 2-minute summary of a lesson.', assessmentMethod: 'Self-review checklist on clarity, pace, and filler words.' },
      { id: 'sk-active-listening', name: 'Active Listening & Inquiry', description: 'Listening to understand accurately before responding.', prerequisites: [], practicalApplication: 'Paraphrase another person’s view accurately in conversation.', assessmentMethod: 'Reflection log on listening friction and questions asked.' },
    ],
  },
  {
    id: 'cat-08-learning-meta-skills',
    number: 8,
    name: 'Learning How to Learn',
    description: 'Spaced repetition, active recall, deliberate practice, and self-directed study planning.',
    ravanaHeads: ['head-01-knowledge', 'head-10-governance'],
    defaultNeedGroup: 'A',
    prerequisites: [],
    assessmentRequirements: 'Build and execute a 2-week recall and practice cycle with retention reflection.',
    coreSkills: [
      { id: 'sk-active-recall', name: 'Active Recall & Spaced Review', description: 'Testing memory instead of passively re-reading.', prerequisites: [], practicalApplication: 'Convert chapter notes into self-test prompts.', assessmentMethod: 'Delayed 7-day retention check.' },
      { id: 'sk-deliberate-practice', name: 'Deliberate Practice Design', description: 'Targeting specific bottlenecks with rapid feedback.', prerequisites: ['sk-active-recall'], practicalApplication: 'Break a hard skill into measurable sub-drills.', assessmentMethod: 'Practice log showing targeted iteration.' },
    ],
  },
  {
    id: 'cat-09-computing-digital',
    number: 9,
    name: 'Computing & Digital Foundations',
    description: 'Operating digital tools safely, understanding software basics, and organizing files/workflows.',
    ravanaHeads: ['head-01-knowledge'],
    defaultNeedGroup: 'D',
    prerequisites: [],
    assessmentRequirements: 'Complete a practical workflow task including safe backup, search, and privacy hygiene.',
    coreSkills: [
      { id: 'sk-digital-hygiene', name: 'Digital Security & Privacy Hygiene', description: 'Passwords, verification, phishing defense, and data backups.', prerequisites: [], practicalApplication: 'Audit personal account security and backup workflow.', assessmentMethod: 'Completed security hygiene checklist.' },
      { id: 'sk-computational-thinking', name: 'Computational Thinking & Scripting', description: 'Breaking tasks into algorithms, data flows, and reproducible steps.', prerequisites: ['sk-digital-hygiene'], practicalApplication: 'Automate or model a repetitive task step-by-step.', assessmentMethod: 'Working script, spreadsheet model, or flowchart.' },
    ],
  },
  {
    id: 'cat-10-ai-automation',
    number: 10,
    name: 'AI Literacy & Automation',
    description: 'Working responsibly with AI systems, verifying outputs, and designing human-in-the-loop workflows.',
    ravanaHeads: ['head-01-knowledge', 'head-06-vision', 'head-05-strategy'],
    defaultNeedGroup: 'D',
    prerequisites: ['cat-01-critical-reasoning', 'cat-09-computing-digital'],
    assessmentRequirements: 'Critically verify AI-generated outputs, identify errors, and document human oversight.',
    coreSkills: [
      { id: 'sk-ai-verification', name: 'AI Output Verification & Prompting', description: 'Directing AI clearly while fact-checking claims and spotting hallucinations.', prerequisites: ['sk-bias-detection'], practicalApplication: 'Cross-check an AI explanation against primary sources.', assessmentMethod: 'Error audit identifying assumptions and verified facts.' },
      { id: 'sk-workflow-automation', name: 'Human-in-the-Loop Automation', description: 'Combining tools safely while keeping judgment human-led.', prerequisites: ['sk-computational-thinking', 'sk-ai-verification'], practicalApplication: 'Design a simple repeatable research or study workflow.', assessmentMethod: 'Workflow diagram with failure modes and review gates.' },
    ],
  },
  {
    id: 'cat-11-data-analysis',
    number: 11,
    name: 'Data Literacy & Analysis',
    description: 'Collecting, cleaning, visualizing, and interpreting data honestly without misleading framing.',
    ravanaHeads: ['head-01-knowledge', 'head-05-strategy'],
    defaultNeedGroup: 'C',
    prerequisites: ['cat-02-quantitative-literacy'],
    assessmentRequirements: 'Interpret a real dataset, create a clear summary view, and list data limitations.',
    coreSkills: [
      { id: 'sk-spreadsheet-modeling', name: 'Structured Data & Spreadsheets', description: 'Organizing tables, formulas, and clean comparisons.', prerequisites: ['sk-applied-numeracy'], practicalApplication: 'Track personal learning or budget metrics cleanly.', assessmentMethod: 'Auditable spreadsheet with clear formulas and checks.' },
      { id: 'sk-data-interpretation', name: 'Visual & Statistical Interpretation', description: 'Reading charts critically and recognizing missing context.', prerequisites: ['sk-spreadsheet-modeling'], practicalApplication: 'Critique a public chart for misleading axes or sampling.', assessmentMethod: 'Written critique noting caveats and conclusions.' },
    ],
  },
  {
    id: 'cat-12-strategic-decision',
    number: 12,
    name: 'Strategy & Decision Architecture',
    description: 'Systems thinking, incentives, long-term planning, and reversible vs irreversible decisions.',
    ravanaHeads: ['head-05-strategy'],
    defaultNeedGroup: 'C',
    prerequisites: ['cat-01-critical-reasoning'],
    assessmentRequirements: 'Map options, second-order effects, risks, and decision criteria for a real dilemma.',
    coreSkills: [
      { id: 'sk-systems-thinking', name: 'Systems & Feedback-Loop Thinking', description: 'Seeing delays, bottlenecks, and unintended side effects.', prerequisites: ['sk-first-principles'], practicalApplication: 'Diagram a recurring personal or team bottleneck.', assessmentMethod: 'Causal loop map highlighting the rate-limiting step.' },
      { id: 'sk-decision-matrices', name: 'Trade-Off & Scenario Planning', description: 'Comparing alternatives objectively under uncertainty.', prerequisites: ['sk-systems-thinking'], practicalApplication: 'Run a structured decision review in RAVANA MIND.', assessmentMethod: 'Saved decision matrix with explicit criteria and review date.' },
    ],
  },
  {
    id: 'cat-13-engineering-craft',
    number: 13,
    name: 'Technical & Applied Craft',
    description: 'Hands-on building, debugging, engineering standards, and iterative prototyping.',
    ravanaHeads: ['head-01-knowledge', 'head-06-vision'],
    defaultNeedGroup: 'C',
    prerequisites: ['cat-09-computing-digital'],
    assessmentRequirements: 'Ship a small working artifact with clear testing and documented design trade-offs.',
    coreSkills: [
      { id: 'sk-iterative-prototyping', name: 'Iterative Prototyping & Testing', description: 'Building minimal testable versions before scaling.', prerequisites: [], practicalApplication: 'Create a focused prototype solving a real daily need.', assessmentMethod: 'Working demo plus lessons learned from testing.' },
      { id: 'sk-systematic-debugging', name: 'Systematic Debugging & Quality', description: 'Isolating root causes methodically instead of guessing.', prerequisites: ['sk-first-principles'], practicalApplication: 'Document root-cause fix for a real technical issue.', assessmentMethod: 'Reproducible bug note showing hypothesis and verification.' },
    ],
  },
  {
    id: 'cat-14-financial-stewardship',
    number: 14,
    name: 'Financial & Resource Stewardship',
    description: 'Budgeting, saving, risk awareness, avoiding predatory debt, and sustainable resource allocation.',
    ravanaHeads: ['head-05-strategy', 'head-10-governance'],
    defaultNeedGroup: 'A',
    prerequisites: ['cat-02-quantitative-literacy'],
    assessmentRequirements: 'Create a realistic, non-speculative budget and emergency buffer plan.',
    coreSkills: [
      { id: 'sk-budgeting-buffers', name: 'Budgeting & Cash-Flow Clarity', description: 'Tracking essentials, obligations, and realistic margins.', prerequisites: ['sk-applied-numeracy'], practicalApplication: 'Build a monthly cash-flow map using real constraints.', assessmentMethod: 'Clear allocation plan identifying fixed vs flexible costs.' },
      { id: 'sk-resource-ethics', name: 'Value Assessment & Risk Avoidance', description: 'Distinguishing durable value from hype or excessive leverage.', prerequisites: ['sk-budgeting-buffers'], practicalApplication: 'Evaluate a major purchase or course before spending.', assessmentMethod: 'Cost-benefit check comparing free/low-cost alternatives.' },
    ],
  },
  {
    id: 'cat-15-wellness-resilience',
    number: 15,
    name: 'Health, Energy & Resilience',
    description: 'Non-clinical wellbeing habits: sleep rhythm, movement, breath regulation, and burnout prevention.',
    ravanaHeads: ['head-04-wellness'],
    defaultNeedGroup: 'A',
    prerequisites: [],
    assessmentRequirements: 'Maintain and reflect on a sustainable energy/rest routine over two weeks.',
    coreSkills: [
      { id: 'sk-sleep-energy', name: 'Sleep & Energy Architecture', description: 'Protecting focus and recovery through circadian pacing.', prerequisites: [], practicalApplication: 'Track a consistent sleep-wake and daylight routine.', assessmentMethod: '14-day energy log with honest adjustments.' },
      { id: 'sk-stress-regulation', name: 'Mindful Regulation & Recovery', description: 'Grounding attention and resetting calmly under pressure.', prerequisites: [], practicalApplication: 'Complete guided breathwork/reflection sessions.', assessmentMethod: 'Reflection noting calm recovery triggers.' },
    ],
  },
  {
    id: 'cat-16-emotional-intelligence',
    number: 16,
    name: 'Emotional Intelligence & Collaboration',
    description: 'Self-awareness, empathy, boundary setting, conflict repair, and constructive teamwork.',
    ravanaHeads: ['head-04-wellness', 'head-07-voice', 'head-10-governance'],
    defaultNeedGroup: 'A',
    prerequisites: [],
    assessmentRequirements: 'Reflect constructively on a real interpersonal disagreement and propose fair resolution steps.',
    coreSkills: [
      { id: 'sk-self-awareness', name: 'Emotional Granularity & Regulation', description: 'Naming emotions accurately without impulsive reaction.', prerequisites: [], practicalApplication: 'Journal triggers and chosen responses after friction.', assessmentMethod: 'Reflection log showing pause-before-response practice.' },
      { id: 'sk-conflict-repair', name: 'Constructive Feedback & Collaboration', description: 'Giving honest, respectful feedback and resolving misunderstandings.', prerequisites: ['sk-active-listening', 'sk-self-awareness'], practicalApplication: 'Draft a calm, clear conversation script for a real boundary.', assessmentMethod: 'Checklist verifying clarity, respect, and shared goals.' },
    ],
  },
  {
    id: 'cat-17-creativity-design',
    number: 17,
    name: 'Creativity, Vision & Design',
    description: 'Divergent exploration, visual/conceptual synthesis, and turning imagination into concrete prototypes.',
    ravanaHeads: ['head-06-vision'],
    defaultNeedGroup: 'B',
    prerequisites: [],
    assessmentRequirements: 'Generate multiple genuinely distinct concepts and iterate based on real feedback.',
    coreSkills: [
      { id: 'sk-divergent-ideation', name: 'Divergent Ideation & Framing', description: 'Reframing open-ended challenges to discover original angles.', prerequisites: [], practicalApplication: 'Sketch 5 different approaches to one everyday problem.', assessmentMethod: 'Concept comparison weighing feasibility and novelty.' },
      { id: 'sk-human-centered-design', name: 'Practical Design & Iteration', description: 'Shaping useful solutions around real human constraints.', prerequisites: ['sk-divergent-ideation'], practicalApplication: 'Test a rough design with a real user and refine it.', assessmentMethod: 'Before/after iteration notes tied to feedback.' },
    ],
  },
  {
    id: 'cat-18-music-acoustics',
    number: 18,
    name: 'Music, Rhythm & Sound',
    description: 'Active listening, rhythmic timing, harmonic intuition, and creative sound exploration.',
    ravanaHeads: ['head-03-music'],
    defaultNeedGroup: 'B',
    prerequisites: [],
    assessmentRequirements: 'Demonstrate rhythmic/interval recognition or produce a brief original sound study.',
    coreSkills: [
      { id: 'sk-rhythm-ear', name: 'Rhythm & Active Ear Training', description: 'Perceiving pulse, meter, pitch intervals, and dynamic contrast.', prerequisites: [], practicalApplication: 'Analyze meter and mood shifts in a chosen piece.', assessmentMethod: 'Structured listening journal entry.' },
      { id: 'sk-sonic-composition', name: 'Harmonic Theory & Micro-Composition', description: 'Expressing ideas through pattern, silence, and acoustic balance.', prerequisites: ['sk-rhythm-ear'], practicalApplication: 'Compose a simple 8-bar motif or sound sketch.', assessmentMethod: 'Self-critique explaining structural choices.' },
    ],
  },
  {
    id: 'cat-19-astronomy-cosmos',
    number: 19,
    name: 'Astronomy, Earth & Cosmos',
    description: 'Scale thinking, orbital mechanics intuition, climate/earth systems, and scientific wonder.',
    ravanaHeads: ['head-08-astronomy'],
    defaultNeedGroup: 'B',
    prerequisites: [],
    assessmentRequirements: 'Explain a natural or astronomical cycle clearly using accurate physical scale and evidence.',
    coreSkills: [
      { id: 'sk-cosmic-scale', name: 'Cosmic Scale & Celestial Cycles', description: 'Understanding seasons, phases, orbits, and orders of magnitude.', prerequisites: [], practicalApplication: 'Track a lunar/solar cycle observation log for 2 weeks.', assessmentMethod: 'Visual/written explanation of observed cycle mechanics.' },
      { id: 'sk-earth-systems', name: 'Earth & Planetary Systems Literacy', description: 'Connecting energy balance, ecosystems, and long-term sustainability.', prerequisites: ['sk-cosmic-scale'], practicalApplication: 'Map a local environmental system and its dependencies.', assessmentMethod: 'System sketch distinguishing inputs, buffers, and limits.' },
    ],
  },
  {
    id: 'cat-20-ethics-tradition-governance',
    number: 20,
    name: 'Ethics, Heritage & Self-Governance',
    description: 'Civic responsibility, critical appreciation of traditional wisdom, personal discipline, and ethical leadership.',
    ravanaHeads: ['head-09-traditional-knowledge', 'head-10-governance'],
    defaultNeedGroup: 'E',
    prerequisites: ['cat-01-critical-reasoning'],
    assessmentRequirements: 'Evaluate an ethical dilemma or traditional practice distinguishing evidence, context, and values.',
    coreSkills: [
      { id: 'sk-heritage-discernment', name: 'Contextual Traditional Knowledge', description: 'Appreciating cultural/historical wisdom while applying empirical discernment.', prerequisites: ['sk-evidence-literacy'], practicalApplication: 'Examine one traditional practice for its cultural context and tested value.', assessmentMethod: 'Balanced analysis separating symbolism from empirical claims.' },
      { id: 'sk-self-governance', name: 'Personal Ethics & Governance', description: 'Aligning daily commitments, accountability, and civic responsibility.', prerequisites: ['sk-self-awareness'], practicalApplication: 'Write a personal learning charter with honest review rules.', assessmentMethod: 'Quarterly self-audit against stated commitments.' },
    ],
  },
];

export function getSkillCategoryById(id: string): SkillCategoryDefinition | undefined {
  return TWENTY_SKILL_CATEGORIES.find(c => c.id === id);
}

export function getCompetencyMeta(level: CompetencyLevel): CompetencyLevelDefinition {
  return COMPETENCY_LEVELS.find(c => c.level === level) || COMPETENCY_LEVELS[0];
}

export function getNeedGroupMeta(group: LearningNeedGroup): LearningNeedGroupDefinition {
  return LEARNING_NEED_GROUPS.find(g => g.id === group) || LEARNING_NEED_GROUPS[0];
}
