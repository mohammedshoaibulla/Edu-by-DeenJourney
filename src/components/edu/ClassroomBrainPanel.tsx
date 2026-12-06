import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BookOpen,
  Brain,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  HelpCircle,
  Loader2,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { AuthUser, Classroom } from '../../types';

interface ClassroomBrainPanelProps {
  user: AuthUser;
  classrooms: Classroom[];
  mode?: 'teacher' | 'institute' | 'student' | 'parent';
  onOpenClassroom?: (cls: Classroom) => void;
}

interface BrainReport {
  id: string;
  classroomId: string;
  classTitle: string;
  subject: string;
  summary: string;
  topicsCovered: string[];
  importantConcepts: string[];
  questionsSolved: string[];
  homeworkRecommendations: string[];
  suggestedRevisionTopics: string[];
  learningObjectives: string[];
  needsExplanation: string[];
  nextActivities: {
    id: string;
    step: string;
    rationale: string;
    activityType: string;
  }[];
  acceptedActivities: string[];
  evidenceSummary: string;
  createdAt: number;
}

interface UnderstandingReport {
  student: { id: string; name: string; email: string };
  confidence: 'Insufficient Evidence' | 'Low' | 'Medium' | 'High';
  evidenceCount: number;
  evidenceExplanation: string;
  participationRate: number | null;
  overallAveragePct: number | null;
  topicsUnderstood: { topic: string; averagePct: number; assessmentCount: number; sources: string[] }[];
  topicsRequiringImprovement: { topic: string; averagePct: number; assessmentCount: number; sources: string[] }[];
  strongSubjects: { subject: string; averagePct: number; assessmentCount: number; sources: string[] }[];
  weakSubjects: { subject: string; averagePct: number; assessmentCount: number; sources: string[] }[];
  openDoubtTopics: string[];
  recommendedPractice: string[];
  assessmentsUsed: { type: string; title: string; subject: string; scorePct: number; date: number }[];
}

function confidenceBadgeClass(conf: UnderstandingReport['confidence']) {
  if (conf === 'High') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (conf === 'Medium') return 'bg-blue-50 text-blue-700 border-blue-200';
  if (conf === 'Low') return 'bg-amber-50 text-amber-700 border-amber-200';
  return 'bg-slate-100 text-slate-600 border-slate-200';
}

