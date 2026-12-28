import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Edit3,
  HelpCircle,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Target,
} from 'lucide-react';
import { HEAD_PILLARS } from '../../data/curriculum';
import {
  COMPETENCY_LEVELS,
  DISCOVERY_DIMENSIONS,
  LEARNING_NEED_GROUPS,
  getNeedGroupMeta,
  getSkillCategoryById,
} from '../../data/skillCategories';
import { discoveryService } from '../../services/discoveryService';
import { supabaseDiscoveryDbService } from '../../services/supabaseDiscoveryDbService';
import type { LanguageCode, UserAccount, UserProfile } from '../../types';
import type {
  DiscoveryAnswer,
  DiscoveryQuestion,
  DiscoverySession,
  LearningNeedsAnalysis,
  LearningProfileRecord,
  PersonalizedRoadmap,
  SkillAssessment,
} from '../../types/discovery';

interface LearningDiscoveryViewProps {
  user: UserAccount;
  profile: UserProfile | null;
  onRoadmapApproved: (roadmap: PersonalizedRoadmap) => void;
  onBackToDashboard: () => void;
}

type DiscoveryStep = 'welcome' | 'interview' | 'analysis' | 'roadmap_preview';

function parseScheduleMinutes(schedule?: string): number {
  if (!schedule) return 30;
  if (schedule.includes('15')) return 15;
  if (schedule.includes('1 hour')) return 60;
  if (schedule.toLowerCase().includes('weekend')) return 45;
  return 30;
}

