import { supabase } from './supabaseClient';
import type { LanguageCode } from '../types';
import type {
  DiscoveryAnswer,
  DiscoveryQuestion,
  LearningNeedsAnalysis,
  PersonalizedRoadmap,
  RoadmapRevisionChange,
} from '../types/discovery';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Please sign in with your verified account to use SAN R10 Learning Discovery.');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function postDiscoveryJson<T>(endpoint: string, body: unknown): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json') && !contentType.includes('+json')) {
    throw new Error(
      `Discovery AI endpoint (${endpoint}) returned a non-JSON response (HTTP ${res.status}). Make sure the full-stack server is running with GEMINI_API_KEY configured.`
    );
  }

  const data = (await res.json()) as any;
  if (!res.ok || data?.success === false) {
    throw new Error(data?.error || `Request to ${endpoint} failed (HTTP ${res.status}).`);
  }
  return data as T;
}

export const discoveryService = {
  async fetchNextQuestion(params: {
    language: LanguageCode;
    answers: DiscoveryAnswer[];
    profileHints?: {
      age?: number;
      occupation?: string;
      preferredSchedule?: string;
      existingGoals?: string;
      preferredLanguage?: string;
    };
  }): Promise<DiscoveryQuestion> {
    const res = await postDiscoveryJson<{ success: true; question: DiscoveryQuestion }>(
      '/api/discovery/next-question',
      params
    );
    return res.question;
  },

  async runNeedsAnalysis(params: {
    language: LanguageCode;
    answers: DiscoveryAnswer[];
  }): Promise<LearningNeedsAnalysis> {
    const res = await postDiscoveryJson<{ success: true; analysis: LearningNeedsAnalysis }>(
      '/api/discovery/analyze',
      params
    );
    return res.analysis;
  },

  async generatePersonalizedRoadmap(params: {
    language: LanguageCode;
    dailyMinutes: number;
    analysis: LearningNeedsAnalysis;
  }): Promise<PersonalizedRoadmap> {
    const res = await postDiscoveryJson<{ success: true; roadmap: PersonalizedRoadmap }>(
      '/api/discovery/generate-roadmap',
      params
    );
    return res.roadmap;
  },

  async evaluateRoadmapUpdate(params: {
    currentRoadmap: PersonalizedRoadmap;
    progressEvidence: Record<string, any>;
    goalChangeNote?: string;
  }): Promise<{
    sufficientEvidence: boolean;
    triggerReason: string;
    evidenceSummary: string;
    changes: RoadmapRevisionChange[];
  }> {
    const res = await postDiscoveryJson<{
      success: true;
      evaluation: {
        sufficientEvidence: boolean;
        triggerReason: string;
        evidenceSummary: string;
        changes: RoadmapRevisionChange[];
      };
    }>('/api/discovery/evaluate-update', params);
    return res.evaluation;
  },
};