export const ClassroomBrainPanel: React.FC<ClassroomBrainPanelProps> = ({
  classrooms,
  mode = 'teacher',
  onOpenClassroom,
}) => {
  const isSingleStudentView = mode === 'student' || mode === 'parent';

  const [subTab, setSubTab] = useState<'overview' | 'reports' | 'understanding'>(
    isSingleStudentView ? 'understanding' : 'overview'
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Dashboard & Brain Reports
  const [dashboard, setDashboard] = useState<any>(null);
  const [selectedClassroomId, setSelectedClassroomId] = useState(classrooms[0]?.id || '');
  const [teacherNotes, setTeacherNotes] = useState('');
  const [generatingReport, setGeneratingReport] = useState(false);

  // Understanding Detector
  const [myUnderstanding, setMyUnderstanding] = useState<UnderstandingReport | null>(null);
  const [classUnderstanding, setClassUnderstanding] = useState<{
    classTitle: string;
    totalStudents: number;
    assessedStudents: number;
    classroomWeakTopics: { topic: string; strugglingStudents: number }[];
    studentReports: UnderstandingReport[];
  } | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [loadingUnderstanding, setLoadingUnderstanding] = useState(false);

  useEffect(() => {
    if (!selectedClassroomId && classrooms.length > 0) {
      setSelectedClassroomId(classrooms[0].id);
    }
  }, [classrooms, selectedClassroomId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isSingleStudentView) {
        const res = await apiFetch<{ report: UnderstandingReport }>('/api/edu/understanding/me');
        setMyUnderstanding(res.report);
      } else {
        const dash = await apiFetch<any>('/api/edu/brain/dashboard');
        setDashboard(dash);
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load Classroom Brain data.');
    } finally {
      setLoading(false);
    }
  }, [isSingleStudentView]);

  const loadClassroomUnderstanding = useCallback(async (cid: string) => {
    if (!cid || isSingleStudentView) return;
    setLoadingUnderstanding(true);
    try {
      const res = await apiFetch<any>(`/api/edu/understanding/classroom/${encodeURIComponent(cid)}`);
      setClassUnderstanding(res);
      if (res.studentReports?.length > 0) {
        setSelectedStudentId((prev) =>
          res.studentReports.some((r: any) => r.student.id === prev) ? prev : res.studentReports[0].student.id
        );
      } else {
        setSelectedStudentId('');
      }
    } catch (e: any) {
      setError(e?.message || 'Could not load student understanding analytics.');
    } finally {
      setLoadingUnderstanding(false);
    }
  }, [isSingleStudentView]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!isSingleStudentView && subTab === 'understanding' && selectedClassroomId) {
      loadClassroomUnderstanding(selectedClassroomId);
    }
  }, [isSingleStudentView, subTab, selectedClassroomId, loadClassroomUnderstanding]);

  const handleGenerateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassroomId) return;
    setGeneratingReport(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/edu/brain/reports/generate', {
        method: 'POST',
        body: JSON.stringify({ classroomId: selectedClassroomId, teacherNotes }),
      });
      setTeacherNotes('');
      setNotice('Classroom Brain report generated from actual classroom activity.');
      setSubTab('reports');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not generate report.');
    } finally {
      setGeneratingReport(false);
    }
  };

  const handleToggleRecommendation = async (
    reportId: string,
    activityId: string,
    currentlyAccepted: boolean
  ) => {
    try {
      const res = await apiFetch<{ acceptedActivities: string[] }>(
        `/api/edu/brain/reports/${encodeURIComponent(reportId)}/recommendations`,
        {
          method: 'PATCH',
          body: JSON.stringify({ activityId, accepted: !currentlyAccepted }),
        }
      );
      setDashboard((prev: any) => {
        if (!prev) return prev;
        return {
          ...prev,
          reports: (prev.reports || []).map((r: BrainReport) =>
            r.id === reportId ? { ...r, acceptedActivities: res.acceptedActivities } : r
          ),
        };
      });
    } catch (err: any) {
      setError(err?.message || 'Could not update recommendation status.');
    }
  };

  const renderUnderstandingCard = (rep: UnderstandingReport) => (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{rep.student.name}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{rep.evidenceExplanation}</p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-3 py-1 rounded-lg border text-xs font-semibold ${confidenceBadgeClass(
                rep.confidence
              )}`}
            >
              Confidence: {rep.confidence} ({rep.evidenceCount} assessment
              {rep.evidenceCount === 1 ? '' : 's'})
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
            <p className="text-xs text-slate-500">Overall Average</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {rep.overallAveragePct !== null ? `${rep.overallAveragePct}%` : 'No data'}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
            <p className="text-xs text-slate-500">Participation / Attendance</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {rep.participationRate !== null ? `${rep.participationRate}%` : 'No data'}
            </p>
          </div>
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3">
            <p className="text-xs text-emerald-700">Topics Understood</p>
            <p className="text-xl font-bold text-emerald-900 mt-1">{rep.topicsUnderstood.length}</p>
          </div>
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-3">
            <p className="text-xs text-amber-700">Needs Improvement</p>
            <p className="text-xl font-bold text-amber-900 mt-1">
              {rep.topicsRequiringImprovement.length}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h4 className="font-semibold text-slate-900 flex items-center gap-2 mb-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Topics Understood &amp; Strong Subjects
          </h4>
          {rep.topicsUnderstood.length === 0 && rep.strongSubjects.length === 0 ? (
            <p className="text-sm text-slate-500">
              No topics above 75% mastery recorded yet. Complete graded assessments to build evidence.
            </p>
          ) : (
            <div className="space-y-2.5">
              {rep.strongSubjects.map((s) => (
                <div
                  key={s.subject}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200"
                >
                  <div>
                    <p className="text-sm font-semibold text-emerald-900">{s.subject}</p>
                    <p className="text-xs text-emerald-700">{s.sources.slice(0, 2).join(' · ')}</p>
                  </div>
                  <span className="text-sm font-bold text-emerald-800">{s.averagePct}%</span>
                </div>
              ))}
              {rep.topicsUnderstood.map((t) => (
                <div
                  key={t.topic}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{t.topic}</p>
                    <p className="text-xs text-slate-500">{t.sources.join(' · ')}</p>
                  </div>
                  <span className="text-sm font-semibold text-emerald-700">{t.averagePct}%</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h4 className="font-semibold text-slate-900 flex items-center gap-2 mb-3">
            <Target className="w-4 h-4 text-amber-600" />
            Topics Requiring Improvement &amp; Weak Subjects
          </h4>
          {rep.topicsRequiringImprovement.length === 0 && rep.weakSubjects.length === 0 ? (
            <p className="text-sm text-slate-500">
              {rep.evidenceCount === 0
                ? 'Insufficient assessment evidence to flag weak areas yet.'
                : 'No weak topics detected across current assessments.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {rep.weakSubjects.map((s) => (
                <div
                  key={s.subject}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-amber-50/70 border border-amber-200"
                >
                  <div>
                    <p className="text-sm font-semibold text-amber-900">{s.subject}</p>
                    <p className="text-xs text-amber-700">{s.sources.slice(0, 2).join(' · ')}</p>
                  </div>
                  <span className="text-sm font-bold text-amber-800">{s.averagePct}%</span>
                </div>
              ))}
              {rep.topicsRequiringImprovement.map((t) => (
                <div
                  key={t.topic}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{t.topic}</p>
                    <p className="text-xs text-slate-500">{t.sources.join(' · ')}</p>
                  </div>
                  <span className="text-sm font-semibold text-amber-700">{t.averagePct}%</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h4 className="font-semibold text-slate-900 mb-3">Recommended Practice</h4>
          <ul className="space-y-2 text-sm text-slate-700">
            {rep.recommendedPractice.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600 mt-2 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          {rep.openDoubtTopics.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Open Question Topics (Self-Reported Doubts)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {rep.openDoubtTopics.map((tag) => (
                  <span
                    key={tag}
                    className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h4 className="font-semibold text-slate-900 mb-3">Supporting Assessments Used</h4>
          {rep.assessmentsUsed.length === 0 ? (
            <p className="text-sm text-slate-500">No graded assessments recorded yet.</p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {rep.assessmentsUsed.map((a, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <div>
                    <span className="font-semibold text-slate-800">{a.title}</span>
                    <span className="text-slate-500 ml-2">
                      {a.type} · {a.subject}
                    </span>
                  </div>
                  <span className="font-bold text-slate-900">{a.scorePct}%</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-500 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        <span className="text-sm font-medium">Loading Classroom Brain...</span>
      </div>
    );
  }

  if (isSingleStudentView) {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {mode === 'parent' ? 'Child Understanding Report' : 'My Learning & Understanding Report'}
            </h2>
            <p className="text-sm text-slate-500">
              Evidence-backed topic mastery computed strictly from graded homework, exams, quizzes, and attendance.
            </p>
          </div>
          <button
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {myUnderstanding && renderUnderstandingCard(myUnderstanding)}
      </div>
    );
  }

  const metrics = dashboard?.metrics || {};
  const reports: BrainReport[] = dashboard?.reports || [];
  const selectedStudentReport =
    classUnderstanding?.studentReports.find((r) => r.student.id === selectedStudentId) || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Brain className="w-5 h-5 text-blue-600" />
            {mode === 'institute' ? 'Institute Academic AI Monitoring' : 'Classroom Brain AI Dashboard'}
          </h2>
          <p className="text-sm text-slate-500">
            Grounded post-class intelligence, evidence-backed student understanding, and teacher-controlled next steps.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            {(['overview', 'reports', 'understanding'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setSubTab(t)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  subTab === t ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'overview'
                  ? 'AI Dashboard'
                  : t === 'reports'
                    ? `Brain Reports (${reports.length})`
                    : 'Student Understanding'}
              </button>
            ))}
          </div>
          <button
            onClick={loadData}
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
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

      {subTab === 'overview' && (
        <div className="space-y-6">
          {/* 13. AI Classroom Dashboard Metric Strip */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {[
              { label: "Today's Classes", value: metrics.todaysClassesCount || 0, icon: Calendar },
              { label: 'Upcoming Classes', value: metrics.upcomingClassesCount || 0, icon: BookOpen },
              { label: 'Present Today', value: metrics.studentsPresentToday || 0, icon: UserCheck },
              { label: 'Pending Homework', value: metrics.pendingHomeworkCount || 0, icon: ClipboardCheck },
              { label: 'HW Submissions', value: metrics.homeworkSubmissionsCount || 0, icon: TrendingUp },
              { label: 'Unanswered Doubts', value: metrics.unansweredDoubtsCount || 0, icon: HelpCircle },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div key={stat.label} className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-medium">{stat.label}</span>
                    <Icon className="w-4 h-4 text-blue-600" />
                  </div>
                  <p className="text-2xl font-bold text-slate-900 mt-2">{stat.value}</p>
                </div>
              );
            })}
          </div>

          {/* Generate Post-Class Classroom Brain Report */}
          <form
            onSubmit={handleGenerateReport}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  Generate Classroom Brain Report &amp; Next-Activity Plan
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Reads actual whiteboard content, solved questions, homework submissions, exams, and anonymous doubts — never invents lesson content.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Classroom</label>
                <select
                  value={selectedClassroomId}
                  onChange={(e) => setSelectedClassroomId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  required
                >
                  <option value="">Select classroom...</option>
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.subject})
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Optional Teacher Session Notes (supplementing board evidence)
                </label>
                <input
                  type="text"
                  value={teacherNotes}
                  onChange={(e) => setTeacherNotes(e.target.value)}
                  placeholder="e.g., Covered quadratic formula discriminant cases; students struggled with sign errors"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={generatingReport || !selectedClassroomId}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {generatingReport ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Analyzing Actual Classroom Data...
                  </>
                ) : (
                  <>
                    <Brain className="w-4 h-4" /> Generate Post-Class Report
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Today's & Upcoming Classes */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-semibold text-slate-900 mb-3">Active &amp; Scheduled Classes</h3>
              {(dashboard?.todaysClasses || []).length === 0 ? (
                <p className="text-sm text-slate-500">No active or scheduled classes for today.</p>
              ) : (
                <div className="space-y-2.5">
                  {dashboard.todaysClasses.map((c: any) => {
                    const fullCls = classrooms.find((cl) => cl.id === c.id);
                    return (
                      <div
                        key={c.id}
                        className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{c.title}</p>
                          <p className="text-xs text-slate-500">
                            {c.subject} · Code {c.roomCode}
                          </p>
                        </div>
                        {fullCls && onOpenClassroom && (
                          <button
                            onClick={() => onOpenClassroom(fullCls)}
                            className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                          >
                            Open Studio
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Suggested Revision Topics */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-semibold text-slate-900 mb-3">Suggested Revision Topics</h3>
              {(dashboard?.revisionTopics || []).length === 0 ? (
                <p className="text-sm text-slate-500">
                  Generate a Classroom Brain report after class to track topics that need revision.
                </p>
              ) : (
                <ul className="space-y-2">
                  {dashboard.revisionTopics.map((topic: string, idx: number) => (
                    <li
                      key={idx}
                      className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900 font-medium"
                    >
                      {topic}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Recent Classroom Activities */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-semibold text-slate-900 flex items-center gap-2 mb-3">
                <Activity className="w-4 h-4 text-blue-600" />
                Recent Activities
              </h3>
              {(dashboard?.recentActivities || []).length === 0 ? (
                <p className="text-sm text-slate-500">No recent homework submissions or doubts yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {dashboard.recentActivities.map((act: any) => (
                    <div key={act.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-xs font-semibold text-slate-900">{act.title}</p>
                      <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{act.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'reports' && (
        <div className="space-y-5">
          {reports.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
              <Brain className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800">No Classroom Brain reports yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Go to the AI Dashboard tab to generate a post-class report from your classroom’s recorded whiteboard &amp; homework activity.
              </p>
            </div>
          ) : (
            reports.map((rep) => (
              <div key={rep.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">
                      {rep.classTitle} — Post-Class Intelligence Report
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {rep.subject} · {new Date(rep.createdAt).toLocaleString()}
                    </p>
                    <p className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-md px-2.5 py-1 mt-2 inline-block">
                      Grounded Evidence: {rep.evidenceSummary}
                    </p>
                  </div>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed">{rep.summary}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[
                    { title: 'Topics Covered', items: rep.topicsCovered },
                    { title: 'Important Concepts', items: rep.importantConcepts },
                    { title: 'Questions Solved', items: rep.questionsSolved },
                    { title: 'Learning Objectives Achieved', items: rep.learningObjectives },
                    { title: 'Topics Requiring Extra Explanation', items: rep.needsExplanation },
                    { title: 'Homework & Revision Recommendations', items: [...rep.homeworkRecommendations, ...rep.suggestedRevisionTopics] },
                  ].map((sec) => (
                    <div key={sec.title} className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                        {sec.title}
                      </h4>
                      {sec.items.length === 0 ? (
                        <p className="text-xs text-slate-400">None recorded in this session.</p>
                      ) : (
                        <ul className="space-y-1.5 text-xs text-slate-700">
                          {sec.items.map((it, i) => (
                            <li key={i} className="flex items-start gap-1.5">
                              <span className="text-blue-600 font-bold">•</span>
                              <span>{it}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>

                {/* 14. AI Recommendation Engine — Teacher Controlled */}
                {rep.nextActivities.length > 0 && (
                  <div className="border-t border-slate-200 pt-4">
                    <h4 className="text-sm font-bold text-slate-900 mb-1">
                      AI Recommendation Engine — Suggested Next Teaching Sequence
                    </h4>
                    <p className="text-xs text-slate-500 mb-3">
                      You are always in control. Accept steps you want to include in your next class plan or leave them dismissed.
                    </p>
                    <div className="space-y-2">
                      {rep.nextActivities.map((act, idx) => {
                        const accepted = rep.acceptedActivities.includes(act.id);
                        return (
                          <div
                            key={act.id}
                            className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border transition-colors ${
                              accepted
                                ? 'bg-emerald-50/70 border-emerald-200'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <div className="flex-1 min-w-[220px]">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-500">Step {idx + 1}</span>
                                <span className="text-xs font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {act.activityType.replace('_', ' ')}
                                </span>
                                <span className="text-sm font-semibold text-slate-900">{act.step}</span>
                              </div>
                              <p className="text-xs text-slate-600 mt-1">{act.rationale}</p>
                            </div>
                            <button
                              onClick={() => handleToggleRecommendation(rep.id, act.id, accepted)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                accepted
                                  ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              {accepted ? 'Accepted ✓' : 'Accept Step'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'understanding' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Users className="w-5 h-5 text-blue-600" />
              <div>
                <p className="text-sm font-bold text-slate-900">Student Understanding Detector</p>
                <p className="text-xs text-slate-500">
                  Classroom-level weak topics &amp; individual evidence-backed mastery reports.
                </p>
              </div>
            </div>
            <select
              value={selectedClassroomId}
              onChange={(e) => setSelectedClassroomId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white min-w-[220px]"
            >
              {classrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.subject})
                </option>
              ))}
            </select>
          </div>

          {loadingUnderstanding ? (
            <div className="flex items-center justify-center py-12 text-slate-500 gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <span className="text-sm">Calculating evidence-based understanding...</span>
            </div>
          ) : !classUnderstanding ? (
            <p className="text-sm text-slate-500">Select a classroom to view understanding analytics.</p>
          ) : (
            <div className="space-y-5">
              {/* Classroom-level Summary */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h3 className="font-bold text-slate-900">
                      {classUnderstanding.classTitle} — Classroom-Level Report
                    </h3>
                    <p className="text-xs text-slate-500">
                      {classUnderstanding.assessedStudents} of {classUnderstanding.totalStudents} enrolled students have graded assessment evidence.
                    </p>
                  </div>
                </div>
                {classUnderstanding.classroomWeakTopics.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No recurring class-wide weak topics detected yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {classUnderstanding.classroomWeakTopics.map((wt) => (
                      <div
                        key={wt.topic}
                        className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900"
                      >
                        {wt.topic} — {wt.strugglingStudents} student
                        {wt.strugglingStudents === 1 ? '' : 's'} below 75%
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Individual Student Selector & Report */}
              {classUnderstanding.studentReports.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                  No students enrolled in this classroom yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
                  <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5 h-fit">
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-wider px-2 py-1">
                      Students ({classUnderstanding.studentReports.length})
                    </p>
                    {classUnderstanding.studentReports.map((sr) => (
                      <button
                        key={sr.student.id}
                        onClick={() => setSelectedStudentId(sr.student.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors ${
                          selectedStudentId === sr.student.id
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-800 border-transparent hover:bg-slate-50'
                        }`}
                      >
                        <p className="text-sm font-semibold truncate">{sr.student.name}</p>
                        <p
                          className={`text-xs mt-0.5 ${
                            selectedStudentId === sr.student.id ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {sr.overallAveragePct !== null ? `${sr.overallAveragePct}% avg` : 'No grades yet'} ·{' '}
                          {sr.confidence}
                        </p>
                      </button>
                    ))}
                  </div>

                  <div className="lg:col-span-3">
                    {selectedStudentReport && renderUnderstandingCard(selectedStudentReport)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
