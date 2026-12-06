import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Download,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { apiFetch, downloadCsvFile } from '../../lib/api';
import { useEscapeKey } from '../../lib/keyboardShortcuts';
import type { Classroom } from '../../types';

interface ScoreTrendPoint {
  date: string;
  label: string;
  avgScorePct: number;
  quizPct: number | null;
  examPct: number | null;
  homeworkPct: number | null;
  assessmentCount: number;
}

interface ParticipationTrendPoint {
  date: string;
  label: string;
  attendancePct: number | null;
  presentCount: number;
  totalSessions: number;
  chatMessages: number;
  submissions: number;
  avgMinutes: number;
}

interface SubjectBreakdownItem {
  subject: string;
  avgScorePct: number;
  assessments: number;
}

interface ScoreBandItem {
  band: string;
  count: number;
  tone: string;
}

interface StudentProgressRow {
  uid: string;
  name: string;
  avgScorePct: number | null;
  assessments: number;
  attendancePct: number | null;
  sessionsAttended: number;
  sessionsTotal: number;
  chatMessages: number;
  trendDeltaPct: number | null;
}

interface TeacherAnalyticsPayload {
  rangeDays: number;
  summary: {
    avgQuizScorePct: number | null;
    scoreDeltaPct: number | null;
    participationRatePct: number | null;
    totalAssessmentsGraded: number;
    totalParticipationEvents: number;
    activeStudentsCount: number;
  };
  scoreTrend: ScoreTrendPoint[];
  participationTrend: ParticipationTrendPoint[];
  subjectBreakdown: SubjectBreakdownItem[];
  scoreDistribution: ScoreBandItem[];
  studentProgress: StudentProgressRow[];
  students: { uid: string; name: string }[];
}

interface TeacherAnalyticsPanelProps {
  classrooms: Classroom[];
  darkMode: boolean;
  onNavigateTab?: (tab: 'arena' | 'homework' | 'attendance' | 'classrooms') => void;
}

const RANGE_OPTIONS = [
  { label: '14D', days: 14 },
  { label: '30D', days: 30 },
  { label: '90D', days: 90 },
  { label: '1Y', days: 365 },
] as const;

