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
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Filter,
  GraduationCap,
  Loader2,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { AuthUser, Classroom, HomeworkAssignment } from '../../types';

interface ReportCardSubject {
  subject: string;
  earned: number;
  max: number;
  percentage: number;
  grade: string;
  assessments: number;
}

interface GradedSheetItem {
  examTitle: string;
  subject: string;
  awardedMarks: number;
  totalMarks: number;
  feedback?: string;
  createdAt: number;
}

interface ReportCardResponse {
  attendance?: { totalSessions: number; presentSessions: number; percentage: number | null };
  overall?: { percentage: number | null; grade: string; totalAssessments: number };
  subjects?: ReportCardSubject[];
  gradedSheets?: GradedSheetItem[];
  strengths?: string[];
  focusAreas?: string[];
}

interface EduExamItem {
  id: string;
  title?: string;
  subject?: string;
  classroomId?: string;
  totalMarks?: number;
  createdAt?: number;
  mySubmission?: {
    status?: string;
    score?: number | null;
    awardedMarks?: number | null;
    totalMarks?: number | null;
    submittedAt?: number;
    gradedAt?: number;
  } | null;
}

interface ScorePoint {
  id: string;
  label: string;
  shortDate: string;
  timestamp: number;
  subject: string;
  percentage: number;
  earned: number;
  max: number;
  source: 'Exam' | 'Homework';
}

interface StudentAnalyticsPanelProps {
  user: AuthUser;
  classrooms: Classroom[];
  homeworkTasks: HomeworkAssignment[];
  darkMode?: boolean;
  compact?: boolean;
  onNavigateTab?: (tab: 'analytics' | 'homework' | 'notes_exams' | 'report_cards') => void;
}

type TimeRange = 'all' | '30d' | '90d';
type CompletionView = 'timeline' | 'subject';

