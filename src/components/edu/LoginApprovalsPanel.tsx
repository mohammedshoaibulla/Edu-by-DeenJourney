import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileSignature,
  FileText,
  GraduationCap,
  IdCard,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, fileToBase64 } from '../../lib/api';
import { useEscapeKey } from '../../lib/keyboardShortcuts';
import { StatusBadge } from './StatusBadge';
import { EmptyStateIllustration } from './EmptyStateIllustration';
import type { AuthUser, LoginApprovalRequest } from '../../types';

interface LoginApprovalsPanelProps {
  mode: 'teacher' | 'institute' | 'founder';
  currentUser: AuthUser;
  onApprovedOrUpdated?: () => void;
}

function buildStudentApprovalLetter(
  req: LoginApprovalRequest,
  teacherName: string,
  teacherEmail: string
): string {
  const dateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const instName = req.requestedInstituteName || 'EDU by DeenJourney Partner Institution';
  return `TEACHER REQUEST TO ADMIN — STUDENT LOGIN APPROVAL LETTER
Date: ${dateStr}
Reference ID: ${req.id}

To: The Institution Administrator & Platform Founder, EDU by DeenJourney
From: ${teacherName} (${teacherEmail}) — Reviewing Teacher
Institution: ${instName}

Subject: Stage 1 Verification & Approval Request for Student Login Access

Respected Administrator and Founder,

I hereby confirm that I have verified the registration details and Institution ID Card (${req.idCardName || 'attached on file'}) for the following student and saved the Stage 1 approval record in SQL:

  • Student Name: ${req.applicantName}
  • Student Email: ${req.applicantEmail}
  • Institution: ${instName}

I formally request the Institution Admin (Stage 2) and Founder (Stage 3) to verify the attached Institution ID Card and approve full EDU by DeenJourney login access for this student.

Approved and Signed (Stage 1),
${teacherName}
Faculty / Teacher`;
}

function isImageFileName(name: string): boolean {
  return /\.(png|jpe?g|webp|gif)$/i.test(name || '');
}

function formatStageLabel(stage: LoginApprovalRequest['currentStage'], role: LoginApprovalRequest['role']) {
  if (stage === 'approved') return 'Approved (Login Active)';
  if (stage === 'rejected') return 'Rejected';
  if (role === 'student') {
    if (stage === 'teacher') return 'Stage 1: Teacher Review';
    if (stage === 'institute') return 'Stage 2: Institution Review';
    return 'Stage 3: Founder ID Card Review';
  }
  if (role === 'teacher') {
    if (stage === 'institute') return 'Stage 1: Institution Review';
    return 'Stage 2: Founder / Admin Review';
  }
  return 'Awaiting Founder Approval';
}

