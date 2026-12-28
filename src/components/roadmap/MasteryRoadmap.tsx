import React, { useEffect, useState } from 'react';
import { COURSES, HEAD_PILLARS } from '../../data/curriculum';
import {
  COMPETENCY_LEVELS,
  TWENTY_SKILL_CATEGORIES,
  getNeedGroupMeta,
} from '../../data/skillCategories';
import { discoveryService } from '../../services/discoveryService';
import { supabaseDiscoveryDbService } from '../../services/supabaseDiscoveryDbService';
import { UserAccount, UserProfile, UserProgress } from '../../types';
import type {
  LearningMilestone,
  PersonalizedRoadmap,
  RoadmapRevision,
  SkillAssessment,
} from '../../types/discovery';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  GitBranch,
  Layers,
  Loader2,
  Milestone,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

interface MasteryRoadmapProps {
  user: UserAccount;
  profile: UserProfile | null;
  progress: UserProgress;
  onSelectChapter: (chapterId: string) => void;
  onOpenDiscovery?: () => void;
  onBackToDashboard: () => void;
}

type RoadmapTab = 'personalized' | 'categories' | 'courses';

export const MasteryRoadmap: React.FC<MasteryRoadmapProps> = ({
  user,
  profile,
  progress,
  onSelectChapter,
  onOpenDiscovery,
  onBackToDashboard,
}) => {
  const [activeTab, setActiveTab] = useState<RoadmapTab>('personalized');
  const [loading, setLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const [roadmap, setRoadmap] = useState<PersonalizedRoadmap | null>(null);
  const [assessments, setAssessments] = useState<SkillAssessment[]>([]);
  const [revisions, setRevisions] = useState<RoadmapRevision[]>([]);
  const [expandedStageId, setExpandedStageId] = useState<string | null>(null);

  const [evidenceDrafts, setEvidenceDrafts] = useState<Record<string, string>>({});
  const [goalChangeNote, setGoalChangeNote] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [{ roadmap: rm, schemaMissing: miss }, skills] = await Promise.all([
          supabaseDiscoveryDbService.getActiveRoadmap(user.id),
          supabaseDiscoveryDbService.getSkillAssessments(user.id),
        ]);
        if (!active) return;
        setSchemaMissing(miss);
        setRoadmap(rm);
        setAssessments(skills);
        if (rm) {
          setExpandedStageId(rm.stages.find((s) => s.status === 'active')?.id || rm.stages[0]?.id || null);
          const revs = await supabaseDiscoveryDbService.getRevisions(user.id, rm.id);
          if (active) setRevisions(revs);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [user.id]);

  const completedChaptersCount = Object.values(progress.chapterProgress).filter((p) => p.isCompleted).length;
  let currentLevelTitle = 'Novice Synthesizer (Tier I)';
  let nextLevelThreshold = 3;
  if (completedChaptersCount >= 6) {
    currentLevelTitle = 'Master Architect (Tier III)';
    nextLevelThreshold = 10;
  } else if (completedChaptersCount >= 3) {
    currentLevelTitle = 'Disciplined Practitioner (Tier II)';
    nextLevelThreshold = 6;
  }

  const activeHeadId = progress.lastActiveHeadId || profile?.preferredHeads?.[0] || 'head-01-knowledge';
  const activeHead = HEAD_PILLARS.find((hp) => hp.id === activeHeadId) || HEAD_PILLARS[0];

  const handleUpdateMilestone = async (stageId: string, milestone: LearningMilestone, nextStatus: LearningMilestone['status']) => {
    if (!roadmap) return;
    const evidenceText = (evidenceDrafts[milestone.id] ?? milestone.evidenceNotes ?? '').trim();
    if (nextStatus === 'completed' && !evidenceText) {
      setFeedback({
        type: 'info',
        text: 'Before marking a milestone mastered, add a short note describing your evidence of understanding or practical application.',
      });
      return;
    }

    const updatedMilestone: LearningMilestone = {
      ...milestone,
      status: nextStatus,
      evidenceNotes: evidenceText || milestone.evidenceNotes,
      completedAt: nextStatus === 'completed' ? new Date().toISOString() : undefined,
    };

    const nextStages = roadmap.stages.map((st) => {
      if (st.id !== stageId) return st;
      const nextMilestones = st.milestones.map((m) => (m.id === milestone.id ? updatedMilestone : m));
      const allDone = nextMilestones.length > 0 && nextMilestones.every((m) => m.status === 'completed');
      return {
        ...st,
        milestones: nextMilestones,
        status: allDone ? ('completed' as const) : ('active' as const),
      };
    });

    // Unlock next stage when previous stage is completed
    const unlockedStages = nextStages.map((st, idx) => {
      if (idx > 0 && nextStages[idx - 1].status === 'completed' && st.status === 'locked') {
        return { ...st, status: 'active' as const };
      }
      return st;
    });

    const updatedRoadmap: PersonalizedRoadmap = {
      ...roadmap,
      stages: unlockedStages,
      updatedAt: new Date().toISOString(),
    };
    setRoadmap(updatedRoadmap);
    setFeedback(null);

    const res = await supabaseDiscoveryDbService.updateMilestoneProgress(user.id, updatedRoadmap, updatedMilestone);
    if (res.schemaMissing) setSchemaMissing(true);
    const prevStage = unlockedStages.find((s) => s.id === stageId);
    if (prevStage?.status === 'completed') {
      await supabaseDiscoveryDbService.updateStageStatus(user.id, prevStage.id, 'completed');
      const nextStage = unlockedStages.find((s) => s.stageNumber === prevStage.stageNumber + 1);
      if (nextStage && nextStage.status === 'active') {
        await supabaseDiscoveryDbService.updateStageStatus(user.id, nextStage.id, 'active');
      }
    }
    setFeedback({ type: 'success', text: `Updated "${milestone.title}" to ${nextStatus.replace('_', ' ')}.` });
  };

  const handleEvaluateUpdate = async () => {
    if (!roadmap) return;
    setEvaluating(true);
    setFeedback(null);
    try {
      const evalRes = await discoveryService.evaluateRoadmapUpdate({
        currentRoadmap: roadmap,
        progressEvidence: {
          completedChaptersCount,
          streakDays: progress.streakDays,
          totalReadingMinutes: progress.totalReadingMinutes,
          quizzesCompleted: Object.values(progress.chapterProgress).filter((c) => c.quizCompleted).length,
          practicesCompleted: Object.values(progress.chapterProgress).filter((c) => c.practiceCompleted).length,
        },
        goalChangeNote,
      });

      if (!evalRes.sufficientEvidence || evalRes.changes.length === 0) {
        setFeedback({
          type: 'info',
          text: `No revision recommended yet: ${evalRes.triggerReason || evalRes.evidenceSummary}`,
        });
        return;
      }

      const rev: RoadmapRevision = {
        id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        roadmapId: roadmap.id,
        userId: user.id,
        fromVersion: roadmap.version,
        proposedVersion: roadmap.version + 1,
        status: 'pending',
        triggerReason: evalRes.triggerReason,
        evidenceSummary: evalRes.evidenceSummary,
        sufficientEvidence: true,
        changes: evalRes.changes,
        createdAt: new Date().toISOString(),
      };
      const nextRevs = [rev, ...revisions];
      setRevisions(nextRevs);
      await supabaseDiscoveryDbService.saveRevision(rev, nextRevs);
      setGoalChangeNote('');
      setFeedback({ type: 'success', text: 'Proposed roadmap update saved for your review below.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to evaluate roadmap updates right now.' });
    } finally {
      setEvaluating(false);
    }
  };

  const handleDecideRevision = async (rev: RoadmapRevision, decision: 'approved' | 'declined') => {
    if (!roadmap) return;
    const now = new Date().toISOString();
    const updatedRev: RoadmapRevision = {
      ...rev,
      status: decision,
      decidedAt: now,
    };
    const nextRevs = revisions.map((r) => (r.id === rev.id ? updatedRev : r));
    setRevisions(nextRevs);
    await supabaseDiscoveryDbService.saveRevision(updatedRev, nextRevs);

    if (decision === 'approved') {
      const bumped: PersonalizedRoadmap = {
        ...roadmap,
        version: rev.proposedVersion,
        approvedAt: now,
        updatedAt: now,
      };
      setRoadmap(bumped);
      await supabaseDiscoveryDbService.saveFullRoadmap(bumped);
      setFeedback({ type: 'success', text: `Revision v${rev.proposedVersion} approved.` });
    } else {
      setFeedback({ type: 'info', text: 'Proposed update declined. Your current roadmap remains unchanged.' });
    }
  };

  const totalMilestones = roadmap ? roadmap.stages.reduce((s, st) => s + st.milestones.length, 0) : 0;
  const completedMilestones = roadmap
    ? roadmap.stages.reduce((s, st) => s + st.milestones.filter((m) => m.status === 'completed').length, 0)
    : 0;

  return (
    <div className="w-full min-h-screen bg-[#07090E] text-slate-200 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.06] pb-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-cyan-400 uppercase font-semibold">
              <Milestone className="w-4 h-4" />
              <span>Multi-Dimensional Life Roadmap</span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-white">My Mastery Roadmap</h1>
            <p className="text-xs sm:text-sm text-slate-400">
              Evidence-based progression across your adaptive roadmap, the 20 Skill Categories, and the 10 Heads.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenDiscovery && (
              <button
                onClick={onOpenDiscovery}
                className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs rounded-lg transition-colors flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{roadmap ? 'Revisit Discovery' : 'Discover My Path'}</span>
              </button>
            )}
            <button
              onClick={onBackToDashboard}
              className="px-4 py-2 bg-white/5 hover:bg-white/10 text-xs text-slate-300 rounded-lg transition-colors"
            >
              ← Return to Dashboard
            </button>
          </div>
        </div>

        {/* Overview KPI Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-6 rounded-2xl bg-[#0C101A] border border-white/10 space-y-2">
            <span className="text-[11px] font-mono text-slate-400 uppercase">Current Tier</span>
            <div className="text-lg font-bold text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-400" />
              <span>{currentLevelTitle}</span>
            </div>
            <p className="text-xs text-slate-400">
              {completedChaptersCount} of {nextLevelThreshold} chapters completed toward next elevation.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-[#0C101A] border border-white/10 space-y-2">
            <span className="text-[11px] font-mono text-slate-400 uppercase">Active Focus Pillar</span>
            <div className="text-lg font-bold text-cyan-300 flex items-center gap-2">
              <Compass className="w-5 h-5 text-cyan-400" />
              <span>{activeHead.name}</span>
            </div>
            <p className="text-xs text-slate-400">
              Head {activeHead.number.toString().padStart(2, '0')} · {activeHead.tagline}
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-[#0C101A] border border-white/10 space-y-2">
            <span className="text-[11px] font-mono text-slate-400 uppercase">Roadmap Progress</span>
            <div className="text-lg font-bold text-white">
              {roadmap ? `${completedMilestones} / ${totalMilestones} Milestones` : 'Not Yet Generated'}
            </div>
            <p className="text-xs text-slate-400">
              Schedule: <strong className="text-slate-200">{roadmap ? `${roadmap.dailyMinutes} mins/day` : profile?.preferredSchedule || '30 mins/day'}</strong>
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-white/[0.06] pb-3">
          {[
            { id: 'personalized', label: 'My Personalized Roadmap' },
            { id: 'categories', label: '20 Skill Categories' },
            { id: 'courses', label: '10 Heads Course Path' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as RoadmapTab)}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === tab.id
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                  : 'bg-white/[0.03] text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {schemaMissing && (
          <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <span>
              Run <code className="font-mono">supabase_discovery_migration.sql</code> in Supabase SQL Editor to enable cross-device sync for discovery roadmaps and revisions.
            </span>
          </div>
        )}

        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs ${
              feedback.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-200'
                : feedback.type === 'error'
                ? 'bg-rose-950/40 border-rose-500/30 text-rose-200'
                : 'bg-cyan-950/40 border-cyan-500/30 text-cyan-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* TAB 1: PERSONALIZED ROADMAP */}
        {activeTab === 'personalized' && (
          <>
            {loading ? (
              <div className="p-12 rounded-2xl bg-[#0C101A] border border-white/10 flex items-center justify-center gap-3 text-sm text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                <span>Loading your roadmap...</span>
              </div>
            ) : !roadmap ? (
              <div className="p-8 sm:p-10 rounded-2xl bg-[#0C101A] border border-white/10 text-center space-y-4">
                <Compass className="w-10 h-10 text-cyan-400 mx-auto" />
                <div className="space-y-2 max-w-xl mx-auto">
                  <h3 className="text-xl font-bold text-white">No Personalized Roadmap Yet</h3>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Instead of giving every learner the same generic course list, SAN R10 conducts a progressive interview to discover what you actually need, explains why, and builds your individualized 5-stage roadmap.
                  </p>
                </div>
                {onOpenDiscovery && (
                  <button
                    onClick={onOpenDiscovery}
                    className="px-6 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm inline-flex items-center gap-2 transition-colors"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Begin Learning Discovery</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {/* Active Roadmap Header */}
                <div className="p-6 rounded-2xl bg-[#0C101A] border border-white/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-mono text-emerald-400 uppercase">
                      Version {roadmap.version} · {roadmap.status.replace('_', ' ')}
                    </span>
                    <span className="text-xs font-mono text-slate-400">
                      ~{roadmap.totalEstimatedWeeks} weeks · {roadmap.dailyMinutes} min/day
                    </span>
                  </div>
                  <h2 className="text-xl font-bold text-white">{roadmap.title}</h2>
                  <p className="text-sm text-slate-300 leading-relaxed">{roadmap.summary}</p>
                  {roadmap.noGuaranteeNotice && (
                    <p className="text-[11px] text-slate-500 pt-1">{roadmap.noGuaranteeNotice}</p>
                  )}
                </div>

                {/* Stages */}
                <div className="space-y-4">
                  {roadmap.stages.map((st) => {
                    const isOpen = expandedStageId === st.id;
                    const done = st.milestones.filter((m) => m.status === 'completed').length;
                    return (
                      <div key={st.id} className="rounded-2xl bg-[#0C101A] border border-white/10 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setExpandedStageId(isOpen ? null : st.id)}
                          className="w-full p-5 flex items-center justify-between gap-4 text-left hover:bg-white/[0.02] transition-colors"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-[11px] font-mono">
                              <span className="text-cyan-400 uppercase">Stage {st.stageNumber}</span>
                              <span className="text-slate-600">·</span>
                              <span className="text-slate-400">{st.canonicalStageType.replace(/_/g, ' ')}</span>
                              <span className="text-slate-600">·</span>
                              <span className="text-emerald-400">{done}/{st.milestones.length} done</span>
                            </div>
                            <h3 className="text-base font-bold text-white">{st.title}</h3>
                          </div>
                          {isOpen ? <ChevronDown className="w-5 h-5 text-slate-400" /> : <ChevronRight className="w-5 h-5 text-slate-400" />}
                        </button>

                        {isOpen && (
                          <div className="px-5 pb-5 space-y-4 border-t border-white/[0.06] pt-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-400">
                              <div><strong className="text-slate-200">Objective:</strong> {st.objective}</div>
                              <div><strong className="text-slate-200">Why this stage here:</strong> {st.rationale}</div>
                              <div><strong className="text-slate-200">Expected outcome:</strong> {st.expectedOutcome}</div>
                              <div><strong className="text-slate-200">Alternative approach:</strong> {st.alternativeApproach}</div>
                            </div>

                            <div className="space-y-3">
                              {st.milestones.map((ms) => {
                                const draft = evidenceDrafts[ms.id] ?? ms.evidenceNotes ?? '';
                                return (
                                  <div
                                    key={ms.id}
                                    className={`p-4 rounded-xl border space-y-3 ${
                                      ms.status === 'completed'
                                        ? 'bg-emerald-950/15 border-emerald-500/30'
                                        : 'bg-black/40 border-white/[0.06]'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                      <div className="space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                                          <span className="text-violet-300 uppercase">{ms.milestoneType.replace('_', ' ')}</span>
                                          <span className="text-slate-600">·</span>
                                          <span className="text-cyan-300">Week {ms.weekNumber} ({ms.cadence})</span>
                                          <span className="text-slate-600">·</span>
                                          <span className="text-amber-300">Target {ms.targetCompetency}</span>
                                        </div>
                                        <h4 className="text-sm font-semibold text-white">{ms.title}</h4>
                                      </div>
                                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-white/10 text-slate-200">
                                        {ms.status.replace('_', ' ')}
                                      </span>
                                    </div>
                                    <p className="text-xs text-slate-300">{ms.description}</p>
                                    <div className="text-[11px] text-slate-400 space-y-1">
                                      <div><strong className="text-slate-300">Why recommended:</strong> {ms.whyRecommended}</div>
                                      <div><strong className="text-slate-300">Evidence for mastery:</strong> {ms.masteryCriteria}</div>
                                      <div><strong className="text-slate-300">Alternative path:</strong> {ms.alternativePath}</div>
                                      {ms.accessibilityNote && (
                                        <div><strong className="text-emerald-300">Accessible option:</strong> {ms.accessibilityNote}</div>
                                      )}
                                    </div>

                                    <div className="space-y-2 pt-2 border-t border-white/5">
                                      <input
                                        type="text"
                                        value={draft}
                                        onChange={(e) => setEvidenceDrafts((p) => ({ ...p, [ms.id]: e.target.value }))}
                                        placeholder="Record evidence of understanding/application before marking completed..."
                                        className="w-full rounded-lg bg-slate-950 border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500"
                                      />
                                      <div className="flex flex-wrap items-center gap-2">
                                        {ms.status !== 'completed' && (
                                          <button
                                            type="button"
                                            onClick={() => handleUpdateMilestone(st.id, ms, 'completed')}
                                            className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1"
                                          >
                                            <CheckCircle2 className="w-3.5 h-3.5" /> Complete with Evidence
                                          </button>
                                        )}
                                        {ms.status === 'not_started' && (
                                          <button
                                            type="button"
                                            onClick={() => handleUpdateMilestone(st.id, ms, 'in_progress')}
                                            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs"
                                          >
                                            Mark In Progress
                                          </button>
                                        )}
                                        {ms.linkedChapterId && (
                                          <button
                                            type="button"
                                            onClick={() => onSelectChapter(ms.linkedChapterId!)}
                                            className="px-3 py-1.5 rounded-lg bg-violet-600/20 hover:bg-violet-600/30 text-violet-200 border border-violet-500/30 text-xs"
                                          >
                                            Open Linked Chapter →
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Adaptive Revision Evaluator */}
                <div className="p-6 rounded-2xl bg-[#0C101A] border border-white/10 space-y-4">
                  <div className="flex items-center gap-2">
                    <GitBranch className="w-5 h-5 text-violet-400" />
                    <h3 className="text-base font-bold text-white">Adaptive Roadmap Updates</h3>
                  </div>
                  <p className="text-xs text-slate-400">
                    SAN R10 only proposes changes when there is genuine evidence of progress shifts, difficulties, or updated goals. You always review and approve major updates.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={goalChangeNote}
                      onChange={(e) => setGoalChangeNote(e.target.value)}
                      placeholder="Optional: describe a changed goal, interest, or recurring obstacle..."
                      className="flex-1 rounded-lg bg-black/50 border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500"
                    />
                    <button
                      onClick={handleEvaluateUpdate}
                      disabled={evaluating}
                      className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
                    >
                      {evaluating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>Check for Updates</span>
                    </button>
                  </div>

                  {revisions.length > 0 && (
                    <div className="space-y-3 pt-2">
                      {revisions.map((rev) => (
                        <div key={rev.id} className="p-4 rounded-xl bg-black/40 border border-white/[0.08] space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-mono text-cyan-300">
                              v{rev.fromVersion} → v{rev.proposedVersion}
                            </span>
                            <span className="font-mono uppercase text-[10px] px-2 py-0.5 rounded bg-white/10 text-slate-200">
                              {rev.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-200">{rev.triggerReason}</p>
                          <p className="text-[11px] text-slate-400">{rev.evidenceSummary}</p>
                          <div className="space-y-1.5">
                            {rev.changes.map((c, idx) => (
                              <div key={idx} className="text-[11px] text-slate-300 bg-white/[0.02] p-2 rounded border border-white/5">
                                <strong>{c.area} ({c.changeType}):</strong> {c.before} → {c.after} — <span className="text-slate-400">{c.reason}</span>
                              </div>
                            ))}
                          </div>
                          {rev.status === 'pending' && (
                            <div className="flex gap-2 pt-1">
                              <button
                                onClick={() => handleDecideRevision(rev, 'approved')}
                                className="px-3 py-1.5 rounded bg-emerald-500 text-slate-950 text-xs font-semibold"
                              >
                                Approve Revision
                              </button>
                              <button
                                onClick={() => handleDecideRevision(rev, 'declined')}
                                className="px-3 py-1.5 rounded bg-white/10 text-slate-300 text-xs"
                              >
                                Decline
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 2: 20 SKILL CATEGORIES */}
        {activeTab === 'categories' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#0C101A] border border-white/10 flex flex-wrap gap-4 text-[11px] text-slate-400">
              {COMPETENCY_LEVELS.map((l) => (
                <span key={l.level}>
                  <strong className="text-cyan-300">{l.level}</strong>: {l.shortLabel}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {TWENTY_SKILL_CATEGORIES.map((cat) => {
                const group = getNeedGroupMeta(cat.defaultNeedGroup);
                const linkedAssessments = assessments.filter((a) => a.categoryId === cat.id);
                return (
                  <div key={cat.id} className="p-5 rounded-2xl bg-[#0C101A] border border-white/10 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-mono uppercase" style={{ color: group.accentColor }}>
                          Category {cat.number.toString().padStart(2, '0')} · {group.id}
                        </span>
                        <h3 className="text-sm font-bold text-white">{cat.name}</h3>
                      </div>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {cat.coreSkills.length} core skills
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{cat.description}</p>
                    <div className="space-y-1.5 border-t border-white/5 pt-2">
                      {cat.coreSkills.map((sk) => {
                        const found = linkedAssessments.find((a) => a.skillId === sk.id);
                        return (
                          <div key={sk.id} className="flex items-center justify-between text-xs">
                            <span className="text-slate-300">{sk.name}</span>
                            {found ? (
                              <span className="font-mono text-[10px] text-cyan-300">
                                {found.currentLevel} → {found.targetLevel}
                              </span>
                            ) : (
                              <span className="font-mono text-[10px] text-slate-600">unassessed</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-[10px] text-slate-500">
                      Assessment: {cat.assessmentRequirements}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: EXISTING 10 HEADS COURSE PATH (PRESERVED) */}
        {activeTab === 'courses' && (
          <div className="p-6 sm:p-8 rounded-2xl bg-[#0C101A] border border-white/10 space-y-8">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-violet-400" />
                <h3 className="text-base font-bold text-white">Sequential Learning Path</h3>
              </div>
              <span className="text-xs font-mono text-slate-400">10 Heads Architecture</span>
            </div>

            <div className="space-y-6">
              {COURSES.map((course, cIdx) => (
                <div key={course.id} className="space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-full bg-violet-950 border border-violet-500/40 text-violet-300 flex items-center justify-center font-mono text-xs font-bold">
                      0{cIdx + 1}
                    </span>
                    <div>
                      <h4 className="text-sm font-semibold text-white">{course.title}</h4>
                      <span className="text-[11px] text-slate-400 font-mono">{course.level} Tier</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pl-9">
                    {course.modules.flatMap((m) => m.chapters).map((chap) => {
                      const chapProgress = progress.chapterProgress[chap.id];
                      const isCompleted = chapProgress?.isCompleted;
                      const readingPercent = chapProgress?.readingProgress || 0;

                      return (
                        <div
                          key={chap.id}
                          onClick={() => onSelectChapter(chap.id)}
                          className={`p-4 rounded-xl border cursor-pointer transition-all flex flex-col justify-between space-y-3 ${
                            isCompleted
                              ? 'bg-emerald-950/20 border-emerald-500/30 hover:border-emerald-400'
                              : readingPercent > 0
                              ? 'bg-violet-950/20 border-violet-500/40 hover:border-violet-400'
                              : 'bg-white/[0.02] border-white/[0.06] hover:border-white/15'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px] font-mono">
                              <span className="text-slate-400">{chap.estimatedMinutes}m read</span>
                              {isCompleted ? (
                                <span className="text-emerald-400 font-semibold flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" /> Mastered
                                </span>
                              ) : (
                                <span className="text-cyan-400">{readingPercent}% Read</span>
                              )}
                            </div>
                            <h5 className="text-xs font-bold text-white line-clamp-2">{chap.title}</h5>
                          </div>

                          <div className="pt-2 border-t border-white/5 flex items-center justify-between text-[11px] text-slate-400">
                            <span>{chap.sections.length} Sections</span>
                            <span className="text-violet-400 hover:underline flex items-center gap-0.5">
                              Open <ChevronRight className="w-3 h-3" />
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Spaced Revision Engine */}
        <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/[0.06] flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-mono text-amber-400">
              <RotateCcw className="w-3.5 h-3.5" />
              <span>SPACED REVISION ENGINE</span>
            </div>
            <h4 className="text-sm font-semibold text-white">Consolidate First Principles</h4>
            <p className="text-xs text-slate-400">
              Revisiting your core deconstruction exercises after a week strengthens durable retention and independent judgment.
            </p>
          </div>

          <button
            onClick={() => onSelectChapter('chap-01-first-principles')}
            className="px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-medium transition-colors shrink-0"
          >
            Review Chapter 1 →
          </button>
        </div>
      </div>
    </div>
  );
};