function formatShortDate(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return '—';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatMonthBucket(ts: number): { key: string; label: string; sortTs: number } {
  const d = new Date(ts);
  const year = d.getFullYear();
  const month = d.getMonth();
  const key = `${year}-${String(month + 1).padStart(2, '0')}`;
  const label = d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
  return { key, label, sortTs: new Date(year, month, 1).getTime() };
}

function getScoreBarColor(pct: number): string {
  if (pct >= 80) return '#10b981';
  if (pct >= 60) return '#2563eb';
  return '#f59e0b';
}

export const StudentAnalyticsPanel: React.FC<StudentAnalyticsPanelProps> = ({
  user,
  classrooms,
  homeworkTasks,
  darkMode = false,
  compact = false,
  onNavigateTab,
}) => {
  const [reportCard, setReportCard] = useState<ReportCardResponse | null>(null);
  const [exams, setExams] = useState<EduExamItem[]>([]);
  const [liveHomework, setLiveHomework] = useState<HomeworkAssignment[]>(homeworkTasks);
  const [loading, setLoading] = useState(true);
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  const [completionView, setCompletionView] = useState<CompletionView>('timeline');

  useEffect(() => {
    if (homeworkTasks.length > 0) {
      setLiveHomework(homeworkTasks);
    }
  }, [homeworkTasks]);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const [rcRes, examRes, hwRes] = await Promise.all([
        apiFetch<ReportCardResponse>(`/api/suite/report-card/${encodeURIComponent(user.id)}`).catch(
          () => null
        ),
        apiFetch<{ exams: EduExamItem[] }>('/api/edu/exams').catch(() => ({ exams: [] })),
        apiFetch<{ homework: HomeworkAssignment[] }>('/api/homework').catch(() => ({
          homework: homeworkTasks,
        })),
      ]);
      if (rcRes) setReportCard(rcRes);
      setExams(examRes?.exams || []);
      if (hwRes?.homework) setLiveHomework(hwRes.homework);
    } finally {
      setLoading(false);
    }
  }, [user.id, homeworkTasks]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const classroomById = useMemo(() => {
    const map = new Map<string, Classroom>();
    for (const c of classrooms) map.set(c.id, c);
    return map;
  }, [classrooms]);

  const rangeCutoff = useMemo(() => {
    if (timeRange === '30d') return Date.now() - 30 * 24 * 60 * 60 * 1000;
    if (timeRange === '90d') return Date.now() - 90 * 24 * 60 * 60 * 1000;
    return 0;
  }, [timeRange]);

  // Normalize all coursework items (homework + exams)
  const normalizedCoursework = useMemo(() => {
    const items: {
      id: string;
      title: string;
      subject: string;
      completed: boolean;
      graded: boolean;
      timestamp: number;
      kind: 'Homework' | 'Exam';
    }[] = [];

    for (const hw of liveHomework) {
      const cls = classroomById.get(hw.classroomId);
      const subject = (cls?.subject || hw.classTitle || 'General').trim();
      const ts = hw.dueDate || hw.createdAt || Date.now();
      const completed = Boolean(hw.mySubmission);
      const graded = hw.mySubmission?.status === 'graded' && hw.mySubmission.marks != null;
      items.push({
        id: `hw_${hw.id}`,
        title: hw.title,
        subject,
        completed,
        graded,
        timestamp: ts,
        kind: 'Homework',
      });
    }

    for (const ex of exams) {
      const cls = ex.classroomId ? classroomById.get(ex.classroomId) : undefined;
      const subject = (ex.subject || cls?.subject || 'General').trim();
      const ts = ex.mySubmission?.submittedAt || ex.createdAt || Date.now();
      const completed = Boolean(ex.mySubmission);
      const graded =
        ex.mySubmission?.status === 'graded' ||
        ex.mySubmission?.score != null ||
        ex.mySubmission?.awardedMarks != null;
      items.push({
        id: `ex_${ex.id}`,
        title: ex.title || 'Exam',
        subject,
        completed,
        graded,
        timestamp: ts,
        kind: 'Exam',
      });
    }

    return items;
  }, [liveHomework, exams, classroomById]);

  // Combine all chronological exam & graded homework scores
  const allScorePoints = useMemo<ScorePoint[]>(() => {
    const points: ScorePoint[] = [];
    const seenKeys = new Set<string>();

    // 1. Report card graded sheets (official exam scores)
    for (const sheet of reportCard?.gradedSheets || []) {
      if (!sheet.totalMarks || sheet.totalMarks <= 0) continue;
      const pct = Math.min(100, Math.max(0, Math.round((sheet.awardedMarks / sheet.totalMarks) * 100)));
      const key = `rc_${sheet.examTitle}_${sheet.createdAt}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      points.push({
        id: key,
        label: sheet.examTitle || 'Exam',
        shortDate: formatShortDate(sheet.createdAt),
        timestamp: sheet.createdAt || Date.now(),
        subject: (sheet.subject || 'General').trim(),
        percentage: pct,
        earned: sheet.awardedMarks,
        max: sheet.totalMarks,
        source: 'Exam',
      });
    }

    // 2. Online exams with scores (if not already present in gradedSheets)
    for (const ex of exams) {
      const sub = ex.mySubmission;
      if (!sub) continue;
      const earned = sub.awardedMarks ?? sub.score;
      const max = sub.totalMarks ?? ex.totalMarks;
      if (earned == null || !max || max <= 0) continue;
      const ts = sub.gradedAt || sub.submittedAt || ex.createdAt || Date.now();
      const title = ex.title || 'Exam';
      const duplicate = points.some(
        (p) => p.label.toLowerCase() === title.toLowerCase() && Math.abs(p.timestamp - ts) < 60_000
      );
      if (duplicate) continue;
      const cls = ex.classroomId ? classroomById.get(ex.classroomId) : undefined;
      const pct = Math.min(100, Math.max(0, Math.round((earned / max) * 100)));
      points.push({
        id: `ex_${ex.id}`,
        label: title,
        shortDate: formatShortDate(ts),
        timestamp: ts,
        subject: (ex.subject || cls?.subject || 'General').trim(),
        percentage: pct,
        earned,
        max,
        source: 'Exam',
      });
    }

    // 3. Graded homework assignments
    for (const hw of liveHomework) {
      const sub = hw.mySubmission;
      if (!sub || sub.status !== 'graded' || sub.marks == null || !hw.maxMarks || hw.maxMarks <= 0) {
        continue;
      }
      const cls = classroomById.get(hw.classroomId);
      const ts = sub.gradedAt || sub.submittedAt || hw.dueDate || hw.createdAt || Date.now();
      const pct = Math.min(100, Math.max(0, Math.round((sub.marks / hw.maxMarks) * 100)));
      points.push({
        id: `hw_${hw.id}`,
        label: hw.title,
        shortDate: formatShortDate(ts),
        timestamp: ts,
        subject: (cls?.subject || hw.classTitle || 'General').trim(),
        percentage: pct,
        earned: sub.marks,
        max: hw.maxMarks,
        source: 'Homework',
      });
    }

    return points.sort((a, b) => a.timestamp - b.timestamp);
  }, [reportCard, exams, liveHomework, classroomById]);

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const c of classrooms) if (c.subject) set.add(c.subject.trim());
    for (const item of normalizedCoursework) if (item.subject) set.add(item.subject);
    for (const p of allScorePoints) if (p.subject) set.add(p.subject);
    for (const s of reportCard?.subjects || []) if (s.subject) set.add(s.subject.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [classrooms, normalizedCoursework, allScorePoints, reportCard]);

  const filteredCoursework = useMemo(() => {
    return normalizedCoursework.filter((item) => {
      if (selectedSubject !== 'all' && item.subject !== selectedSubject) return false;
      if (rangeCutoff > 0 && item.timestamp < rangeCutoff) return false;
      return true;
    });
  }, [normalizedCoursework, selectedSubject, rangeCutoff]);

  const filteredScores = useMemo(() => {
    return allScorePoints.filter((p) => {
      if (selectedSubject !== 'all' && p.subject !== selectedSubject) return false;
      if (rangeCutoff > 0 && p.timestamp < rangeCutoff) return false;
      return true;
    });
  }, [allScorePoints, selectedSubject, rangeCutoff]);

  // Summary metrics
  const totalCoursework = filteredCoursework.length;
  const completedCoursework = filteredCoursework.filter((c) => c.completed).length;
  const completionRate =
    totalCoursework > 0 ? Math.round((completedCoursework / totalCoursework) * 100) : null;

  const avgScore = useMemo(() => {
    if (filteredScores.length > 0) {
      const sum = filteredScores.reduce((acc, s) => acc + s.percentage, 0);
      return Math.round(sum / filteredScores.length);
    }
    if (selectedSubject === 'all' && reportCard?.overall?.percentage != null) {
      return Math.round(reportCard.overall.percentage);
    }
    return null;
  }, [filteredScores, selectedSubject, reportCard]);

  const scoreDelta = useMemo(() => {
    if (filteredScores.length < 2) return null;
    const mid = Math.floor(filteredScores.length / 2);
    const earlier = filteredScores.slice(0, mid);
    const recent = filteredScores.slice(mid);
    const earlierAvg = earlier.reduce((s, x) => s + x.percentage, 0) / earlier.length;
    const recentAvg = recent.reduce((s, x) => s + x.percentage, 0) / recent.length;
    return Math.round(recentAvg - earlierAvg);
  }, [filteredScores]);

  // Coursework completion timeline (grouped by month)
  const completionTimelineData = useMemo(() => {
    const buckets = new Map<
      string,
      { label: string; sortTs: number; completed: number; pending: number }
    >();
    for (const item of filteredCoursework) {
      const b = formatMonthBucket(item.timestamp);
      const existing = buckets.get(b.key) || {
        label: b.label,
        sortTs: b.sortTs,
        completed: 0,
        pending: 0,
      };
      if (item.completed) existing.completed += 1;
      else existing.pending += 1;
      buckets.set(b.key, existing);
    }
    return Array.from(buckets.values())
      .sort((a, b) => a.sortTs - b.sortTs)
      .map((b) => {
        const total = b.completed + b.pending;
        return {
          label: b.label,
          completed: b.completed,
          pending: b.pending,
          completionRate: total > 0 ? Math.round((b.completed / total) * 100) : 0,
        };
      });
  }, [filteredCoursework]);

  // Coursework completion by subject
  const completionBySubjectData = useMemo(() => {
    const map = new Map<string, { label: string; completed: number; pending: number }>();
    for (const item of filteredCoursework) {
      const existing = map.get(item.subject) || {
        label: item.subject,
        completed: 0,
        pending: 0,
      };
      if (item.completed) existing.completed += 1;
      else existing.pending += 1;
      map.set(item.subject, existing);
    }
    return Array.from(map.values())
      .map((row) => {
        const total = row.completed + row.pending;
        return {
          ...row,
          completionRate: total > 0 ? Math.round((row.completed / total) * 100) : 0,
        };
      })
      .sort((a, b) => b.completionRate - a.completionRate);
  }, [filteredCoursework]);

  // Subject mastery scores
  const subjectScoreData = useMemo(() => {
    const map = new Map<string, { subject: string; earned: number; max: number; count: number }>();
    for (const p of filteredScores) {
      const existing = map.get(p.subject) || { subject: p.subject, earned: 0, max: 0, count: 0 };
      existing.earned += p.earned;
      existing.max += p.max;
      existing.count += 1;
      map.set(p.subject, existing);
    }
    if (map.size === 0 && selectedSubject === 'all' && reportCard?.subjects?.length) {
      return reportCard.subjects.map((s) => ({
        subject: s.subject,
        percentage: Math.round(s.percentage),
        assessments: s.assessments,
        grade: s.grade,
      }));
    }
    return Array.from(map.values())
      .map((row) => ({
        subject: row.subject,
        percentage: row.max > 0 ? Math.round((row.earned / row.max) * 100) : 0,
        assessments: row.count,
        grade:
          row.max > 0 && row.earned / row.max >= 0.85
            ? 'A+'
            : row.max > 0 && row.earned / row.max >= 0.7
              ? 'A'
              : row.max > 0 && row.earned / row.max >= 0.55
                ? 'B'
                : 'C',
      }))
      .sort((a, b) => b.percentage - a.percentage);
  }, [filteredScores, selectedSubject, reportCard]);

  const gridStroke = darkMode ? '#1e293b' : '#e2e8f0';
  const axisTickColor = darkMode ? '#94a3b8' : '#64748b';
  const tooltipStyle = {
    backgroundColor: darkMode ? '#0f172a' : '#ffffff',
    borderColor: darkMode ? '#334155' : '#e2e8f0',
    borderRadius: '12px',
    color: darkMode ? '#f8fafc' : '#0f172a',
    fontSize: '12px',
    boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.12)',
  };

  // Compact Overview Widget for Student "My Classrooms" Home Tab
  if (compact) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <BarChart3 className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Learning Progress &amp; Score Trends
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Coursework completion &amp; exam performance at a glance
              </p>
            </div>
          </div>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="compact-btn inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
            >
              <span>Full Analytics</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="keep-grid-cols mt-3.5 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Coursework</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {loading ? '—' : completionRate != null ? `${completionRate}%` : '—'}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
              {completedCoursework}/{totalCoursework} done
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Avg Score</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {loading ? '—' : avgScore != null ? `${avgScore}%` : '—'}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredScores.length} graded
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Attendance</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
              {loading
                ? '—'
                : reportCard?.attendance?.percentage != null
                  ? `${Math.round(reportCard.attendance.percentage)}%`
                  : '—'}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
              {reportCard?.attendance?.presentSessions ?? 0}/{reportCard?.attendance?.totalSessions ?? 0} sessions
            </p>
          </div>
        </div>

        {filteredScores.length >= 2 && (
          <div className="mt-3.5 h-32 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={filteredScores} margin={{ top: 6, right: 8, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="studentCompactScoreGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="shortDate"
                  tick={{ fontSize: 10, fill: axisTickColor }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 10, fill: axisTickColor }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: unknown) => [`${value}%`, 'Score']}
                />
                <Area
                  type="monotone"
                  dataKey="percentage"
                  stroke="#2563eb"
                  strokeWidth={2}
                  fill="url(#studentCompactScoreGrad)"
                  dot={{ r: 3, fill: '#2563eb' }}
                  activeDot={{ r: 5 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Filters */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
            Student Performance &amp; Coursework Analytics
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Track coursework completion rates, exam &amp; assignment scores over time, and subject mastery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800">
            <Filter className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              aria-label="Filter analytics by subject"
              className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none dark:text-slate-200"
            >
              <option value="all">All Subjects</option>
              {availableSubjects.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>

          <div
            role="group"
            aria-label="Time range"
            className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800"
          >
            {(
              [
                { id: 'all', label: 'All Time' },
                { id: '90d', label: '90 Days' },
                { id: '30d', label: '30 Days' },
              ] as { id: TimeRange; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTimeRange(opt.id)}
                className={`compact-btn rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  timeRange === opt.id
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadAnalytics}
            disabled={loading}
            className="compact-btn inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Metric Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Coursework Completion
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {loading ? '—' : completionRate != null ? `${completionRate}%` : '0%'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {completedCoursework} of {totalCoursework} tasks submitted
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Average Score
            </span>
            <GraduationCap className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {loading ? '—' : avgScore != null ? `${avgScore}%` : '—'}
            </p>
            {scoreDelta !== null && scoreDelta !== 0 && (
              <span
                className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                  scoreDelta > 0
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {scoreDelta > 0 ? (
                  <TrendingUp className="h-3 w-3" />
                ) : (
                  <TrendingDown className="h-3 w-3" />
                )}
                {scoreDelta > 0 ? `+${scoreDelta}%` : `${scoreDelta}%`}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {reportCard?.overall?.grade && selectedSubject === 'all'
              ? `Overall Grade: ${reportCard.overall.grade}`
              : `${filteredScores.length} evaluated assessment${filteredScores.length === 1 ? '' : 's'}`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Graded Exams &amp; Tasks
            </span>
            <Award className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {loading ? '—' : filteredScores.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {filteredScores.filter((s) => s.source === 'Exam').length} exams ·{' '}
            {filteredScores.filter((s) => s.source === 'Homework').length} homework
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Attendance Rate
            </span>
            <CalendarCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {loading
              ? '—'
              : reportCard?.attendance?.percentage != null
                ? `${Math.round(reportCard.attendance.percentage)}%`
                : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {reportCard?.attendance?.presentSessions ?? 0} of{' '}
            {reportCard?.attendance?.totalSessions ?? 0} sessions present
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          Loading your coursework and exam analytics...
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Chart 1: Exam & Assignment Scores Over Time */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Exam &amp; Graded Score Trend Over Time
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Chronological percentage scores across exams and graded homework
                </p>
              </div>
              {avgScore != null && (
                <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  Avg {avgScore}%
                </span>
              )}
            </div>

            {filteredScores.length === 0 ? (
              <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center dark:border-slate-800">
                <GraduationCap className="h-7 w-7 text-slate-400" />
                <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  No graded exams or homework scores yet
                </p>
                <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
                  As soon as your teacher grades an exam or homework assignment, your score curve will appear here automatically.
                </p>
                {onNavigateTab && (
                  <div className="mt-3 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigateTab('notes_exams')}
                      className="compact-btn rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
                    >
                      Open Notes &amp; Exams
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('homework')}
                      className="compact-btn rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      View Homework
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={filteredScores}
                    margin={{ top: 10, right: 12, left: -16, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient id="examScoreGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563eb" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="shortDate"
                      tick={{ fontSize: 11, fill: axisTickColor }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11, fill: axisTickColor }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const point = payload[0].payload as ScorePoint;
                        return (
                          <div
                            style={tooltipStyle}
                            className="border p-2.5 text-xs"
                          >
                            <p className="font-semibold">{point.label}</p>
                            <p className="mt-0.5 text-[11px] opacity-75">
                              {point.subject} · {point.source} · {point.shortDate}
                            </p>
                            <p className="mt-1 font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                              {point.percentage}% ({point.earned}/{point.max})
                            </p>
                          </div>
                        );
                      }}
                    />
                    {avgScore != null && (
                      <ReferenceLine
                        y={avgScore}
                        stroke="#10b981"
                        strokeDasharray="4 4"
                        label={{
                          value: `Avg ${avgScore}%`,
                          position: 'insideTopRight',
                          fill: '#10b981',
                          fontSize: 10,
                        }}
                      />
                    )}
                    <Area
                      type="monotone"
                      dataKey="percentage"
                      name="Score %"
                      stroke="#2563eb"
                      strokeWidth={2.5}
                      fill="url(#examScoreGradient)"
                      dot={{ r: 4, fill: '#2563eb', strokeWidth: 2, stroke: darkMode ? '#0f172a' : '#ffffff' }}
                      activeDot={{ r: 6 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Chart 2: Coursework Completion Rates (Timeline vs By Subject) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Coursework Completion Rate
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Completed vs pending homework and exams
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setCompletionView('timeline')}
                  className={`compact-btn rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    completionView === 'timeline'
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Over Time
                </button>
                <button
                  type="button"
                  onClick={() => setCompletionView('subject')}
                  className={`compact-btn rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    completionView === 'subject'
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  By Subject
                </button>
              </div>
            </div>

            {filteredCoursework.length === 0 ? (
              <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center dark:border-slate-800">
                <BookOpen className="h-7 w-7 text-slate-400" />
                <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  No coursework assigned yet
                </p>
                <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
                  Once teachers publish homework or exams for your classrooms, your monthly and subject completion rates will be tracked here.
                </p>
              </div>
            ) : (
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={
                      completionView === 'timeline'
                        ? completionTimelineData
                        : completionBySubjectData
                    }
                    margin={{ top: 10, right: 12, left: -16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: axisTickColor }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="count"
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: axisTickColor }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="rate"
                      orientation="right"
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11, fill: axisTickColor }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      yAxisId="count"
                      dataKey="completed"
                      name="Completed"
                      stackId="cw"
                      fill="#10b981"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={32}
                    />
                    <Bar
                      yAxisId="count"
                      dataKey="pending"
                      name="Pending"
                      stackId="cw"
                      fill={darkMode ? '#475569' : '#cbd5e1'}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={32}
                    />
                    <Line
                      yAxisId="rate"
                      type="monotone"
                      dataKey="completionRate"
                      name="Completion %"
                      stroke="#2563eb"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: '#2563eb' }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Chart 3: Subject Mastery Comparison */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Subject Mastery Breakdown
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Average exam &amp; homework percentage by subject (Emerald ≥80%, Blue 60–79%, Amber &lt;60%)
                </p>
              </div>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('report_cards')}
                  className="compact-btn inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  Open Full Report Card
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {subjectScoreData.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                Complete and receive grades on at least one assignment or exam to unlock your subject mastery comparison chart.
              </div>
            ) : (
              <div className="mt-4 h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={subjectScoreData}
                    margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="subject"
                      tick={{ fontSize: 11, fill: axisTickColor }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11, fill: axisTickColor }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value: unknown, _name: unknown, props: any) => [
                        `${value}% (${props?.payload?.assessments ?? 0} assessments · Grade ${props?.payload?.grade ?? '—'})`,
                        'Average Score',
                      ]}
                    />
                    <Bar dataKey="percentage" name="Subject Avg %" radius={[8, 8, 0, 0]} maxBarSize={44}>
                      {subjectScoreData.map((entry) => (
                        <Cell key={entry.subject} fill={getScoreBarColor(entry.percentage)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {((reportCard?.strengths && reportCard.strengths.length > 0) ||
              (reportCard?.focusAreas && reportCard.focusAreas.length > 0)) && (
              <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 dark:border-slate-800">
                {reportCard.strengths && reportCard.strengths.length > 0 && (
                  <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/30">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      Top Strengths
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs text-emerald-900 dark:text-emerald-100">
                      {reportCard.strengths.slice(0, 3).map((s, idx) => (
                        <li key={idx}>• {s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {reportCard.focusAreas && reportCard.focusAreas.length > 0 && (
                  <div className="rounded-xl bg-amber-50/70 p-3 dark:bg-amber-950/30">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                      Recommended Focus Areas
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs text-amber-900 dark:text-amber-100">
                      {reportCard.focusAreas.slice(0, 3).map((f, idx) => (
                        <li key={idx}>• {f}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