export const LearningDiscoveryView: React.FC<LearningDiscoveryViewProps> = ({
  user,
  profile,
  onRoadmapApproved,
  onBackToDashboard,
}) => {
  const language: LanguageCode =
    profile?.languagePreferences?.learningLanguage ||
    user.languagePreferences?.learningLanguage ||
    'en';

  const [step, setStep] = useState<DiscoveryStep>('welcome');
  const [initializing, setInitializing] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const [session, setSession] = useState<DiscoverySession | null>(null);
  const [answers, setAnswers] = useState<DiscoveryAnswer[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState<DiscoveryQuestion | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [selectedChoices, setSelectedChoices] = useState<string[]>([]);

  const [editingAnswerId, setEditingAnswerId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const [analysis, setAnalysis] = useState<LearningNeedsAnalysis | null>(null);
  const [generatedRoadmap, setGeneratedRoadmap] = useState<PersonalizedRoadmap | null>(null);
  const [dailyMinutes, setDailyMinutes] = useState<number>(parseScheduleMinutes(profile?.preferredSchedule));
  const [approvalNotes, setApprovalNotes] = useState('');

  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadExisting() {
      setInitializing(true);
      try {
        const [{ session: latestSession, schemaMissing: miss1 }, { profile: lp, schemaMissing: miss2 }] =
          await Promise.all([
            supabaseDiscoveryDbService.getLatestSession(user.id),
            supabaseDiscoveryDbService.getLearningProfile(user.id),
          ]);
        if (!active) return;
        setSchemaMissing(miss1 || miss2);
        if (latestSession) {
          setSession(latestSession);
          const ans = await supabaseDiscoveryDbService.getAnswers(user.id, latestSession.id);
          if (!active) return;
          setAnswers(ans);
          if (latestSession.currentQuestion) {
            setCurrentQuestion(latestSession.currentQuestion);
          }
          if (lp?.needsAnalysis) {
            setAnalysis(lp.needsAnalysis);
            setDailyMinutes(lp.dailyAvailableMinutes || parseScheduleMinutes(profile?.preferredSchedule));
          }
        } else if (lp?.needsAnalysis) {
          setAnalysis(lp.needsAnalysis);
        }
      } finally {
        if (active) setInitializing(false);
      }
    }
    loadExisting();
    return () => {
      active = false;
    };
  }, [user.id, profile?.preferredSchedule]);

  const buildProfileHints = () => ({
    age: user.age,
    occupation: profile?.occupation,
    preferredSchedule: profile?.preferredSchedule,
    existingGoals: profile?.learningGoals,
    preferredLanguage: language,
  });

  const startNewSession = async () => {
    setError(null);
    setNotice(null);
    setLoadingAction('Starting adaptive interview...');
    const now = new Date().toISOString();
    const newSession: DiscoverySession = {
      id: `ds_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: user.id,
      status: 'in_progress',
      language,
      coveredDimensions: [],
      skippedDimensions: [],
      currentQuestion: null,
      questionCount: 0,
      maxQuestions: 15,
      createdAt: now,
      updatedAt: now,
    };

    try {
      const nextQ = await discoveryService.fetchNextQuestion({
        language,
        answers: [],
        profileHints: buildProfileHints(),
      });
      newSession.currentQuestion = nextQ;
      newSession.questionCount = 1;
      setSession(newSession);
      setAnswers([]);
      setCurrentQuestion(nextQ);
      setAnswerText('');
      setSelectedChoices([]);
      setAnalysis(null);
      setGeneratedRoadmap(null);

      const saveRes = await supabaseDiscoveryDbService.upsertSession(newSession);
      if (saveRes.schemaMissing) setSchemaMissing(true);
      setStep('interview');
    } catch (err: any) {
      setError(err?.message || 'Unable to start the discovery interview.');
    } finally {
      setLoadingAction(null);
    }
  };

  const resumeSession = async () => {
    if (!session) return startNewSession();
    setError(null);
    setNotice(null);
    if (session.currentQuestion) {
      setCurrentQuestion(session.currentQuestion);
      setStep('interview');
      return;
    }
    setLoadingAction('Loading your next adaptive question...');
    try {
      const nextQ = await discoveryService.fetchNextQuestion({
        language,
        answers,
        profileHints: buildProfileHints(),
      });
      const updated: DiscoverySession = {
        ...session,
        currentQuestion: nextQ,
        questionCount: session.questionCount + 1,
        updatedAt: new Date().toISOString(),
      };
      setSession(updated);
      setCurrentQuestion(nextQ);
      await supabaseDiscoveryDbService.upsertSession(updated);
      setStep('interview');
    } catch (err: any) {
      setError(err?.message || 'Could not load the next question.');
    } finally {
      setLoadingAction(null);
    }
  };

  const toggleChoice = (choice: string) => {
    if (!currentQuestion) return;
    if (currentQuestion.allowMultipleChoices) {
      setSelectedChoices((prev) =>
        prev.includes(choice) ? prev.filter((c) => c !== choice) : [...prev, choice]
      );
    } else {
      setSelectedChoices((prev) => (prev[0] === choice ? [] : [choice]));
    }
  };

  const submitAnswer = async (skip: boolean) => {
    if (!session || !currentQuestion) return;
    if (!skip && !answerText.trim() && selectedChoices.length === 0) {
      setError('Please enter a short answer, select an option, or click Skip if you prefer to move on.');
      return;
    }

    setError(null);
    setNotice(null);
    setLoadingAction(skip ? 'Skipping and adapting next question...' : 'Analyzing answer and adapting next question...');

    const now = new Date().toISOString();
    const newAnswer: DiscoveryAnswer = {
      id: `da_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sessionId: session.id,
      userId: user.id,
      dimensionId: currentQuestion.dimensionId,
      questionPrompt: currentQuestion.prompt,
      answerText: skip ? '' : answerText.trim(),
      selectedChoices: skip ? [] : selectedChoices,
      isSkipped: skip,
      sequenceOrder: answers.length,
      createdAt: now,
      updatedAt: now,
    };

    const updatedAnswers = [...answers, newAnswer];
    const coveredSet = new Set(session.coveredDimensions);
    const skippedSet = new Set(session.skippedDimensions);
    if (skip) {
      skippedSet.add(currentQuestion.dimensionId);
    } else {
      coveredSet.add(currentQuestion.dimensionId);
    }

    await supabaseDiscoveryDbService.saveAnswer(newAnswer, updatedAnswers);
    setAnswers(updatedAnswers);
    setAnswerText('');
    setSelectedChoices([]);

    const baseUpdatedSession: DiscoverySession = {
      ...session,
      coveredDimensions: Array.from(coveredSet),
      skippedDimensions: Array.from(skippedSet),
      updatedAt: now,
    };

    try {
      const nextQ = await discoveryService.fetchNextQuestion({
        language,
        answers: updatedAnswers,
        profileHints: buildProfileHints(),
      });
      const updatedSession: DiscoverySession = {
        ...baseUpdatedSession,
        currentQuestion: nextQ,
        questionCount: baseUpdatedSession.questionCount + 1,
      };
      setSession(updatedSession);
      setCurrentQuestion(nextQ);
      const saveRes = await supabaseDiscoveryDbService.upsertSession(updatedSession);
      if (saveRes.schemaMissing) setSchemaMissing(true);

      if (nextQ.readyToAnalyze && nextQ.readinessSummary) {
        setNotice(`Ready to analyze: ${nextQ.readinessSummary}`);
      }
    } catch (err: any) {
      setSession(baseUpdatedSession);
      await supabaseDiscoveryDbService.upsertSession(baseUpdatedSession);
      setError(err?.message || 'Could not fetch the next adaptive question.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleSaveEditedAnswer = async (ans: DiscoveryAnswer) => {
    const updated: DiscoveryAnswer = {
      ...ans,
      answerText: editingText.trim(),
      isSkipped: editingText.trim().length === 0 && ans.selectedChoices.length === 0,
      updatedAt: new Date().toISOString(),
    };
    const nextList = answers.map((a) => (a.id === ans.id ? updated : a));
    setAnswers(nextList);
    setEditingAnswerId(null);
    const res = await supabaseDiscoveryDbService.saveAnswer(updated, nextList);
    if (res.schemaMissing) setSchemaMissing(true);
    setNotice('Answer updated. Re-run Learning Needs Analysis whenever you want to refresh your assessment.');
  };

  const runAnalysis = async () => {
    const substantiveCount = answers.filter(
      (a) => !a.isSkipped && (a.answerText.trim() || a.selectedChoices.length > 0)
    ).length;
    if (substantiveCount < 3) {
      setError('Please answer at least 3 questions so SAN R10 can base your analysis on real input.');
      return;
    }

    setError(null);
    setNotice(null);
    setLoadingAction('Generating your evidence-based Learning Needs Analysis...');

    try {
      const result = await discoveryService.runNeedsAnalysis({
        language,
        answers,
      });
      setAnalysis(result);

      const now = new Date().toISOString();
      const learningProfile: LearningProfileRecord = {
        id: `lp_${user.id}`,
        userId: user.id,
        sessionId: session?.id,
        language,
        dailyAvailableMinutes: dailyMinutes,
        preferredMethods: [],
        constraintsSummary: result.assumptionsAndUncertainties.join(' · ').slice(0, 400),
        knownFacts: result.knownFacts,
        strengths: result.alreadyStrongAreas,
        developmentOpportunities: result.priorityImprovements,
        assumptions: result.assumptionsAndUncertainties,
        uncertainties: result.assumptionsAndUncertainties,
        needsAnalysis: result,
        ravanaMapping: result.ravanaMapping,
        createdAt: now,
        updatedAt: now,
      };
      const lpRes = await supabaseDiscoveryDbService.saveLearningProfile(learningProfile);
      if (lpRes.schemaMissing) setSchemaMissing(true);

      const skillRecords: SkillAssessment[] = result.skillAssessments.map((s) => ({
        ...s,
        id: `sa_${user.id}_${s.skillId}`,
        userId: user.id,
        sessionId: session?.id,
        updatedAt: now,
      }));
      await supabaseDiscoveryDbService.saveSkillAssessments(user.id, skillRecords);

      if (session) {
        const doneSession: DiscoverySession = {
          ...session,
          status: 'completed',
          completedAt: now,
          updatedAt: now,
        };
        setSession(doneSession);
        await supabaseDiscoveryDbService.upsertSession(doneSession);
      }

      setStep('analysis');
    } catch (err: any) {
      setError(err?.message || 'Unable to generate Learning Needs Analysis.');
    } finally {
      setLoadingAction(null);
    }
  };

  const generateRoadmap = async () => {
    if (!analysis) return;
    setError(null);
    setNotice(null);
    setLoadingAction('Designing your adaptive 5-stage learning roadmap...');

    try {
      const rm = await discoveryService.generatePersonalizedRoadmap({
        language,
        dailyMinutes,
        analysis,
      });
      rm.sessionId = session?.id;
      rm.profileId = `lp_${user.id}`;
      setGeneratedRoadmap(rm);

      const saveRes = await supabaseDiscoveryDbService.saveFullRoadmap(rm);
      if (saveRes.schemaMissing) setSchemaMissing(true);
      setStep('roadmap_preview');
    } catch (err: any) {
      setError(err?.message || 'Unable to generate your personalized roadmap.');
    } finally {
      setLoadingAction(null);
    }
  };

  const approveRoadmap = async () => {
    if (!generatedRoadmap) return;
    setError(null);
    setLoadingAction('Saving your approved roadmap...');
    const now = new Date().toISOString();
    const approved: PersonalizedRoadmap = {
      ...generatedRoadmap,
      status: 'approved',
      approvedAt: now,
      userApprovalNotes: approvalNotes.trim() || undefined,
      updatedAt: now,
    };

    const res = await supabaseDiscoveryDbService.saveFullRoadmap(approved);
    setLoadingAction(null);
    if (res.schemaMissing) {
      setSchemaMissing(true);
      setNotice('Roadmap saved locally for this browser. Run supabase_discovery_migration.sql to sync across devices.');
    }
    onRoadmapApproved(approved);
  };

  const answeredCount = answers.filter(
    (a) => !a.isSkipped && (a.answerText.trim() || a.selectedChoices.length > 0)
  ).length;
  const totalCovered = new Set([
    ...answers.map((a) => a.dimensionId),
    ...(session?.coveredDimensions || []),
    ...(session?.skippedDimensions || []),
  ]).size;
  const progressPercent = Math.min(100, Math.round((totalCovered / DISCOVERY_DIMENSIONS.length) * 100));

  if (initializing) {
    return (
      <div className="min-h-[70vh] bg-[#07090E] text-slate-300 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
          <span>Loading your discovery profile...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-[#07090E] text-slate-200 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-cyan-400 uppercase tracking-wider">
              <Compass className="w-4 h-4" />
              <span>SAN R10 · Intelligent Learning Discovery</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Discover What You Truly Need to Learn
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">
              An adaptive, evidence-based interview mapped to RAVANA-10 and the 20 Skill Categories.
            </p>
          </div>
          <button
            onClick={onBackToDashboard}
            className="self-start sm:self-center px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 transition-colors flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Dashboard</span>
          </button>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {[
            { id: 'welcome', label: '1. Overview' },
            { id: 'interview', label: '2. Adaptive Interview' },
            { id: 'analysis', label: '3. Needs Analysis' },
            { id: 'roadmap_preview', label: '4. Review & Approve' },
          ].map((s) => {
            const active = step === s.id;
            return (
              <div
                key={s.id}
                className={`px-3 py-2 rounded-lg border text-center font-medium transition-colors ${
                  active
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                    : 'bg-white/[0.02] border-white/[0.07] text-slate-400'
                }`}
              >
                {s.label}
              </div>
            );
          })}
        </div>

        {schemaMissing && (
          <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <span>
              Cloud discovery tables are not yet installed in Supabase. Your progress is cached locally in this browser until you run{' '}
              <code className="font-mono text-amber-100">supabase_discovery_migration.sql</code> in the Supabase SQL Editor.
            </span>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span className="flex-1">{error}</span>
          </div>
        )}

        {notice && (
          <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
            <span className="flex-1">{notice}</span>
          </div>
        )}

        {/* STEP 1: WELCOME */}
        {step === 'welcome' && (
          <div className="p-6 sm:p-8 rounded-2xl bg-[#0C101A] border border-white/10 space-y-6">
            <div className="space-y-3">
              <h2 className="text-xl font-bold text-white">You don’t need to already know what to learn.</h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                SAN R10 will ask one focused question at a time across 15 life, knowledge, goal, and constraint dimensions—skipping what you have already shared and letting you pause or skip any question.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-black/30 border border-white/[0.06] space-y-1.5">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <h3 className="text-sm font-semibold text-white">No Stereotypes or Guessing</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Facts you share are separated from AI recommendations and assumptions. Nothing is invented.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-black/30 border border-white/[0.06] space-y-1.5">
                <Layers className="w-5 h-5 text-violet-400" />
                <h3 className="text-sm font-semibold text-white">RAVANA-10 & 20 Categories</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Prioritizes only high-value skills right now across L1–L5 evidence-based competency levels.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-black/30 border border-white/[0.06] space-y-1.5">
                <Target className="w-5 h-5 text-amber-400" />
                <h3 className="text-sm font-semibold text-white">Human Independence</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Every recommendation explains why it is suggested, its prerequisites, and alternative paths.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {session && session.status === 'in_progress' && (
                <button
                  onClick={resumeSession}
                  disabled={Boolean(loadingAction)}
                  className="px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-semibold text-sm flex items-center gap-2 transition-colors"
                >
                  {loadingAction ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                  <span>Resume Interview ({totalCovered}/15 dimensions)</span>
                </button>
              )}
              <button
                onClick={startNewSession}
                disabled={Boolean(loadingAction)}
                className={`px-5 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors disabled:opacity-60 ${
                  session && session.status === 'in_progress'
                    ? 'bg-white/10 hover:bg-white/15 text-white border border-white/10'
                    : 'bg-violet-600 hover:bg-violet-500 text-white'
                }`}
              >
                {loadingAction ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>{session ? 'Start Fresh Discovery' : 'Begin Personalized Questions'}</span>
              </button>
              {analysis && (
                <button
                  onClick={() => setStep('analysis')}
                  className="px-4 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-cyan-300 border border-cyan-500/20 transition-colors"
                >
                  View Previous Analysis
                </button>
              )}
            </div>
            {loadingAction && <p className="text-xs text-cyan-300 font-mono">{loadingAction}</p>}
          </div>
        )}

        {/* STEP 2: PROGRESSIVE ADAPTIVE INTERVIEW */}
        {step === 'interview' && (
          <div className="space-y-5">
            {/* Progress */}
            <div className="p-4 rounded-xl bg-[#0C101A] border border-white/10 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-cyan-400">
                  Assessment Progress · {totalCovered} of 15 Dimensions Covered ({answeredCount} answered)
                </span>
                <span className="text-slate-400 font-mono">{progressPercent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-black/50 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all duration-500"
                  style={{ width: `${Math.max(4, progressPercent)}%` }}
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DISCOVERY_DIMENSIONS.map((d) => {
                  const ans = answers.find((a) => a.dimensionId === d.id);
                  const isCurrent = currentQuestion?.dimensionId === d.id;
                  const stateCls = isCurrent
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                    : ans && !ans.isSkipped
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : ans?.isSkipped
                    ? 'bg-slate-800 border-slate-600 text-slate-400'
                    : 'bg-black/30 border-white/[0.06] text-slate-500';
                  return (
                    <span
                      key={d.id}
                      title={d.description}
                      className={`px-2 py-0.5 rounded border text-[10px] font-mono ${stateCls}`}
                    >
                      {d.order}. {d.label}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Question Card */}
            {currentQuestion && (
              <div className="p-6 sm:p-8 rounded-2xl bg-[#0C101A] border border-white/10 space-y-5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-violet-300 uppercase">
                      {currentQuestion.dimensionLabel}
                    </span>
                    <span className="text-slate-500 font-mono">Question #{answers.length + 1}</span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-semibold text-white leading-snug">
                    {currentQuestion.prompt}
                  </h2>
                  <p className="text-xs text-slate-400 flex items-start gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-cyan-400" />
                    <span>Why we ask: {currentQuestion.whyAsking}</span>
                  </p>
                </div>

                {currentQuestion.suggestedChoices.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-mono text-slate-400">
                      Optional starting points {currentQuestion.allowMultipleChoices ? '(pick any)' : '(pick one)'}:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {currentQuestion.suggestedChoices.map((choice) => {
                        const selected = selectedChoices.includes(choice);
                        return (
                          <button
                            key={choice}
                            type="button"
                            onClick={() => toggleChoice(choice)}
                            className={`px-3 py-1.5 rounded-lg text-xs border transition-colors text-left ${
                              selected
                                ? 'bg-violet-600/30 border-violet-400 text-white'
                                : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            {choice}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <textarea
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  rows={4}
                  placeholder={currentQuestion.inputHint}
                  className="w-full rounded-xl bg-black/50 border border-white/10 focus:border-cyan-500/60 focus:outline-none p-3.5 text-sm text-white placeholder:text-slate-500 resize-y"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => submitAnswer(false)}
                      disabled={Boolean(loadingAction)}
                      className="px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-semibold text-xs sm:text-sm flex items-center gap-2 transition-colors"
                    >
                      {loadingAction ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                      <span>Continue</span>
                    </button>
                    {currentQuestion.canSkip && (
                      <button
                        onClick={() => submitAnswer(true)}
                        disabled={Boolean(loadingAction)}
                        className="px-4 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-60 text-slate-300 text-xs flex items-center gap-1.5 border border-white/10 transition-colors"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                        <span>Skip Question</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setShowHistory((h) => !h)}
                      className="px-3 py-2 rounded-lg text-xs text-slate-300 hover:bg-white/5 border border-white/10 transition-colors"
                    >
                      {showHistory ? 'Hide' : 'Edit'} Answers ({answers.length})
                    </button>
                    {answeredCount >= 3 && (
                      <button
                        onClick={runAnalysis}
                        disabled={Boolean(loadingAction)}
                        className="px-4 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Analyze Learning Needs</span>
                      </button>
                    )}
                  </div>
                </div>
                {loadingAction && <p className="text-xs text-cyan-300 font-mono">{loadingAction}</p>}
              </div>
            )}

            {/* Answer History / Edit */}
            {showHistory && answers.length > 0 && (
              <div className="p-5 rounded-2xl bg-[#0C101A] border border-white/10 space-y-3">
                <h3 className="text-sm font-semibold text-white">Your Answers So Far</h3>
                <div className="space-y-3">
                  {answers.map((a) => (
                    <div key={a.id} className="p-3.5 rounded-xl bg-black/40 border border-white/[0.06] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono text-cyan-400">{a.dimensionId}</span>
                        {editingAnswerId !== a.id && (
                          <button
                            onClick={() => {
                              setEditingAnswerId(a.id);
                              setEditingText(a.answerText);
                            }}
                            className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1"
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-300 font-medium">{a.questionPrompt}</p>
                      {editingAnswerId === a.id ? (
                        <div className="space-y-2">
                          <textarea
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            rows={2}
                            className="w-full rounded-lg bg-slate-950 border border-white/15 p-2 text-xs text-white"
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleSaveEditedAnswer(a)}
                              className="px-3 py-1 rounded bg-cyan-500 text-slate-950 text-xs font-semibold"
                            >
                              Save
                            </button>
                            <button
                              onClick={() => setEditingAnswerId(null)}
                              className="px-3 py-1 rounded bg-white/10 text-slate-300 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">
                          {a.isSkipped
                            ? 'Skipped'
                            : [a.selectedChoices.join(', '), a.answerText].filter(Boolean).join(' — ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 3: LEARNING NEEDS ANALYSIS */}
        {step === 'analysis' && analysis && (
          <div className="space-y-6">
            <div className="p-6 rounded-2xl bg-[#0C101A] border border-white/10 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-mono text-emerald-400 uppercase">Step 3 · Evidence-Based Synthesis</span>
                  <h2 className="text-xl font-bold text-white mt-0.5">Your Learning Needs Analysis</h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setStep('interview')}
                    className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 border border-white/10"
                  >
                    Revisit Answers
                  </button>
                  <button
                    onClick={runAnalysis}
                    disabled={Boolean(loadingAction)}
                    className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-cyan-300 border border-cyan-500/20 flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" /> Refresh
                  </button>
                </div>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">{analysis.summary}</p>

              {/* Facts vs Assumptions Transparency */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-500/20 space-y-2">
                  <h3 className="text-xs font-mono uppercase text-emerald-300">Observed Facts (From Your Answers)</h3>
                  <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                    {analysis.knownFacts.map((f, i) => <li key={i}>{f}</li>)}
                  </ul>
                </div>
                <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/20 space-y-2">
                  <h3 className="text-xs font-mono uppercase text-amber-300">Assumptions & Uncertainties</h3>
                  <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                    {analysis.assumptionsAndUncertainties.length > 0
                      ? analysis.assumptionsAndUncertainties.map((u, i) => <li key={i}>{u}</li>)
                      : <li>No major missing context noted.</li>}
                  </ul>
                </div>
              </div>

              {analysis.deferredTopicsNote && (
                <div className="p-3.5 rounded-xl bg-black/40 border border-white/[0.06] text-xs text-slate-400">
                  <strong className="text-slate-200">Intentionally Deferred for Now:</strong> {analysis.deferredTopicsNote}
                </div>
              )}
            </div>

            {/* Prioritized Learning Needs A–E */}
            <div className="p-6 rounded-2xl bg-[#0C101A] border border-white/10 space-y-4">
              <h3 className="text-base font-bold text-white">Prioritized Learning Needs (Groups A–E)</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {analysis.learningNeeds.map((need) => {
                  const groupMeta = getNeedGroupMeta(need.group);
                  return (
                    <div key={need.id} className="p-4 rounded-xl bg-black/40 border border-white/[0.08] space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-mono uppercase" style={{ color: groupMeta.accentColor }}>
                            {groupMeta.label}
                          </span>
                          <h4 className="text-sm font-semibold text-white">{need.title}</h4>
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/10 text-slate-200 uppercase shrink-0">
                          {need.priority}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">{need.whyNeeded}</p>
                      <div className="text-[11px] text-slate-400 space-y-1 border-t border-white/5 pt-2">
                        <div><strong className="text-slate-300">Evidence:</strong> {need.evidenceFromAnswers}</div>
                        <div>
                          <strong className="text-slate-300">Basis:</strong>{' '}
                          {need.isFactVsRecommendation === 'observed_fact' ? 'Observed fact' : 'AI recommendation'} · Confidence: {need.confidence}
                        </div>
                        {need.prerequisites.length > 0 && (
                          <div><strong className="text-slate-300">Prerequisites:</strong> {need.prerequisites.join(', ')}</div>
                        )}
                        {need.accessibilityNote && (
                          <div><strong className="text-emerald-300">Accessible Path:</strong> {need.accessibilityNote}</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-slate-400">
                {LEARNING_NEED_GROUPS.map((g) => (
                  <span key={g.id} className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: g.accentColor }} />
                    {g.id}: {g.label.slice(3)}
                  </span>
                ))}
              </div>
            </div>

            {/* RAVANA-10 Mapping */}
            <div className="p-6 rounded-2xl bg-[#0C101A] border border-white/10 space-y-4">
              <h3 className="text-base font-bold text-white">RAVANA-10 Dimension Mapping</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {analysis.ravanaMapping.map((m) => {
                  const head = HEAD_PILLARS.find((h) => h.id === m.headId);
                  return (
                    <div
                      key={m.headId}
                      className={`p-3 rounded-xl border space-y-1.5 ${
                        m.relevance === 'primary'
                          ? 'bg-cyan-950/25 border-cyan-500/35'
                          : m.relevance === 'supporting'
                          ? 'bg-violet-950/20 border-violet-500/25'
                          : 'bg-black/30 border-white/[0.06] opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold text-white">{head?.name || m.headId}</span>
                        <span className="text-[9px] font-mono uppercase text-slate-300">{m.relevance}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">{m.rationale}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Skill Assessments L1–L5 */}
            <div className="p-6 rounded-2xl bg-[#0C101A] border border-white/10 space-y-4">
              <h3 className="text-base font-bold text-white">Mapped Skills & Competency Levels (L1–L5)</h3>
              <div className="space-y-3">
                {analysis.skillAssessments.map((s) => {
                  const cat = getSkillCategoryById(s.categoryId);
                  return (
                    <div key={s.skillId} className="p-4 rounded-xl bg-black/40 border border-white/[0.06] space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-mono text-violet-300">{cat?.name || s.categoryId}</span>
                          <h4 className="text-sm font-semibold text-white">{s.skillName}</h4>
                        </div>
                        <div className="flex items-center gap-2 text-xs font-mono">
                          <span className="px-2 py-0.5 rounded bg-white/10 text-slate-200">Now: {s.currentLevel}</span>
                          <span className="text-slate-500">→</span>
                          <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200">Target: {s.targetLevel}</span>
                          <span className="text-[10px] text-amber-300 uppercase">{s.evidenceStatus.replace('_', ' ')}</span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-400">{s.evidenceSummary}</p>
                      <div className="text-[11px] text-slate-400">
                        <strong className="text-slate-300">Assessment Evidence Needed:</strong> {s.assessmentRequirement}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-3 text-[10px] text-slate-400 pt-1">
                {COMPETENCY_LEVELS.map((l) => (
                  <span key={l.level}><strong className="text-slate-200">{l.level}:</strong> {l.shortLabel}</span>
                ))}
              </div>
            </div>

            {/* Generate Roadmap CTA */}
            <div className="p-6 rounded-2xl bg-gradient-to-r from-violet-950/50 to-cyan-950/40 border border-cyan-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">Ready to build your adaptive 5-stage roadmap?</h3>
                <p className="text-xs text-slate-300">
                  Daily study commitment used for pacing:
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {[15, 30, 45, 60, 90].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDailyMinutes(m)}
                      className={`px-2.5 py-1 rounded text-xs font-mono border ${
                        dailyMinutes === m
                          ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-semibold'
                          : 'bg-black/40 text-slate-300 border-white/10'
                      }`}
                    >
                      {m}m/day
                    </button>
                  ))}
                </div>
              </div>
              <button
                onClick={generateRoadmap}
                disabled={Boolean(loadingAction)}
                className="px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-semibold text-sm flex items-center gap-2 shrink-0 transition-colors"
              >
                {loadingAction ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                <span>Generate Personalized Roadmap</span>
              </button>
            </div>
            {loadingAction && <p className="text-xs text-cyan-300 font-mono">{loadingAction}</p>}
          </div>
        )}

        {/* STEP 4: ROADMAP PREVIEW & APPROVAL */}
        {step === 'roadmap_preview' && generatedRoadmap && (
          <div className="space-y-6">
            <div className="p-6 rounded-2xl bg-[#0C101A] border border-white/10 space-y-4">
              <div className="space-y-1">
                <span className="text-xs font-mono text-amber-400 uppercase">Step 4 · Review Before Approving</span>
                <h2 className="text-2xl font-bold text-white">{generatedRoadmap.title}</h2>
                <p className="text-sm text-slate-300 leading-relaxed">{generatedRoadmap.summary}</p>
              </div>
              <div className="flex flex-wrap gap-4 text-xs font-mono text-slate-400 pt-1">
                <span>Pace: <strong className="text-white">{generatedRoadmap.dailyMinutes} min/day</strong></span>
                <span>Estimated Span: <strong className="text-white">{generatedRoadmap.totalEstimatedWeeks} weeks</strong></span>
                <span>Stages: <strong className="text-white">{generatedRoadmap.stages.length}</strong></span>
              </div>
              <div className="p-4 rounded-xl bg-violet-950/25 border border-violet-500/25 space-y-1.5">
                <div className="text-xs font-semibold text-violet-200">Think Independently Before Approving</div>
                <p className="text-xs text-slate-300">{generatedRoadmap.independentChoicePrompt}</p>
              </div>
              <div className="text-[11px] text-slate-400 border-t border-white/5 pt-3 space-y-1">
                <p>{generatedRoadmap.noGuaranteeNotice}</p>
                {generatedRoadmap.assumptionsDisclosed.length > 0 && (
                  <p>
                    <strong className="text-slate-300">Assumptions disclosed:</strong>{' '}
                    {generatedRoadmap.assumptionsDisclosed.join(' · ')}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-4">
              {generatedRoadmap.stages.map((st) => (
                <div key={st.id} className="p-5 rounded-2xl bg-[#0C101A] border border-white/10 space-y-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-mono text-cyan-400 uppercase">
                        Stage {st.stageNumber} · {st.canonicalStageType.replace(/_/g, ' ')}
                      </span>
                      <span className="text-xs font-mono text-slate-400">~{st.estimatedWeeks} weeks</span>
                    </div>
                    <h3 className="text-lg font-bold text-white">{st.title}</h3>
                    <p className="text-xs text-slate-300">{st.objective}</p>
                    <p className="text-xs text-slate-400"><strong className="text-slate-300">Why this stage here:</strong> {st.rationale}</p>
                    <p className="text-xs text-slate-400"><strong className="text-slate-300">Alternative path:</strong> {st.alternativeApproach}</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {st.milestones.map((ms) => (
                      <div key={ms.id} className="p-3.5 rounded-xl bg-black/40 border border-white/[0.06] space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-mono">
                          <span className="text-violet-300 uppercase">{ms.milestoneType.replace('_', ' ')}</span>
                          <span className="text-cyan-300">Wk {ms.weekNumber} · {ms.targetCompetency}</span>
                        </div>
                        <h4 className="text-xs font-semibold text-white">{ms.title}</h4>
                        <p className="text-[11px] text-slate-400 leading-snug">{ms.description}</p>
                        <div className="text-[10px] text-slate-400 border-t border-white/5 pt-2 space-y-1">
                          <div><strong className="text-slate-300">Mastery Evidence:</strong> {ms.masteryCriteria}</div>
                          <div><strong className="text-slate-300">Alt:</strong> {ms.alternativePath}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-6 rounded-2xl bg-[#0C101A] border border-emerald-500/30 space-y-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">Approve & Start Your Personalized Journey</h3>
                <p className="text-xs text-slate-400">
                  Optionally record any adjustments, questions, or commitments before approving this version.
                </p>
              </div>
              <textarea
                value={approvalNotes}
                onChange={(e) => setApprovalNotes(e.target.value)}
                rows={2}
                placeholder="Optional note (e.g., 'I want to keep weekends lighter and focus on free reading first')."
                className="w-full rounded-xl bg-black/50 border border-white/10 p-3 text-xs text-white placeholder:text-slate-500"
              />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={approveRoadmap}
                  disabled={Boolean(loadingAction)}
                  className="px-6 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-semibold text-sm flex items-center gap-2 transition-colors"
                >
                  {loadingAction ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>Approve & Open My Roadmap</span>
                </button>
                <button
                  onClick={() => setStep('analysis')}
                  className="px-4 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 border border-white/10"
                >
                  Back to Needs Analysis
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