export const LoginApprovalsPanel: React.FC<LoginApprovalsPanelProps> = ({
  mode,
  currentUser,
  onApprovedOrUpdated,
}) => {
  const [requests, setRequests] = useState<LoginApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>('action');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  // Per-request Teacher Stage 1 letter drafts, optional file uploads, and review notes
  const [letterDrafts, setLetterDrafts] = useState<Record<string, string>>({});
  const [letterUploads, setLetterUploads] = useState<
    Record<string, { fileName: string; dataBase64: string }>
  >({});
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  // Document viewer modal
  const [viewerDoc, setViewerDoc] = useState<{
    title: string;
    subtitle: string;
    url?: string;
    fileName?: string;
    letterText?: string;
  } | null>(null);

  useEscapeKey(Boolean(viewerDoc), () => setViewerDoc(null));

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ requests: LoginApprovalRequest[] }>('/api/approvals');
      setRequests(res.requests || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load login approval requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const counts = useMemo(() => {
    const pendingMyAction = requests.filter((r) => {
      if (mode === 'teacher') return r.currentStage === 'teacher';
      if (mode === 'institute') return r.currentStage === 'institute';
      return r.currentStage === 'founder';
    }).length;
    const inPipeline = requests.filter((r) =>
      ['teacher', 'institute', 'founder'].includes(r.currentStage)
    ).length;
    const approved = requests.filter((r) => r.currentStage === 'approved').length;
    const rejected = requests.filter((r) => r.currentStage === 'rejected').length;
    return { pendingMyAction, inPipeline, approved, rejected };
  }, [requests, mode]);

  const filteredRequests = useMemo(() => {
    if (mode === 'founder') {
      if (filter === 'action') return requests.filter((r) => r.currentStage === 'founder');
      if (filter === 'institutes') return requests.filter((r) => r.role === 'institute');
      if (filter === 'teachers') return requests.filter((r) => r.role === 'teacher');
      if (filter === 'students_ready') {
        return requests.filter((r) => r.role === 'student' && r.currentStage === 'founder');
      }
      if (filter === 'students_early') {
        return requests.filter(
          (r) =>
            (r.role === 'student' && (r.currentStage === 'teacher' || r.currentStage === 'institute')) ||
            (r.role === 'teacher' && r.currentStage === 'institute')
        );
      }
      if (filter === 'history') {
        return requests.filter((r) => r.currentStage === 'approved' || r.currentStage === 'rejected');
      }
      return requests;
    }

    if (filter === 'action') {
      return requests.filter((r) =>
        mode === 'teacher' ? r.currentStage === 'teacher' : r.currentStage === 'institute'
      );
    }
    if (filter === 'in_progress') {
      return requests.filter((r) =>
        mode === 'teacher'
          ? r.currentStage === 'institute' || r.currentStage === 'founder'
          : r.currentStage === 'founder'
      );
    }
    return requests.filter((r) => r.currentStage === 'approved' || r.currentStage === 'rejected');
  }, [requests, mode, filter]);

  const handleGenerateLetterForStudent = (req: LoginApprovalRequest) => {
    setLetterDrafts((prev) => ({
      ...prev,
      [req.id]: buildStudentApprovalLetter(req, currentUser.name, currentUser.email),
    }));
  };

  const handleLetterFileUpload = async (reqId: string, file?: File) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Approval letter attachment must be 10 MB or smaller.');
      return;
    }
    try {
      const b64 = await fileToBase64(file);
      setLetterUploads((prev) => ({ ...prev, [reqId]: { fileName: file.name, dataBase64: b64 } }));
    } catch {
      setError('Could not read the selected approval letter file.');
    }
  };

  const handleTeacherDecision = async (req: LoginApprovalRequest, decision: 'approve' | 'reject') => {
    const letterText = (letterDrafts[req.id] ?? req.teacherApprovalLetter ?? '').trim();
    const uploaded = letterUploads[req.id];
    if (decision === 'approve' && letterText.length < 20 && !uploaded && !req.hasApprovalLetterFile) {
      setError('Click "Generate Approval Letter" (or attach a letter file) before approving Stage 1.');
      return;
    }
    setSubmittingId(req.id);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/approvals/${req.id}/teacher-review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          approvalLetterText: letterText,
          approvalLetterFileName: uploaded?.fileName || '',
          approvalLetterDataBase64: uploaded?.dataBase64 || '',
          notes: (notesById[req.id] || '').trim(),
        }),
      });
      setNotice(
        decision === 'approve'
          ? `Stage 1 approved for ${req.applicantName}. Approval letter saved in SQL and forwarded to Institution (Stage 2).`
          : `Student login request for ${req.applicantName} was rejected.`
      );
      await loadRequests();
      onApprovedOrUpdated?.();
    } catch (err: any) {
      setError(err?.message || 'Stage 1 review failed.');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleInstituteDecision = async (req: LoginApprovalRequest, decision: 'approve' | 'reject') => {
    setSubmittingId(req.id);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/approvals/${req.id}/institute-review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          notes: (notesById[req.id] || '').trim(),
        }),
      });
      setNotice(
        decision === 'approve'
          ? req.role === 'teacher'
            ? `Stage 1 Institution approval completed for Teacher ${req.applicantName}. Forwarded to Founder / Admin (Stage 2).`
            : `Stage 2 verified for Student ${req.applicantName}. Forwarded to Founder for Stage 3 ID Card approval.`
          : `${req.role === 'teacher' ? 'Teacher' : 'Student'} request for ${req.applicantName} was rejected.`
      );
      await loadRequests();
      onApprovedOrUpdated?.();
    } catch (err: any) {
      setError(err?.message || 'Institution review failed.');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleFounderDecision = async (req: LoginApprovalRequest, decision: 'approve' | 'reject') => {
    setSubmittingId(req.id);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/approvals/${req.id}/founder-review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          notes: (notesById[req.id] || '').trim(),
        }),
      });
      setNotice(
        decision === 'approve'
          ? `ID Card verified & login activated for ${req.applicantName} (${req.role}).`
          : `Login approval request for ${req.applicantName} was rejected.`
      );
      await loadRequests();
      onApprovedOrUpdated?.();
    } catch (err: any) {
      setError(err?.message || 'Founder review failed.');
    } finally {
      setSubmittingId(null);
    }
  };

  const headerCopy = {
    teacher: {
      title: 'Stage 1 — Student Login Approvals & Approval Letters',
      subtitle:
        'Verify each student’s Institution ID Card, generate the Teacher Request to Admin Approval Letter (saved to SQLite), and forward to the Institution for Stage 2.',
    },
    institute: {
      title: 'Institution Login Approvals (Teachers Stage 1 & Students Stage 2)',
      subtitle:
        'Verify Teacher applications (Stage 1) and Teacher-approved Student applications (Stage 2) using their Institution ID Card and Approval Letter, then forward to the Founder / Admin for final approval.',
    },
    founder: {
      title: 'Founder Login Approvals & ID Card Verification',
      subtitle:
        'Approve Institutions directly, grant Stage 2 final approval to Institution-approved Teachers, and grant Stage 3 final approval to Students using their Institution ID Card & Approval Letter.',
    },
  }[mode];

  const filterTabs =
    mode === 'founder'
      ? [
          { id: 'action', label: `Pending Founder (${counts.pendingMyAction})` },
          { id: 'institutes', label: 'Institutes' },
          { id: 'teachers', label: 'Teachers' },
          { id: 'students_ready', label: 'Students (Stage 3)' },
          { id: 'students_early', label: 'Awaiting Earlier Stage' },
          { id: 'history', label: 'Approved / Rejected' },
        ]
      : [
          { id: 'action', label: `Pending My Action (${counts.pendingMyAction})` },
          { id: 'in_progress', label: 'Forwarded / In Progress' },
          { id: 'history', label: 'Completed / Rejected' },
        ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{headerCopy.title}</h2>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {headerCopy.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={loadRequests}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Queue
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Pending Your Action', value: counts.pendingMyAction, tone: 'text-amber-600 dark:text-amber-400' },
          { label: 'Active in Pipeline', value: counts.inPipeline, tone: 'text-blue-600 dark:text-blue-400' },
          { label: 'Approved & Active', value: counts.approved, tone: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Rejected', value: counts.rejected, tone: 'text-slate-600 dark:text-slate-400' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${kpi.tone}`}>{kpi.value}</p>
          </div>
        ))}
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3 dark:border-slate-800">
        {filterTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilter(t.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              filter === t.id
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Request Cards */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Loading login approval queue...
        </div>
      ) : filteredRequests.length === 0 ? (
        <EmptyStateIllustration
          variant="approvals"
          title="All caught up — no pending approval requests"
          description="New registrations submitted with Institution ID Cards and Approval Letters will appear here automatically for multi-stage review."
          actionLabel={filter !== 'all' ? 'View All Requests' : undefined}
          onAction={filter !== 'all' ? () => setFilter('all') : undefined}
        />
      ) : (
        <div className="space-y-4">
          {filteredRequests.map((req) => {
            const RoleIcon =
              req.role === 'institute'
                ? Building2
                : req.role === 'teacher'
                ? Users
                : GraduationCap;

            const canTeacherAct =
              (mode === 'teacher' || mode === 'founder') &&
              req.role === 'student' &&
              req.currentStage === 'teacher';
            const canInstituteAct =
              (mode === 'institute' || mode === 'founder') &&
              (req.role === 'student' || req.role === 'teacher') &&
              req.currentStage === 'institute';
            const canFounderAct = mode === 'founder' && req.currentStage === 'founder';

            const currentLetterDraft = letterDrafts[req.id] ?? req.teacherApprovalLetter ?? '';
            const currentUpload = letterUploads[req.id];

            return (
              <div
                key={req.id}
                className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                {/* Top Summary Row */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <RoleIcon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          {req.applicantName}
                        </h3>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {req.role}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {req.applicantEmail}
                        {req.requestedInstituteName ? ` · ${req.requestedInstituteName}` : ''}
                        {req.requestedTeacherName ? ` · Teacher: ${req.requestedTeacherName}` : ''}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {req.trackingId ? `Tracking ID: ${req.trackingId} · ` : ''}Submitted{' '}
                        {new Date(req.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <StatusBadge
                      size="md"
                      tooltipAlign="right"
                      accountRole={req.role}
                      workflowStage={req.currentStage}
                      status={
                        req.currentStage === 'approved'
                          ? 'approved'
                          : req.currentStage === 'rejected'
                          ? 'suspended'
                          : 'pending'
                      }
                      label={formatStageLabel(req.currentStage, req.role)}
                      tooltip={
                        req.currentStage === 'approved'
                          ? `Verified and active ${req.role} account. All required approval stages have been completed.`
                          : req.currentStage === 'rejected'
                          ? req.founderNotes ||
                            req.instituteNotes ||
                            req.teacherNotes ||
                            'This approval request was rejected and login access remains suspended.'
                          : req.role === 'teacher' &&
                            req.requestedInstituteStatus &&
                            req.requestedInstituteStatus !== 'approved'
                          ? `Awaiting approval. Linked institution (${req.requestedInstituteName}) is currently ${req.requestedInstituteStatus} and must be approved by the Founder first.`
                          : `Currently at ${formatStageLabel(req.currentStage, req.role)}. Account stays pending until all stages are completed.`
                      }
                      responsibleParty={
                        req.currentStage === 'approved'
                          ? 'None (Workflow Complete)'
                          : req.currentStage === 'rejected'
                          ? 'Founder / Institution Admin'
                          : req.role === 'teacher' &&
                            req.currentStage === 'founder' &&
                            req.requestedInstituteStatus &&
                            req.requestedInstituteStatus !== 'approved'
                          ? `Founder / Platform Admin (Approve ${req.requestedInstituteName} First)`
                          : req.currentStage === 'teacher'
                          ? 'Assigned Teacher (Stage 1)'
                          : req.currentStage === 'institute'
                          ? `Institution Admin (${req.requestedInstituteName || 'Campus'})`
                          : 'Founder / Platform Admin'
                      }
                    />
                  </div>
                </div>

                {/* 2-Stage Verification Trail (Teachers: Institution -> Founder/Admin) */}
                {req.role === 'teacher' && (
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {[
                      {
                        num: 1,
                        label: 'Stage 1: Institution Verification',
                        status: req.instituteStatus,
                        by: req.instituteApprovedName,
                        at: req.instituteApprovedAt,
                      },
                      {
                        num: 2,
                        label: 'Stage 2: Founder / Admin Final Approval',
                        status: req.founderStatus,
                        by: req.founderApprovedName,
                        at: req.founderApprovedAt,
                      },
                    ].map((s) => (
                      <div
                        key={s.num}
                        className={`rounded-lg border px-3 py-2 text-xs ${
                          s.status === 'approved'
                            ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/40 dark:bg-emerald-950/20'
                            : s.status === 'pending'
                            ? 'border-amber-200 bg-amber-50/50 dark:border-amber-900/40 dark:bg-amber-950/20'
                            : s.status === 'rejected'
                            ? 'border-red-200 bg-red-50/50 dark:border-red-900/40 dark:bg-red-950/20'
                            : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {s.label}
                          </span>
                          <span className="capitalize text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            {s.status}
                          </span>
                        </div>
                        {s.by && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {s.by}
                            {s.at ? ` · ${new Date(s.at).toLocaleDateString()}` : ''}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* 3-Stage Verification Trail (Students) */}
                {req.role === 'student' && (
                  <div className="mt-4 grid gap-2 sm:grid-cols-3">
                    {[
                      {
                        num: 1,
                        label: 'Stage 1: Teacher & Letter',
                        status: req.teacherStatus,
                        by: req.teacherApprovedName,
                        at: req.teacherApprovedAt,
                      },
                      {
                        num: 2,
                        label: 'Stage 2: Institution',
                        status: req.instituteStatus,
                        by: req.instituteApprovedName,
                        at: req.instituteApprovedAt,
                      },
                      {
                        num: 3,
                        label: 'Stage 3: Founder ID Card',
                        status: req.founderStatus,
                        by: req.founderApprovedName,
                        at: req.founderApprovedAt,
                      },
                    ].map((s) => (
                      <div
                        key={s.num}
                        className={`rounded-lg border px-3 py-2 text-xs ${
                          s.status === 'approved'
                            ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/40 dark:bg-emerald-950/20'
                            : s.status === 'pending'
                            ? 'border-amber-200 bg-amber-50/50 dark:border-amber-900/40 dark:bg-amber-950/20'
                            : s.status === 'rejected'
                            ? 'border-red-200 bg-red-50/50 dark:border-red-900/40 dark:bg-red-950/20'
                            : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {s.label}
                          </span>
                          <span className="capitalize text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            {s.status}
                          </span>
                        </div>
                        {s.by && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {s.by}
                            {s.at ? ` · ${new Date(s.at).toLocaleDateString()}` : ''}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Verification Documents Strip */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={!req.idCardUrl}
                    onClick={() =>
                      setViewerDoc({
                        title: `Institution ID Card — ${req.applicantName}`,
                        subtitle: `${req.role.toUpperCase()} · ${req.requestedInstituteName || 'EDU by DeenJourney Verification'}`,
                        url: req.idCardUrl,
                        fileName: req.idCardName,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <IdCard className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    Inspect Institution ID Card
                    {req.idCardName ? ` (${req.idCardName.slice(0, 24)})` : ''}
                  </button>

                  {(req.teacherApprovalLetter || req.approvalLetterUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        setViewerDoc({
                          title: `Teacher Request to Admin Approval Letter — ${req.applicantName}`,
                          subtitle: req.teacherApprovedName
                            ? `Generated & approved by ${req.teacherApprovedName}`
                            : `Submitted by ${req.applicantName}`,
                          url: req.approvalLetterUrl || undefined,
                          fileName: req.approvalLetterName || undefined,
                          letterText: req.teacherApprovalLetter || undefined,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100/70 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-300"
                    >
                      <FileSignature className="h-3.5 w-3.5" />
                      Read Teacher Approval Letter
                    </button>
                  )}
                </div>

                {/* Stage 1 Action Workspace: Teacher generates Approval Letter & approves */}
                {canTeacherAct && mode === 'teacher' && (
                  <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-800/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Stage 1 Action: Teacher Request to Admin Approval Letter
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Generate the formal approval letter addressed to the Institution Admin &amp; Founder, save to SQL, and forward to Stage 2.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleGenerateLetterForStudent(req)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Generate Approval Letter
                      </button>
                    </div>

                    <textarea
                      rows={6}
                      value={currentLetterDraft}
                      onChange={(e) =>
                        setLetterDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder='Click "Generate Approval Letter" above to create the official Teacher Request to Admin letter...'
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-900"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
                        <Upload className="h-3.5 w-3.5" />
                        {currentUpload
                          ? `Attached: ${currentUpload.fileName}`
                          : 'Optional: attach signed letter PDF/image'}
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx,.txt,image/png,image/jpeg,image/webp"
                          onChange={(e) => handleLetterFileUpload(req.id, e.target.files?.[0])}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="text"
                        value={notesById[req.id] || ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Optional Teacher verification remarks..."
                        className="w-full max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={submittingId === req.id}
                        onClick={() => handleTeacherDecision(req, 'approve')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {submittingId === req.id
                          ? 'Saving to SQL...'
                          : 'Approve Stage 1 & Send to Institution'}
                      </button>
                      <button
                        type="button"
                        disabled={submittingId === req.id}
                        onClick={() => handleTeacherDecision(req, 'reject')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/50 dark:bg-slate-900 dark:text-red-300"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                )}

                {/* Institution Action Workspace: Stage 1 for Teachers & Stage 2 for Students */}
                {canInstituteAct && mode === 'institute' && (
                  <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-800/40">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      {req.role === 'teacher'
                        ? 'Stage 1 Action: Institution Teacher Verification'
                        : 'Stage 2 Action: Institution Student Verification'}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {req.role === 'teacher'
                        ? 'Verify this teacher’s uploaded Institution ID Card and Teacher Request to Admin Approval Letter, then forward to the Founder / Admin for Stage 2 final login approval.'
                        : `Stage 1 Teacher (${req.teacherApprovedName || 'Teacher'}) approved this student and attached the Approval Letter. Verify the student’s Institution ID Card and forward to the Founder for Stage 3 final approval.`}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={notesById[req.id] || ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Optional Institution verification notes..."
                        className="flex-1 min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        disabled={submittingId === req.id}
                        onClick={() => handleInstituteDecision(req, 'approve')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {submittingId === req.id
                          ? 'Processing...'
                          : req.role === 'teacher'
                          ? 'Approve Stage 1 & Send to Founder'
                          : 'Approve Stage 2 & Send to Founder'}
                      </button>
                      <button
                        type="button"
                        disabled={submittingId === req.id}
                        onClick={() => handleInstituteDecision(req, 'reject')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/50 dark:bg-slate-900 dark:text-red-300"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                )}

                {/* Stage 3 (Student) / Stage 2 (Teacher) / Direct (Institute) Founder Action Workspace */}
                {canFounderAct && (
                  <div className="mt-4 space-y-3 rounded-xl border border-blue-200/80 bg-blue-50/40 p-4 dark:border-blue-900/50 dark:bg-blue-950/20">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {req.role === 'student'
                          ? 'Stage 3 Action: Founder Final ID Card Verification'
                          : req.role === 'teacher'
                          ? 'Stage 2 Action: Founder Final Teacher Approval'
                          : 'Founder Action: Approve Institution Login'}
                      </p>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {req.role === 'student'
                        ? `Approved by Teacher (${req.teacherApprovedName || 'Stage 1'}) and Institution (${req.instituteApprovedName || 'Stage 2'}). Verify the uploaded Institution ID Card and Approval Letter to activate student login.`
                        : req.role === 'teacher'
                        ? `Approved by Institution (${req.instituteApprovedName || 'Stage 1'}). Verify the uploaded Institution ID Card and Teacher Request to Admin Approval Letter to activate this Teacher account.`
                        : 'Verify the uploaded Institution ID Card to approve this Institution and activate its portal login.'}
                    </p>
                    {(req.role === 'teacher' || req.role === 'student') &&
                      req.requestedInstituteId &&
                      req.requestedInstituteStatus &&
                      req.requestedInstituteStatus !== 'approved' && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                          Linked institution <strong>{req.requestedInstituteName}</strong> is currently{' '}
                          <strong className="uppercase">{req.requestedInstituteStatus}</strong>. Approve the
                          Institution first so SQL records stay consistent before activating this {req.role}.
                        </div>
                      )}
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={notesById[req.id] || ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Optional Founder verification note..."
                        className="flex-1 min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        disabled={
                          submittingId === req.id ||
                          ((req.role === 'teacher' || req.role === 'student') &&
                            Boolean(req.requestedInstituteId) &&
                            Boolean(req.requestedInstituteStatus) &&
                            req.requestedInstituteStatus !== 'approved')
                        }
                        onClick={() => handleFounderDecision(req, 'approve')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {submittingId === req.id
                          ? 'Approving...'
                          : 'Verify ID Card & Approve Login'}
                      </button>
                      <button
                        type="button"
                        disabled={submittingId === req.id}
                        onClick={() => handleFounderDecision(req, 'reject')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/50 dark:bg-slate-900 dark:text-red-300"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                )}

                {/* SQL Approval Audit Trail */}
                {req.auditHistory && req.auditHistory.length > 0 && (
                  <details className="mt-3 rounded-lg border border-slate-100 bg-slate-50/50 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/30 dark:text-slate-400">
                    <summary className="cursor-pointer font-medium text-slate-700 dark:text-slate-300">
                      SQL Approval Audit Trail ({req.auditHistory.length})
                    </summary>
                    <ul className="mt-2 space-y-1">
                      {req.auditHistory.map((ev) => (
                        <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong className="capitalize text-slate-800 dark:text-slate-200">
                              {ev.decision.replace(/_/g, ' ')}
                            </strong>{' '}
                            by {ev.actorName || ev.actorRole} ({ev.actorRole}) · {ev.fromStage} &rarr;{' '}
                            {ev.toStage}
                            {ev.notes ? ` — ${ev.notes}` : ''}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {new Date(ev.createdAt).toLocaleString()}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {/* Rejection / Approval notes footer */}
                {(req.founderNotes || req.instituteNotes || req.teacherNotes) && (
                  <div className="mt-3 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {req.teacherNotes && <p>Teacher note: {req.teacherNotes}</p>}
                    {req.instituteNotes && <p>Institution note: {req.instituteNotes}</p>}
                    {req.founderNotes && <p>Founder note: {req.founderNotes}</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Document & Letter Viewer Modal */}
      {viewerDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {viewerDoc.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{viewerDoc.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setViewerDoc(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {viewerDoc.letterText && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    Official Approval Letter Text (Saved in SQLite)
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                    {viewerDoc.letterText}
                  </pre>
                </div>
              )}

              {viewerDoc.url && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <Eye className="h-3.5 w-3.5 text-blue-600" />
                      Uploaded Verification Document: {viewerDoc.fileName || 'Document'}
                    </span>
                    <a
                      href={viewerDoc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Open Full File <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  {isImageFileName(viewerDoc.fileName || '') ? (
                    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2 dark:border-slate-700 dark:bg-slate-950">
                      <img
                        src={viewerDoc.url}
                        alt={viewerDoc.title}
                        className="mx-auto max-h-[60vh] rounded-lg object-contain"
                      />
                    </div>
                  ) : /\.pdf$/i.test(viewerDoc.fileName || '') ? (
                    <iframe
                      src={viewerDoc.url}
                      title={viewerDoc.title}
                      className="h-[60vh] w-full rounded-xl border border-slate-200 bg-white dark:border-slate-700"
                    />
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      Document uploaded ({viewerDoc.fileName}). Click{' '}
                      <a
                        href={viewerDoc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-blue-600 underline"
                      >
                        Open Full File
                      </a>{' '}
                      to inspect or download.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
