import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Brain,
  CalendarCheck,
  CheckCircle2,
  Compass,
  FileBarChart2,
  Globe,
  LogOut,
  Mail,
  MessageCircle,
  Moon,
  Printer,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Video,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { BrandLogo } from './BrandLogo';
import { PrivacyPolicyModal } from './edu/PrivacyPolicyView';
import { ClassroomBrainPanel } from './edu/ClassroomBrainPanel';
import { ParentConnectMessages } from './edu/ParentConnectMessages';
import { ReportCardsCertificatesPanel } from './edu/ReportCardsCertificatesPanel';
import { FeeManagementPanel } from './edu/FeeManagementPanel';
import { ParentAlertsPanel } from './edu/ParentAlertsPanel';
import {
  DashboardSearchBar,
  matchesSearchQuery,
  type DashboardSearchItem,
} from './edu/DashboardSearchBar';
import { EmptyStateIllustration } from './edu/EmptyStateIllustration';
import { AdaptiveDashboardShell, type AdaptiveNavItem } from './edu/AdaptiveDashboardShell';
import type { AuthUser } from '../types';

interface ParentDashboardProps {
  user: AuthUser;
  darkMode: boolean;
  onToggleDark: () => void;
  onExploreWebsite: (view?: string) => void;
  onLogout: () => void;
}

interface ParentReportData {
  student: {
    id: string;
    name: string;
    email: string;
    status: string;
    instituteName: string;
    joinedAt: number;
  };
  summary: {
    attendanceRate: number | null;
    totalSessions: number;
    presentCount: number;
    lateCount: number;
    absentCount: number;
    excusedCount: number;
    totalHomework: number;
    submittedCount: number;
    gradedCount: number;
    pendingCount: number;
    averageScorePercent: number | null;
    enrolledClassroomsCount: number;
  };
  classrooms: {
    id: string;
    title: string;
    subject: string;
    roomCode: string;
    hostName: string;
    scheduledAt: number | null;
  }[];
  attendance: {
    id: string;
    sessionDate: string;
    classTitle: string;
    subject: string;
    status: 'present' | 'absent' | 'late' | 'excused' | 'left_early';
    source: string;
    durationSeconds: number;
    joinedAt: number;
    notes: string;
  }[];
  homework: {
    id: string;
    title: string;
    classTitle: string;
    subject: string;
    teacherName: string;
    dueDate: number;
    maxMarks: number;
    submissionStatus: 'pending' | 'submitted' | 'graded';
    marks: number | null;
    feedback: string;
    submittedAt: number | null;
  }[];
  parentReviewStatus?: {
    lastReviewedAt: number | null;
    studentSuspensionReason: string;
    activeWarnings: {
      id: string;
      warningMessage: string;
      createdByRole: string;
      createdAt: number;
    }[];
  };
}

type ParentTab =
  | 'overview'
  | 'report_cards'
  | 'fees'
  | 'alerts'
  | 'understanding'
  | 'connect'
  | 'attendance'
  | 'homework'
  | 'classes';

