import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Loader2,
  MessageSquarePlus,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { AuthUser, Classroom } from '../../types';

interface DoubtItem {
  id: string;
  classroomId: string;
  classTitle: string;
  subject: string;
  questionText: string;
  topicTag: string;
  clusterLabel: string;
  aiSuggestedAnswer: string;
  approvedAnswer: string;
  status: 'open' | 'resolved';
  isSaved: boolean;
  upvotesCount: number;
  hasUpvoted: boolean;
  isMine: boolean;
  createdAt: number;
}

export const AnonymousDoubtBox: React.FC<{ user: AuthUser; classrooms: Classroom[] }> = ({
  user,
  classrooms,
}) => {
  const isTeacher = user.role === 'teacher' || user.role === 'institute' || user.role === 'founder';

  const [doubts, setDoubts] = useState<DoubtItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [filterClassroomId, setFilterClassroomId] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [topicTag, setTopicTag] = useState('');
  const [submitClassroomId, setSubmitClassroomId] = useState(classrooms[0]?.id || '');
  const [submitting, setSubmitting] = useState(false);

  // Teacher AI cluster & editing state
  const [clustering, setClustering] = useState(false);
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    if (!submitClassroomId && classrooms.length > 0) setSubmitClassroomId(classrooms[0].id);
  }, [classrooms, submitClassroomId]);

  const loadDoubts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = filterClassroomId ? `?classroomId=${encodeURIComponent(filterClassroomId)}` : '';
      const res = await apiFetch<{ doubts: DoubtItem[] }>(`/api/edu/doubts${qs}`);
      setDoubts(res.doubts || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load doubts.');
    } finally {
      setLoading(false);
    }
  }, [filterClassroomId]);

  useEffect(() => {
    loadDoubts();
  }, [loadDoubts]);

  const handleSubmitDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitClassroomId || !questionText.trim()) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/edu/doubts', {
        method: 'POST',
        body: JSON.stringify({
          classroomId: submitClassroomId,
          questionText: questionText.trim(),
          topicTag: topicTag.trim() || 'General',
        }),
      });
      setQuestionText('');
      setTopicTag('');
      setNotice('Your question was submitted anonymously. Classmates cannot see your identity.');
      await loadDoubts();
    } catch (err: any) {
      setError(err?.message || 'Failed to submit doubt.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpvote = async (id: string) => {
    try {
      const res = await apiFetch<{ upvotesCount: number; hasUpvoted: boolean }>(
        `/api/edu/doubts/${encodeURIComponent(id)}/upvote`,
        { method: 'POST' }
      );
      setDoubts((prev) =>
        prev.map((d) =>
          d.id === id ? { ...d, upvotesCount: res.upvotesCount, hasUpvoted: res.hasUpvoted } : d
        )
      );
    } catch (err: any) {
      setError(err?.message || 'Could not update upvote.');
    }
  };

  const handleAiCluster = async () => {
    const targetClass = filterClassroomId || classrooms[0]?.id;
    if (!targetClass) return;
    setClustering(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ updatedCount: number }>('/api/edu/doubts/ai-cluster', {
        method: 'POST',
        body: JSON.stringify({ classroomId: targetClass }),
      });
      setNotice(
        `AI grouped ${res.updatedCount} open doubt(s) and drafted suggested answers for your review.`
      );
      await loadDoubts();
    } catch (err: any) {
      setError(err?.message || 'AI grouping failed.');
    } finally {
      setClustering(false);
    }
  };

  const handleUpdateDoubt = async (
    id: string,
    patch: { approvedAnswer?: string; status?: 'open' | 'resolved'; isSaved?: boolean }
  ) => {
    setSavingId(id);
    setError(null);
    try {
      await apiFetch(`/api/edu/doubts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadDoubts();
    } catch (err: any) {
      setError(err?.message || 'Could not update doubt.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            Anonymous Doubt Box
          </h2>
          <p className="text-sm text-slate-500">
            {isTeacher
              ? 'Review anonymous student questions, group similar doubts with AI, and approve verified answers.'
              : 'Ask questions freely without showing your name to classmates, and upvote doubts you share.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterClassroomId}
            onChange={(e) => setFilterClassroomId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="">All Classrooms</option>
            {classrooms.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          {isTeacher && (
            <button
              onClick={handleAiCluster}
              disabled={clustering || classrooms.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              {clustering ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              AI Group &amp; Draft Answers
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Student Submission Form */}
      {!isTeacher && (
        <form
          onSubmit={handleSubmitDoubt}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <MessageSquarePlus className="w-4 h-4 text-blue-600" />
              Submit an Anonymous Question
            </h3>
            <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
              Identity Hidden
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={submitClassroomId}
              onChange={(e) => setSubmitClassroomId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              required
            >
              <option value="">Select classroom...</option>
              {classrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.subject})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={topicTag}
              onChange={(e) => setTopicTag(e.target.value)}
              placeholder="Topic tag (e.g. Quadratic Equations, Photosynthesis)"
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <textarea
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            rows={3}
            placeholder="Write your doubt clearly. Your name will never be displayed to classmates."
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            required
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || !submitClassroomId || !questionText.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Post Anonymously
            </button>
          </div>
        </form>
      )}

      {/* Doubt List */}
      {loading ? (
        <div className="flex items-center justify-center py-12 text-slate-500 gap-2 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Loading doubts...
        </div>
      ) : doubts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          No anonymous doubts posted yet for this classroom selection.
        </div>
      ) : (
        <div className="space-y-4">
          {doubts.map((d) => {
            const currentDraft =
              draftAnswers[d.id] !== undefined
                ? draftAnswers[d.id]
                : d.approvedAnswer || d.aiSuggestedAnswer || '';

            return (
              <div
                key={d.id}
                className={`bg-white border rounded-xl p-5 space-y-3 ${
                  d.isSaved ? 'border-blue-300 ring-1 ring-blue-100' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 flex-1 min-w-[240px]">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                        {d.classTitle}
                      </span>
                      <span className="font-medium text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                        {d.topicTag}
                      </span>
                      {d.clusterLabel && (
                        <span className="font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                          AI Group: {d.clusterLabel}
                        </span>
                      )}
                      <span
                        className={`font-semibold px-2 py-0.5 rounded ${
                          d.status === 'resolved'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {d.status === 'resolved' ? 'Resolved' : 'Open'}
                      </span>
                      {d.isMine && (
                        <span className="text-slate-400 font-medium">(Submitted by you)</span>
                      )}
                    </div>
                    <p className="text-base font-semibold text-slate-900 pt-1">{d.questionText}</p>
                    <p className="text-xs text-slate-400">
                      Anonymous Student · {new Date(d.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleUpvote(d.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                        d.hasUpvoted
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      {d.upvotesCount}
                    </button>

                    {isTeacher && (
                      <button
                        onClick={() => handleUpdateDoubt(d.id, { isSaved: !d.isSaved })}
                        className={`p-1.5 rounded-lg border transition-colors ${
                          d.isSaved
                            ? 'bg-blue-50 text-blue-600 border-blue-300'
                            : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                        }`}
                        title="Save important doubt"
                      >
                        <Bookmark className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Approved Answer visible to everyone */}
                {d.approvedAnswer && !isTeacher && (
                  <div className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
                    <p className="text-xs font-bold text-emerald-800 uppercase tracking-wider mb-1">
                      Teacher Approved Answer
                    </p>
                    <p className="text-sm text-emerald-950 whitespace-pre-wrap">{d.approvedAnswer}</p>
                  </div>
                )}

                {/* Teacher Moderation & AI Draft Review */}
                {isTeacher && (
                  <div className="pt-2 border-t border-slate-100 space-y-2.5">
                    {d.aiSuggestedAnswer && !d.approvedAnswer && (
                      <p className="text-xs font-semibold text-blue-700 flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        AI Draft Suggestion loaded below — review/edit before approving:
                      </p>
                    )}
                    <textarea
                      value={currentDraft}
                      onChange={(e) =>
                        setDraftAnswers((prev) => ({ ...prev, [d.id]: e.target.value }))
                      }
                      rows={3}
                      placeholder="Write or refine the answer before publishing to students..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        onClick={() =>
                          handleUpdateDoubt(d.id, {
                            status: d.status === 'resolved' ? 'open' : 'resolved',
                          })
                        }
                        disabled={savingId === d.id}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {d.status === 'resolved' ? 'Reopen Doubt' : 'Mark Resolved'}
                      </button>
                      <button
                        onClick={() =>
                          handleUpdateDoubt(d.id, {
                            approvedAnswer: currentDraft,
                            status: 'resolved',
                          })
                        }
                        disabled={savingId === d.id || !currentDraft.trim()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {savingId === d.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        Approve Answer &amp; Resolve
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