export const TeacherAnalyticsPanel: React.FC<TeacherAnalyticsPanelProps> = ({
  classrooms,
  darkMode,
  onNavigateTab,
}) => {
  const [classroomId, setClassroomId] = useState<string>('all');
  const [studentUid, setStudentUid] = useState<string>('all');
  const [rangeDays, setRangeDays] = useState<number>(30);
  const [chartMode, setChartMode] = useState<'scores' | 'participation'>('scores');
  const [studentSearch, setStudentSearch] = useState('');

  const [data, setData] = useState<TeacherAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Quick Quiz Score logger modal (persists directly to graded_sheets)
  const [showLogModal, setShowLogModal] = useState(false);
  const [logClassroomId, setLogClassroomId] = useState('');
  const [logStudentUid, setLogStudentUid] = useState('');
  const [logStudentName, setLogStudentName] = useState('');
  const [logQuizTitle, setLogQuizTitle] = useState('');
  const [logSubject, setLogSubject] = useState('Mathematics');
  const [logAwarded, setLogAwarded] = useState('85');
  const [logTotal, setLogTotal] = useState('100');
  const [logDate, setLogDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [savingLog, setSavingLog] = useState(false);

  useEscapeKey(showLogModal, () => setShowLogModal(false));

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        classroomId,
        studentUid,
        rangeDays: String(rangeDays),
      });
      const res = await apiFetch<TeacherAnalyticsPayload>(`/api/suite/teacher-analytics?${qs.toString()}`);
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Unable to load student analytics.');
    } finally {
      setLoading(false);
    }
  }, [classroomId, studentUid, rangeDays]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const filteredStudentsTable = useMemo(() => {
    const list = data?.studentProgress || [];
    const q = studentSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) => s.name.toLowerCase().includes(q));
  }, [data, studentSearch]);

  const selectedStudentLabel = useMemo(() => {
    if (studentUid === 'all') return '';
    return data?.students.find((s) => s.uid === studentUid)?.name || 'Selected Student';
  }, [studentUid, data]);

  const handleExportCsv = () => {
    if (!data) return;
    downloadCsvFile(
      `deskboard-student-analytics-${rangeDays}d.csv`,
      ['Student', 'Average Score (%)', 'Graded Assessments', 'Attendance (%)', 'Sessions Attended', 'Chat & Questions', 'Score Trend Delta (%)'],
      data.studentProgress.map((s) => [
        s.name,
        s.avgScorePct !== null ? s.avgScorePct : 'N/A',
        s.assessments,
        s.attendancePct !== null ? s.attendancePct : 'N/A',
        `${s.sessionsAttended}/${s.sessionsTotal}`,
        s.chatMessages,
        s.trendDeltaPct !== null ? s.trendDeltaPct : 'N/A',
      ])
    );
  };

  const handleSaveQuickQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLog(true);
    setError('');
    try {
      await apiFetch('/api/suite/teacher-analytics/log-quiz', {
        method: 'POST',
        body: JSON.stringify({
          classroomId: logClassroomId || null,
          studentUid: logStudentUid || null,
          studentName: logStudentName.trim(),
          quizTitle: logQuizTitle.trim(),
          subject: logSubject.trim() || 'General',
          awardedMarks: Number(logAwarded),
          totalMarks: Number(logTotal),
          date: logDate,
        }),
      });
      setShowLogModal(false);
      setLogQuizTitle('');
      setLogAwarded('85');
      setNotice('Quiz score recorded and added to student progress charts.');
      await loadAnalytics();
    } catch (err: any) {
      setError(err?.message || 'Failed to record quiz score.');
    } finally {
      setSavingLog(false);
    }
  };

  const gridStroke = darkMode ? '#1E293B' : '#E2E8F0';
  const tickFill = darkMode ? '#94A3B8' : '#64748B';
  const tooltipStyle: React.CSSProperties = {
    backgroundColor: darkMode ? '#0F172A' : '#FFFFFF',
    borderColor: darkMode ? '#334155' : '#E2E8F0',
    borderRadius: 10,
    fontSize: 12,
    color: darkMode ? '#F1F5F9' : '#0F172A',
    boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
  };

  const hasScoreData = (data?.scoreTrend.length || 0) > 0;
  const hasParticipationData = (data?.participationTrend.length || 0) > 0;
  const hasAnyData = hasScoreData || hasParticipationData;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Student Progress &amp; Participation Analytics
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Track quiz scores, graded exams, homework marks, and live classroom participation over time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLogModal(true)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Log Quiz Score
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data || data.studentProgress.length === 0}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={loadAnalytics}
            disabled={loading}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            title="Refresh analytics"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="analytics-classroom" className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Classroom
            </label>
            <select
              id="analytics-classroom"
              value={classroomId}
              onChange={(e) => setClassroomId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">All Classrooms ({classrooms.length})</option>
              {classrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} · {c.subject}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="analytics-student" className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Student
            </label>
            <select
              id="analytics-student"
              value={studentUid}
              onChange={(e) => setStudentUid(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">All Students</option>
              {(data?.students || []).map((st) => (
                <option key={st.uid} value={st.uid}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>

          {studentUid !== 'all' && (
            <button
              type="button"
              onClick={() => setStudentUid('all')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Showing {selectedStudentLabel}
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Time Range Segmented Control */}
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.days}
              type="button"
              onClick={() => setRangeDays(opt.days)}
              className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-semibold transition ${
                rangeDays === opt.days
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading && !data ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            />
          ))
        ) : (
          <>
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Average Quiz &amp; Test Score</p>
              <div className="mt-2 flex items-baseline gap-2.5">
                <span className="font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {data?.summary.avgQuizScorePct !== null && data?.summary.avgQuizScorePct !== undefined
                    ? `${data.summary.avgQuizScorePct}%`
                    : '—'}
                </span>
                {data?.summary.scoreDeltaPct !== null && data?.summary.scoreDeltaPct !== undefined && (
                  <span
                    className={`inline-flex items-center gap-0.5 font-mono text-xs font-semibold tabular-nums ${
                      data.summary.scoreDeltaPct >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {data.summary.scoreDeltaPct >= 0 ? (
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5" />
                    )}
                    {data.summary.scoreDeltaPct >= 0 ? `+${data.summary.scoreDeltaPct}%` : `${data.summary.scoreDeltaPct}%`}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Last {rangeDays} days · 75% mastery target
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Live Attendance Rate</p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {data?.summary.participationRatePct !== null && data?.summary.participationRatePct !== undefined
                    ? `${data.summary.participationRatePct}%`
                    : '—'}
                </span>
              </div>
              <p className="mt-1.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {data?.summary.totalParticipationEvents || 0} total participation events
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Assessments Graded</p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {data?.summary.totalAssessmentsGraded ?? 0}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Arena quizzes · Exams · Homework · Sheets
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Students Tracked</p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
                  {data?.summary.activeStudentsCount ?? 0}
                </span>
              </div>
              <p className="mt-1.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {data?.students.length ?? 0} in authorized roster
              </p>
            </div>
          </>
        )}
      </div>

      {/* Primary Focal Chart Container */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {chartMode === 'scores'
                ? 'Student Quiz & Assessment Score Trend'
                : 'Classroom Participation & Attendance Over Time'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {chartMode === 'scores'
                ? 'Daily average percentage across Live Arena quizzes, exams, homework, and graded sheets.'
                : 'Daily attendance rate paired with live chat questions and assessment submissions.'}
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setChartMode('scores')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                chartMode === 'scores'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Quiz Scores
            </button>
            <button
              type="button"
              onClick={() => setChartMode('participation')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                chartMode === 'participation'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Participation Metrics
            </button>
          </div>
        </div>

        <div className="mt-5 h-80 w-full">
          {loading && !data ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              Loading progress timeline...
            </div>
          ) : chartMode === 'scores' && hasScoreData ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data!.scoreTrend} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="deskboardScoreFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: tickFill }}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: tickFill }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: any, name: any) => [
                    value !== null && value !== undefined ? `${value}%` : '—',
                    String(name),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
                <ReferenceLine
                  y={75}
                  stroke="#059669"
                  strokeDasharray="4 4"
                  label={{
                    value: '75% Target',
                    position: 'insideTopRight',
                    fill: '#059669',
                    fontSize: 11,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="avgScorePct"
                  name="Overall Avg"
                  stroke="#2563EB"
                  strokeWidth={2.5}
                  fill="url(#deskboardScoreFill)"
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="monotone"
                  dataKey="quizPct"
                  name="Arena & Quizzes"
                  stroke="#059669"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="homeworkPct"
                  name="Homework"
                  stroke="#D97706"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : chartMode === 'participation' && hasParticipationData ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data!.participationTrend} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: tickFill }}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: tickFill }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: tickFill }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
                <Bar
                  yAxisId="left"
                  dataKey="submissions"
                  name="Quiz & HW Submissions"
                  fill="#2563EB"
                  radius={[4, 4, 0, 0]}
                  barSize={18}
                />
                <Bar
                  yAxisId="left"
                  dataKey="chatMessages"
                  name="Chat & Doubts"
                  fill="#D97706"
                  radius={[4, 4, 0, 0]}
                  barSize={18}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="attendancePct"
                  name="Attendance %"
                  stroke="#059669"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 px-6 text-center dark:border-slate-700">
              <BarChart3 className="h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
                No {chartMode === 'scores' ? 'quiz or assessment scores' : 'participation events'} recorded in the last {rangeDays} days
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Charts populate automatically as students join live whiteboards, ask questions, complete Live Arena quizzes, or submit graded homework. You can also log an in-class quiz score now.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowLogModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Log First Quiz Score
                </button>
                {onNavigateTab && (
                  <>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('arena')}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Launch Live Arena Quiz
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('homework')}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Grade Homework
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Secondary Analytics Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Subject Mastery Bar Chart */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Average Score by Subject</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Combined performance across quizzes, exams, and graded work
            </p>
          </div>
          <div className="mt-4 h-64 w-full">
            {data && data.subjectBreakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.subjectBreakdown} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="subject"
                    tick={{ fontSize: 11, fill: tickFill }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 11, fill: tickFill }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: any, _name: any, item: any) => [
                      `${value}% (${item?.payload?.assessments || 0} assessments)`,
                      'Average',
                    ]}
                  />
                  <Bar dataKey="avgScorePct" name="Avg Score" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                Subject breakdown appears once graded scores are recorded.
              </div>
            )}
          </div>
        </section>

        {/* Score Distribution Bands */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Score Mastery Distribution</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Number of graded submissions falling in each mastery band
            </p>
          </div>
          <div className="mt-4 h-64 w-full">
            {hasScoreData && data ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.scoreDistribution} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="band"
                    tick={{ fontSize: 11, fill: tickFill }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: tickFill }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: any) => [`${value} submissions`, 'Count']}
                  />
                  <Bar dataKey="count" name="Submissions" radius={[6, 6, 0, 0]} maxBarSize={48}>
                    {data.scoreDistribution.map((entry) => (
                      <Cell key={entry.band} fill={entry.tone} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                Distribution bands appear once quizzes or assignments are graded.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Individual Student Progress Table */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Individual Student Progress</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Click any student row to filter all charts above to that student.
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Search student..."
              className="w-52 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        {!hasAnyData || filteredStudentsTable.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            {studentSearch
              ? 'No matching student found for that search.'
              : 'No student activity recorded in this time window yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Student</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Avg Score</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Trend</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Graded</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Attendance</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Chat &amp; Qs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredStudentsTable.map((row) => {
                  const isSelected = studentUid === row.uid;
                  return (
                    <tr
                      key={row.uid}
                      onClick={() => setStudentUid(isSelected ? 'all' : row.uid)}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                        {row.name}
                        {isSelected && (
                          <span className="ml-2 text-[11px] font-normal text-blue-600 dark:text-blue-400">
                            · Filtered
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {row.avgScorePct !== null ? `${row.avgScorePct}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {row.trendDeltaPct === null ? (
                          <span className="text-slate-400">—</span>
                        ) : row.trendDeltaPct >= 0 ? (
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            +{row.trendDeltaPct}%
                          </span>
                        ) : (
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            {row.trendDeltaPct}%
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.assessments}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.attendancePct !== null
                          ? `${row.attendancePct}% (${row.sessionsAttended}/${row.sessionsTotal})`
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.chatMessages}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Log Quiz Score Modal */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">Log In-Class Quiz Score</h3>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveQuickQuiz} className="mt-4 space-y-3.5">
              {classrooms.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Classroom (Optional)
                  </label>
                  <select
                    value={logClassroomId}
                    onChange={(e) => {
                      setLogClassroomId(e.target.value);
                      const cls = classrooms.find((c) => c.id === e.target.value);
                      if (cls?.subject) setLogSubject(cls.subject);
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">General / All Classrooms</option>
                    {classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.subject})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(data?.students || []).length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Select Roster Student
                  </label>
                  <select
                    value={logStudentUid}
                    onChange={(e) => {
                      setLogStudentUid(e.target.value);
                      const found = data?.students.find((s) => s.uid === e.target.value);
                      if (found) setLogStudentName(found.name);
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">-- Or enter student name below --</option>
                    {(data?.students || [])
                      .filter((s) => !s.uid.startsWith('name:'))
                      .map((s) => (
                        <option key={s.uid} value={s.uid}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Student Name *</label>
                <input
                  type="text"
                  required
                  value={logStudentName}
                  onChange={(e) => setLogStudentName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Quiz Title *</label>
                  <input
                    type="text"
                    required
                    value={logQuizTitle}
                    onChange={(e) => setLogQuizTitle(e.target.value)}
                    placeholder="e.g. Unit 3 Algebra Quiz"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Subject</label>
                  <input
                    type="text"
                    value={logSubject}
                    onChange={(e) => setLogSubject(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Score *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.5"
                    value={logAwarded}
                    onChange={(e) => setLogAwarded(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Max Marks *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={logTotal}
                    onChange={(e) => setLogTotal(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Date</label>
                  <input
                    type="date"
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLogModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLog}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {savingLog ? 'Saving...' : 'Save Quiz Score'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
