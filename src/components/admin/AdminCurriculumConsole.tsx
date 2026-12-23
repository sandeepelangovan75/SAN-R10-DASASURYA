import React, { useState, useEffect } from 'react';
import { COURSES, HEAD_PILLARS } from '../../data/curriculum';
import { supabaseDbService } from '../../services/supabaseDbService';
import { storageService } from '../../services/storageService';
import { ContentDraft, HeadId, UserAccount, UserProfile } from '../../types';
import { ShieldCheck, Plus, Trash2, Lock, ArrowLeft, AlertCircle, Loader2, Check } from 'lucide-react';

interface AdminCurriculumConsoleProps {
  user: UserAccount | null;
  profile: UserProfile | null;
  onClose: () => void;
}

const ADMIN_ROLES = new Set(['core_admin', 'admin', 'curator_admin']);

export const AdminCurriculumConsole: React.FC<AdminCurriculumConsoleProps> = ({
  user,
  profile,
  onClose,
}) => {
  const effectiveRole = profile?.role || user?.role || 'learner';
  const isAuthorized = Boolean(user && ADMIN_ROLES.has(effectiveRole));

  const [activeTab, setActiveTab] = useState<'review' | 'publish'>('review');
  const [drafts, setDrafts] = useState<ContentDraft[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create draft form
  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newHeadId, setNewHeadId] = useState<HeadId>('head-01-knowledge');
  const [newType, setNewType] = useState<ContentDraft['type']>('chapter');
  const [newSummary, setNewSummary] = useState('');

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  useEffect(() => {
    if (!isAuthorized) return;
    let active = true;
    const loadDrafts = async () => {
      setLoading(true);
      try {
        const list = supabaseDbService.isConfigured()
          ? await supabaseDbService.getContentDrafts()
          : storageService.getContentDrafts();
        if (active) setDrafts(list);
      } catch (err: any) {
        if (active) showNotice('error', err?.message || 'Unable to load content drafts.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadDrafts();
    return () => {
      active = false;
    };
  }, [isAuthorized]);

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !user) return;

    setSaving(true);
    const now = new Date().toISOString();
    const draft: ContentDraft = {
      id: 'draft_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      headId: newHeadId,
      title: newTitle.trim(),
      type: newType,
      content: { summary: newSummary.trim() },
      authorId: user.id,
      authorName: profile?.fullName || user.fullName || user.email,
      status: 'draft',
      createdAt: now,
      updatedAt: now,
    };

    try {
      if (supabaseDbService.isConfigured()) {
        const ok = await supabaseDbService.saveContentDraft(draft);
        if (!ok) {
          throw new Error('Could not save draft to Supabase. Verify your admin role in public.profiles.');
        }
      }
      storageService.saveContentDraft(draft);
      setDrafts((prev) => [draft, ...prev]);
      setNewTitle('');
      setNewSummary('');
      setShowNewForm(false);
      showNotice('success', 'Draft created and saved.');
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to create draft.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStatus = async (draft: ContentDraft, nextStatus: ContentDraft['status']) => {
    setSaving(true);
    const updated: ContentDraft = {
      ...draft,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    try {
      if (supabaseDbService.isConfigured()) {
        const ok = await supabaseDbService.saveContentDraft(updated);
        if (!ok) {
          throw new Error('Update rejected by database policy. Ensure your account has an admin role.');
        }
      }
      storageService.saveContentDraft(updated);
      setDrafts((prev) => prev.map((d) => (d.id === draft.id ? updated : d)));
      showNotice('success', `Draft marked as ${nextStatus.replace('_', ' ').toUpperCase()}.`);
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to update draft status.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDraft = async (draftId: string) => {
    setSaving(true);
    try {
      if (supabaseDbService.isConfigured()) {
        const ok = await supabaseDbService.deleteContentDraft(draftId);
        if (!ok) {
          throw new Error('Delete rejected by database policy.');
        }
      }
      setDrafts((prev) => prev.filter((d) => d.id !== draftId));
      showNotice('success', 'Draft deleted.');
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to delete draft.');
    } finally {
      setSaving(false);
    }
  };

  if (!isAuthorized) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
        <div className="w-full max-w-md bg-[#0C101A] border border-white/10 rounded-2xl p-6 sm:p-8 space-y-5 shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
            <div className="flex items-center gap-2 text-amber-400 font-mono text-xs font-semibold">
              <Lock className="w-4 h-4" />
              <span>CURATOR PORTAL ACCESS</span>
            </div>
            <button onClick={onClose} className="text-slate-400 hover:text-white">✕</button>
          </div>

          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2 leading-relaxed">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              {user
                ? `Signed in as "${effectiveRole}". Curriculum administration requires an admin, curator_admin, or core_admin role verified in Supabase public.profiles.`
                : 'Please sign in with an authorized administrator account to access Curriculum Administration.'}
            </span>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white/10 hover:bg-white/15 text-xs text-white rounded-lg transition-colors"
            >
              Return to App
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md overflow-y-auto">
      <div className="w-full max-w-5xl bg-[#0C101A] border border-white/10 rounded-2xl shadow-2xl p-6 sm:p-8 space-y-6 my-8">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/30">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white tracking-tight">Curriculum Architecture Console</h2>
              <span className="text-xs font-mono text-slate-400">
                Role: {effectiveRole} · Manage drafts stored in Supabase content_drafts
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-xs text-slate-300 rounded-lg transition-colors flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Return to App
          </button>
        </div>

        {notice && (
          <div
            className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${
              notice.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {notice.type === 'success' ? <Check className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
        )}

        {/* Tab Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3 text-xs">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('review')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                activeTab === 'review'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Draft Queue ({drafts.length})
            </button>
            <button
              onClick={() => setActiveTab('publish')}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                activeTab === 'publish'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Active Courses ({COURSES.length})
            </button>
          </div>

          {activeTab === 'review' && (
            <button
              type="button"
              onClick={() => setShowNewForm((prev) => !prev)}
              className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-lg font-medium flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showNewForm ? 'Cancel' : 'New Draft'}</span>
            </button>
          )}
        </div>

        {/* Review Queue Tab */}
        {activeTab === 'review' && (
          <div className="space-y-4">
            {showNewForm && (
              <form onSubmit={handleCreateDraft} className="p-4 rounded-xl bg-black/40 border border-white/10 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Draft title"
                    className="sm:col-span-2 p-2 bg-black/60 border border-white/10 rounded-lg text-white"
                  />
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as ContentDraft['type'])}
                    className="p-2 bg-black/60 border border-white/10 rounded-lg text-white"
                  >
                    <option value="chapter">Chapter</option>
                    <option value="course">Course</option>
                    <option value="challenge">Challenge</option>
                    <option value="roadmap">Roadmap</option>
                  </select>
                </div>
                <select
                  value={newHeadId}
                  onChange={(e) => setNewHeadId(e.target.value as HeadId)}
                  className="w-full p-2 bg-black/60 border border-white/10 rounded-lg text-white"
                >
                  {HEAD_PILLARS.map((h) => (
                    <option key={h.id} value={h.id}>
                      Head {h.number.toString().padStart(2, '0')} · {h.name}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="Summary or review notes"
                  className="w-full p-2 bg-black/60 border border-white/10 rounded-lg text-white"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-lg font-semibold"
                  >
                    {saving ? 'Saving...' : 'Create Draft'}
                  </button>
                </div>
              </form>
            )}

            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading drafts from Supabase...</span>
              </div>
            ) : drafts.length === 0 ? (
              <div className="p-8 rounded-xl bg-white/[0.02] border border-white/[0.06] text-center text-xs text-slate-400">
                No curriculum drafts stored yet. Click "New Draft" to create one.
              </div>
            ) : (
              drafts.map((draft) => (
                <div key={draft.id} className="p-5 rounded-xl bg-white/[0.02] border border-white/[0.08] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-950 text-amber-400 border border-amber-500/30 font-bold uppercase">
                        {draft.status.replace('_', ' ')}
                      </span>
                      <h4 className="text-sm font-bold text-white">{draft.title}</h4>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">
                      {draft.type} · {new Date(draft.updatedAt).toLocaleDateString()}
                    </span>
                  </div>

                  {draft.content?.summary && (
                    <p className="text-xs text-slate-300 leading-relaxed">{draft.content.summary}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleUpdateStatus(draft, 'approved')}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white rounded-lg"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleUpdateStatus(draft, 'published')}
                      className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-xs font-semibold text-white rounded-lg"
                    >
                      Publish
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleDeleteDraft(draft.id)}
                      className="p-1.5 bg-white/5 hover:bg-rose-500/20 text-rose-300 rounded-lg"
                      title="Delete draft"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Published Courses Tab */}
        {activeTab === 'publish' && (
          <div className="space-y-4">
            {COURSES.map((c) => (
              <div key={c.id} className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-center justify-between text-xs">
                <div>
                  <h5 className="font-semibold text-white">{c.title}</h5>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {c.modules.length} Modules · {c.level}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                  LIVE
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