export const ParentDashboard: React.FC<ParentDashboardProps> = ({
  user,
  darkMode,
  onToggleDark,
  onExploreWebsite,
  onLogout,
}) => {
  const [tab, setTab] = useState<ParentTab>('overview');
  const [report, setReport] = useState<ParentReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [acking, setAcking] = useState(false);
  const [ackBanner, setAckBanner] = useState('');
  const [showPrivacy, setShowPrivacy] = useState(false);

  const loadReport = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<ParentReportData>('/api/parent/report');
      setReport(res);
    } catch (err: any) {
      setError(err?.message || 'Unable to load student report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReport();
  }, []);

  const handleAcknowledgeReport = async () => {
    setAcking(true);
    setAckBanner('');
    setError('');
    try {
      await apiFetch('/api/governance/parent-report/acknowledge', {
        method: 'POST',
        body: JSON.stringify({
          note: 'Parent confirmed review of student academic report.',
        }),
      });
      setAckBanner(
        'Report review confirmed! Institute Admin and Founder records have been updated.'
      );
      await loadReport();
    } catch (err: any) {
      setError(err?.message || 'Could not confirm report review.');
    } finally {
      setAcking(false);
    }
  };

  const navItems: AdaptiveNavItem<ParentTab>[] = [
    { id: 'overview', label: 'Student Report Summary', shortLabel: 'Summary', icon: FileBarChart2 },
    { id: 'report_cards', label: 'Report Card & Certs', shortLabel: 'Reports', icon: Award },
    { id: 'fees', label: 'Fees & Receipts', shortLabel: 'Fees', icon: Receipt },
    { id: 'alerts', label: 'Alerts & Weekly Digest', shortLabel: 'Alerts', icon: MessageCircle },
    { id: 'understanding', label: 'Understanding Report', shortLabel: 'Insights', icon: Brain },
    { id: 'connect', label: 'Parent Connect', shortLabel: 'Connect', icon: Mail },
    { id: 'attendance', label: 'Attendance History', shortLabel: 'Attend', icon: CalendarCheck },
    { id: 'homework', label: 'Homework & Marks', shortLabel: 'Homework', icon: BookOpen },
    { id: 'classes', label: 'Enrolled Classrooms', shortLabel: 'Classes', icon: Video },
  ];

  const statusBadgeClass = (status: string) => {
    switch (status) {
      case 'present':
      case 'graded':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900';
      case 'late':
      case 'submitted':
        return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900';
      case 'absent':
      case 'pending':
        return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    }
  };

  return (
    <AdaptiveDashboardShell
      portalSubtitle="Parent Report Portal"
      navItems={navItems}
      primaryPhoneTabIds={['overview', 'attendance', 'homework', 'classes']}
      activeTab={tab}
      onSelectTab={setTab}
      headerSubtitle={`Viewing academic report for ${report?.student.name || user.studentName || 'Student'}`}
      headerExtra={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowPrivacy(true)}
            title="Privacy Policy"
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span className="hidden md:inline">Privacy</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            title="Print Report"
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Print</span>
          </button>
        </div>
      }
      sidebarFooter={
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">
            {report?.student.name || user.studentName || 'Student'}
          </p>
          <p className="truncate text-slate-500">
            {report?.student.instituteName || user.instituteName || 'EDU by DeenJourney'}
          </p>
          <p className="mt-1 text-[11px] text-blue-600 dark:text-blue-400">Read-Only Parent View</p>
        </div>
      }
      darkMode={darkMode}
      onToggleDark={onToggleDark}
      onExploreWebsite={() => onExploreWebsite()}
      onLogout={onLogout}
    >
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {loading || !report ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              Loading student academic report...
            </div>
          ) : (
            <div className="space-y-6">
              <div className="no-print">
                <DashboardSearchBar
                  query={searchQuery}
                  onQueryChange={setSearchQuery}
                  placeholder="Search classrooms, subjects, teachers, or homework tasks..."
                  items={[
                    ...report.classrooms.map<DashboardSearchItem>((cls) => ({
                      id: `class-${cls.id}`,
                      category: 'classroom',
                      title: cls.title,
                      subtitle: `${cls.subject || 'General'} · Teacher: ${cls.hostName} · ${cls.roomCode}`,
                      badge: cls.scheduledAt ? 'Scheduled' : 'Enrolled',
                      keywords: [cls.subject, cls.roomCode, cls.hostName].filter(Boolean).join(' '),
                      onSelect: () => setTab('classes'),
                    })),
                    ...report.homework.map<DashboardSearchItem>((hw) => ({
                      id: `hw-${hw.id}`,
                      category: 'task',
                      title: hw.title,
                      subtitle: `${hw.classTitle} · ${hw.teacherName} · Due ${new Date(hw.dueDate).toLocaleDateString()}`,
                      badge:
                        hw.submissionStatus === 'graded'
                          ? hw.marks !== null
                            ? `${hw.marks}/${hw.maxMarks}`
                            : 'Graded'
                          : hw.submissionStatus === 'submitted'
                            ? 'Submitted'
                            : 'Pending',
                      keywords: [
                        hw.subject,
                        hw.classTitle,
                        hw.teacherName,
                        hw.submissionStatus,
                        hw.feedback,
                      ]
                        .filter(Boolean)
                        .join(' '),
                      onSelect: () => setTab('homework'),
                    })),
                  ]}
                />
              </div>

              {/* Student Profile Banner */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    Student Academic Report
                  </p>
                  <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                    {report.student.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {report.student.email}
                    {report.student.instituteName ? ` · ${report.student.instituteName}` : ''} ·
                    Joined {new Date(report.student.joinedAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="text-right text-xs text-slate-500">
                  <p>Generated on {new Date().toLocaleDateString()}</p>
                  <p
                    className={`font-medium ${
                      report.student.status === 'suspended'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    Account Status: {report.student.status}
                  </p>
                </div>
              </div>

              {/* Parent Report Check Compliance & Suspension Warning Banner */}
              {ackBanner && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{ackBanner}</span>
                </div>
              )}

              {report.student.status === 'suspended' && (
                <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                      <div>
                        <p className="text-sm font-bold">
                          Student ID Suspended — Parent Review Required
                        </p>
                        <p className="mt-1 leading-relaxed">
                          {report.parentReviewStatus?.studentSuspensionReason ||
                            'This student account is currently suspended because academic reports were not checked by parents/guardians or due to an administrative review.'}
                        </p>
                        <p className="mt-1 text-[11px] opacity-80">
                          Confirm your report review below and contact your Institute Admin or Founder to restore student login access.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleAcknowledgeReport}
                      disabled={acking}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {acking ? 'Confirming...' : 'Confirm Report Reviewed'}
                    </button>
                  </div>
                </div>
              )}

              {(report.parentReviewStatus?.activeWarnings?.length || 0) > 0 ? (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                      <div>
                        <p className="text-sm font-bold">
                          Action Required: Student ID Suspension Warning
                        </p>
                        <div className="mt-1.5 space-y-1.5">
                          {report.parentReviewStatus!.activeWarnings.map((w) => (
                            <p key={w.id} className="leading-relaxed">
                              {w.warningMessage}{' '}
                              <span className="text-[11px] opacity-75">
                                ({new Date(w.createdAt).toLocaleString()})
                              </span>
                            </p>
                          ))}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleAcknowledgeReport}
                      disabled={acking}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {acking ? 'Confirming...' : 'Confirm & Clear Warning'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                    <CheckCircle2
                      className={`h-4 w-4 ${
                        report.parentReviewStatus?.lastReviewedAt
                          ? 'text-emerald-600'
                          : 'text-amber-500'
                      }`}
                    />
                    <span>
                      {report.parentReviewStatus?.lastReviewedAt
                        ? `Last Parent Report Confirmation: ${new Date(
                            report.parentReviewStatus.lastReviewedAt
                          ).toLocaleString()}`
                        : 'Parents must confirm review of student reports regularly to prevent Student ID suspension warnings.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleAcknowledgeReport}
                    disabled={acking}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {acking ? 'Saving...' : 'Confirm Report Reviewed'}
                  </button>
                </div>
              )}

              <PrivacyPolicyModal open={showPrivacy} onClose={() => setShowPrivacy(false)} />

              {/* KPI Summary Row */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">Attendance Rate</p>
                    <CalendarCheck className="h-4 w-4 text-emerald-600" />
                  </div>
                  <p className="mt-2 font-mono text-3xl font-bold tabular-nums">
                    {report.summary.attendanceRate !== null
                      ? `${report.summary.attendanceRate}%`
                      : 'N/A'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {report.summary.presentCount} present · {report.summary.lateCount} late ·{' '}
                    {report.summary.absentCount} absent
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">Average Marks</p>
                    <Award className="h-4 w-4 text-blue-600" />
                  </div>
                  <p className="mt-2 font-mono text-3xl font-bold tabular-nums">
                    {report.summary.averageScorePercent !== null
                      ? `${report.summary.averageScorePercent}%`
                      : 'N/A'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {report.summary.gradedCount} graded assignment
                    {report.summary.gradedCount === 1 ? '' : 's'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">Homework Completed</p>
                    <BookOpen className="h-4 w-4 text-amber-600" />
                  </div>
                  <p className="mt-2 font-mono text-3xl font-bold tabular-nums">
                    {report.summary.submittedCount} / {report.summary.totalHomework}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {report.summary.pendingCount} pending submission
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-500">Enrolled Classrooms</p>
                    <Video className="h-4 w-4 text-slate-500" />
                  </div>
                  <p className="mt-2 font-mono text-3xl font-bold tabular-nums">
                    {report.summary.enrolledClassroomsCount}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {report.summary.totalSessions} attendance records logged
                  </p>
                </div>
              </div>

              {/* Overview or Attendance Table */}
              {(tab === 'overview' || tab === 'attendance') && (
                <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                    <h3 className="text-sm font-semibold">Attendance Records</h3>
                    <span className="text-xs text-slate-500">
                      {report.attendance.length} session{report.attendance.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  {report.attendance.length === 0 ? (
                    <EmptyStateIllustration
                      variant="records"
                      compact
                      borderless
                      title="No attendance sessions recorded yet"
                      description="Once this student joins live classes or teachers log daily attendance, session history and duration metrics will appear here."
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                          <tr>
                            <th className="px-5 py-3">Date</th>
                            <th className="px-5 py-3">Classroom</th>
                            <th className="px-5 py-3">Status</th>
                            <th className="px-5 py-3">Duration</th>
                            <th className="px-5 py-3">Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {(tab === 'overview'
                            ? report.attendance.slice(0, 8)
                            : report.attendance
                          ).map((rec) => (
                            <tr key={rec.id}>
                              <td className="px-5 py-3 font-mono text-xs">{rec.sessionDate}</td>
                              <td className="px-5 py-3">
                                <p className="font-medium">{rec.classTitle}</p>
                                {rec.subject && (
                                  <p className="text-xs text-slate-500">{rec.subject}</p>
                                )}
                              </td>
                              <td className="px-5 py-3">
                                <span
                                  className={`inline-block rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${statusBadgeClass(
                                    rec.status
                                  )}`}
                                >
                                  {rec.status.replace('_', ' ')}
                                </span>
                              </td>
                              <td className="px-5 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                                {rec.durationSeconds > 0
                                  ? `${Math.max(1, Math.round(rec.durationSeconds / 60))} min`
                                  : '—'}
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-500">
                                {rec.notes || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Overview or Homework & Marks Table */}
              {(tab === 'overview' || tab === 'homework') && (() => {
                const filteredHomework = report.homework.filter((hw) =>
                  matchesSearchQuery(
                    searchQuery,
                    hw.title,
                    hw.classTitle,
                    hw.subject,
                    hw.teacherName,
                    hw.submissionStatus,
                    hw.feedback
                  )
                );
                return (
                <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                    <h3 className="text-sm font-semibold">Homework, Marks & Teacher Feedback</h3>
                    <span className="text-xs text-slate-500">
                      {searchQuery.trim()
                        ? `${filteredHomework.length} of ${report.homework.length}`
                        : `${report.homework.length}`}{' '}
                      assignment{report.homework.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  {report.homework.length === 0 ? (
                    <EmptyStateIllustration
                      variant="homework"
                      compact
                      borderless
                      title="No homework assignments published yet"
                      description="Assignments, submission statuses, marks, and teacher feedback for this student will appear here as classes begin."
                    />
                  ) : filteredHomework.length === 0 ? (
                    <EmptyStateIllustration
                      variant="search"
                      compact
                      borderless
                      title={`No homework tasks match "${searchQuery.trim()}"`}
                      description="Try another assignment title, subject, teacher name, or submission status."
                      actionLabel="Clear Search Filter"
                      onAction={() => setSearchQuery('')}
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                          <tr>
                            <th className="px-5 py-3">Assignment</th>
                            <th className="px-5 py-3">Due Date</th>
                            <th className="px-5 py-3">Status</th>
                            <th className="px-5 py-3">Marks</th>
                            <th className="px-5 py-3">Teacher Feedback</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredHomework.map((hw) => (
                            <tr key={hw.id}>
                              <td className="px-5 py-3">
                                <p className="font-medium">{hw.title}</p>
                                <p className="text-xs text-slate-500">
                                  {hw.classTitle} · {hw.teacherName}
                                </p>
                              </td>
                              <td className="px-5 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                                {new Date(hw.dueDate).toLocaleDateString()}
                              </td>
                              <td className="px-5 py-3">
                                <span
                                  className={`inline-block rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${statusBadgeClass(
                                    hw.submissionStatus
                                  )}`}
                                >
                                  {hw.submissionStatus}
                                </span>
                              </td>
                              <td className="px-5 py-3 font-mono text-xs font-semibold">
                                {hw.marks !== null ? `${hw.marks} / ${hw.maxMarks}` : '—'}
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                                {hw.feedback || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                );
              })()}

              {/* Enrolled Classrooms Tab */}
              {tab === 'classes' && (() => {
                const filteredClassrooms = report.classrooms.filter((cls) =>
                  matchesSearchQuery(searchQuery, cls.title, cls.subject, cls.roomCode, cls.hostName)
                );
                return (
                <div className="grid gap-4 md:grid-cols-2">
                  {report.classrooms.length === 0 ? (
                    <EmptyStateIllustration
                      variant="classrooms"
                      className="md:col-span-2"
                      title="No active classrooms yet"
                      description="This student is not enrolled in any classrooms yet. Once they join a teacher's classroom using a room code, schedules and subjects will appear here."
                    />
                  ) : filteredClassrooms.length === 0 ? (
                    <EmptyStateIllustration
                      variant="search"
                      compact
                      className="md:col-span-2"
                      title={`No classrooms match "${searchQuery.trim()}"`}
                      description="Try searching by another classroom title, subject, room code, or teacher name."
                      actionLabel="Clear Search Filter"
                      onAction={() => setSearchQuery('')}
                    />
                  ) : (
                    filteredClassrooms.map((cls) => (
                      <div
                        key={cls.id}
                        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <p className="font-mono text-xs text-slate-500">
                          {cls.roomCode} · {cls.subject}
                        </p>
                        <h3 className="mt-1 text-base font-semibold">{cls.title}</h3>
                        <p className="mt-1 text-xs text-slate-500">Teacher: {cls.hostName}</p>
                        {cls.scheduledAt && (
                          <p className="mt-2 text-xs text-blue-600 dark:text-blue-400">
                            Scheduled: {new Date(cls.scheduledAt).toLocaleString()}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
                );
              })()}

              {tab === 'report_cards' && (
                <ReportCardsCertificatesPanel
                  role="parent"
                  currentStudentUid={report.student.id}
                />
              )}

              {tab === 'fees' && <FeeManagementPanel role="parent" />}

              {tab === 'alerts' && <ParentAlertsPanel role="parent" />}

              {tab === 'understanding' && (
                <ClassroomBrainPanel user={user} classrooms={[]} mode="parent" />
              )}

              {tab === 'connect' && <ParentConnectMessages user={user} />}
            </div>
          )}
    </AdaptiveDashboardShell>
  );
};
