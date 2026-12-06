import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  Play,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { AuthUser, Classroom } from '../../types';

interface ArenaGame {
  id: string;
  classroomId: string;
  classTitle: string;
  title: string;
  subject: string;
  mode: 'individual' | 'team';
  timeLimitSeconds: number;
  leaderboardVisibility: 'top_3' | 'full' | 'private';
  status: 'live' | 'ended';
  participantCount: number;
  questions: {
    id: string;
    prompt: string;
    options: string[];
    correctIndex?: number;
    explanation?: string;
  }[];
  mySubmission: {
    score: number;
    maxScore: number;
    points: number;
    teamName: string;
    timeTakenSeconds: number;
  } | null;
  leaderboard: {
    rank: number;
    studentName: string;
    teamName: string;
    points: number;
    score: number;
    maxScore: number;
    timeTakenSeconds: number;
  }[];
  teamStandings: { teamName: string; points: number; members: number }[];
  createdAt: number;
}

export const LiveLearningArena: React.FC<{ user: AuthUser; classrooms: Classroom[] }> = ({
  user,
  classrooms,
}) => {
  const isTeacher = user.role === 'teacher' || user.role === 'institute' || user.role === 'founder';

  const [games, setGames] = useState<ArenaGame[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Teacher Create Form
  const [classroomId, setClassroomId] = useState(classrooms[0]?.id || '');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(classrooms[0]?.subject || 'Mathematics');
  const [topic, setTopic] = useState('');
  const [mode, setMode] = useState<'individual' | 'team'>('individual');
  const [timeLimitSeconds, setTimeLimitSeconds] = useState(180);
  const [questionCount, setQuestionCount] = useState(6);
  const [leaderboardVisibility, setLeaderboardVisibility] = useState<'top_3' | 'full' | 'private'>(
    'top_3'
  );
  const [creating, setCreating] = useState(false);

  // Student Live Play Runner
  const [activeGame, setActiveGame] = useState<ArenaGame | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [teamName, setTeamName] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!classroomId && classrooms.length > 0) {
      setClassroomId(classrooms[0].id);
      setSubject(classrooms[0].subject || 'Mathematics');
    }
  }, [classrooms, classroomId]);

  const loadGames = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ games: ArenaGame[] }>('/api/edu/arena/games');
      setGames(res.games || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load Live Learning Arena.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGames();
  }, [loadGames]);

  // Countdown timer when student is actively playing
  useEffect(() => {
    if (!activeGame) return;
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeGame, secondsLeft]);

  const handleCreateGame = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classroomId || !topic.trim()) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/edu/arena/games', {
        method: 'POST',
        body: JSON.stringify({
          classroomId,
          title: title.trim() || undefined,
          subject,
          topic: topic.trim(),
          mode,
          timeLimitSeconds,
          leaderboardVisibility,
          questionCount,
        }),
      });
      setTitle('');
      setTopic('');
      setNotice('Live Learning Arena competition launched!');
      await loadGames();
    } catch (err: any) {
      setError(err?.message || 'Failed to launch Arena competition.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateGame = async (
    id: string,
    patch: { leaderboardVisibility?: 'top_3' | 'full' | 'private'; status?: 'live' | 'ended' }
  ) => {
    try {
      await apiFetch(`/api/edu/arena/games/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadGames();
    } catch (err: any) {
      setError(err?.message || 'Could not update arena settings.');
    }
  };

  const startPlaying = (g: ArenaGame) => {
    setActiveGame(g);
    setAnswers(new Array(g.questions.length).fill(-1));
    setSecondsLeft(g.timeLimitSeconds);
    setTeamName('');
  };

  const submitPlay = async () => {
    if (!activeGame) return;
    setSubmitting(true);
    setError(null);
    try {
      const elapsed = Math.max(1, activeGame.timeLimitSeconds - secondsLeft);
      const res = await apiFetch<{ score: number; maxScore: number; points: number }>(
        `/api/edu/arena/games/${encodeURIComponent(activeGame.id)}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({
            answers,
            teamName: activeGame.mode === 'team' ? teamName.trim() || 'Team Alpha' : '',
            timeTakenSeconds: elapsed,
          }),
        }
      );
      setNotice(`Completed! You scored ${res.score}/${res.maxScore} (${res.points} points).`);
      setActiveGame(null);
      await loadGames();
    } catch (err: any) {
      setError(err?.message || 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (activeGame) {
    const mins = Math.floor(secondsLeft / 60);
    const secs = String(secondsLeft % 60).padStart(2, '0');
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{activeGame.title}</h2>
            <p className="text-xs text-slate-500">
              {activeGame.subject} · {activeGame.mode === 'team' ? 'Team Challenge' : 'Individual Quiz'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-mono font-bold">
              <Clock className="w-4 h-4 text-blue-400" />
              {mins}:{secs}
            </span>
            <button
              onClick={() => setActiveGame(null)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Exit
            </button>
          </div>
        </div>

        {activeGame.mode === 'team' && (
          <div className="max-w-sm">
            <label className="block text-xs font-semibold text-slate-600 mb-1">Your Team Name</label>
            <input
              type="text"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="e.g., Team Newton"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        )}

        <div className="space-y-4">
          {activeGame.questions.map((q, qIdx) => (
            <div key={q.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <p className="text-sm font-semibold text-slate-900">
                {qIdx + 1}. {q.prompt}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {q.options.map((opt, optIdx) => {
                  const chosen = answers[qIdx] === optIdx;
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      onClick={() =>
                        setAnswers((prev) => {
                          const next = [...prev];
                          next[qIdx] = optIdx;
                          return next;
                        })
                      }
                      className={`text-left px-3.5 py-2.5 rounded-lg border text-sm transition-colors ${
                        chosen
                          ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                          : 'bg-white text-slate-800 border-slate-200 hover:border-blue-400'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            onClick={submitPlay}
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            Submit Answers
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Trophy className="w-5 h-5 text-blue-600" />
          Live Learning Arena
        </h2>
        <p className="text-sm text-slate-500">
          Interactive timed classroom quizzes and team competitions with teacher-controlled leaderboard visibility.
        </p>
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

      {/* Teacher Competition Builder */}
      {isTeacher && (
        <form
          onSubmit={handleCreateGame}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600" />
            Launch New AI Classroom Competition
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Classroom</label>
              <select
                value={classroomId}
                onChange={(e) => {
                  setClassroomId(e.target.value);
                  const found = classrooms.find((c) => c.id === e.target.value);
                  if (found) setSubject(found.subject);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                required
              >
                <option value="">Select classroom...</option>
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Topic</label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., Laws of Motion / Trigonometry"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Custom Title (Optional)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Friday Speed Challenge"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as 'individual' | 'team')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="individual">Individual</option>
                <option value="team">Team Mode</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Questions</label>
              <input
                type="number"
                min={3}
                max={15}
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Time Limit (sec)
              </label>
              <input
                type="number"
                min={60}
                max={1800}
                step={30}
                value={timeLimitSeconds}
                onChange={(e) => setTimeLimitSeconds(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Ranking Privacy Control
              </label>
              <select
                value={leaderboardVisibility}
                onChange={(e) => setLeaderboardVisibility(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="top_3">Top 3 Only (Recommended)</option>
                <option value="private">Private (Individual Scores Only)</option>
                <option value="full">Full Leaderboard</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating || !classroomId || !topic.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              {creating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Generating Quiz...
                </>
              ) : (
                <>
                  <Trophy className="w-4 h-4" /> Create &amp; Go Live
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Arena Games List */}
      {loading ? (
        <div className="flex items-center justify-center py-12 text-slate-500 gap-2 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Loading arena challenges...
        </div>
      ) : games.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          No Live Learning Arena games created yet.
        </div>
      ) : (
        <div className="space-y-4">
          {games.map((g) => (
            <div key={g.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{g.title}</h3>
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-semibold ${
                        g.status === 'live'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {g.status === 'live' ? 'LIVE' : 'ENDED'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {g.classTitle} · {g.subject} · {g.questions.length} Qs ·{' '}
                    {Math.round(g.timeLimitSeconds / 60)} min · {g.participantCount} participant
                    {g.participantCount === 1 ? '' : 's'} ·{' '}
                    {g.mode === 'team' ? 'Team Mode' : 'Individual'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isTeacher ? (
                    <>
                      <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs">
                        <Eye className="w-3.5 h-3.5 text-slate-500" />
                        <select
                          value={g.leaderboardVisibility}
                          onChange={(e) =>
                            handleUpdateGame(g.id, { leaderboardVisibility: e.target.value as any })
                          }
                          className="bg-transparent font-medium text-slate-700 focus:outline-none"
                        >
                          <option value="top_3">Top 3 Only</option>
                          <option value="private">Private Scores</option>
                          <option value="full">Full Board</option>
                        </select>
                      </div>
                      <button
                        onClick={() =>
                          handleUpdateGame(g.id, { status: g.status === 'live' ? 'ended' : 'live' })
                        }
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {g.status === 'live' ? 'End Session' : 'Reopen'}
                      </button>
                    </>
                  ) : g.status === 'live' ? (
                    <button
                      onClick={() => startPlaying(g)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {g.mySubmission ? 'Play Again' : 'Join Arena'}
                    </button>
                  ) : null}
                </div>
              </div>

              {g.mySubmission && (
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    Your Score: {g.mySubmission.score}/{g.mySubmission.maxScore} ·{' '}
                    {g.mySubmission.points} pts
                    {g.mySubmission.teamName ? ` (Team ${g.mySubmission.teamName})` : ''}
                  </span>
                  <span>Completed in {g.mySubmission.timeTakenSeconds}s</span>
                </div>
              )}

              {/* Team Standings */}
              {g.teamStandings.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {g.teamStandings.map((t, idx) => (
                    <div
                      key={t.teamName}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-blue-600" />
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            #{idx + 1} {t.teamName}
                          </p>
                          <p className="text-[11px] text-slate-500">{t.members} member(s)</p>
                        </div>
                      </div>
                      <span className="text-sm font-bold text-slate-900">{t.points} pts</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Privacy-Respecting Leaderboard */}
              {g.leaderboard.length > 0 ? (
                <div className="border-t border-slate-100 pt-3">
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                    Standings (
                    {g.leaderboardVisibility === 'top_3' && !isTeacher
                      ? 'Top 3 Highlight'
                      : g.leaderboardVisibility === 'private'
                        ? 'Teacher View Only'
                        : 'Leaderboard'}
                    )
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {g.leaderboard.map((row) => (
                      <div
                        key={`${row.rank}-${row.studentName}`}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                      >
                        <span className="font-semibold text-slate-900">
                          #{row.rank} {row.studentName}
                        </span>
                        <span className="font-bold text-blue-700">
                          {row.points} pts ({row.score}/{row.maxScore})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : g.leaderboardVisibility === 'private' && !isTeacher ? (
                <p className="text-xs text-slate-500 italic">
                  Leaderboard is set to private by the teacher to keep scoring encouraging and stress-free.
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
