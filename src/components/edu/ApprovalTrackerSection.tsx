import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BadgeCheck,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  GraduationCap,
  IdCard,
  Lock,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useEscapeKey } from '../../lib/keyboardShortcuts';
import { StatusBadge } from './StatusBadge';
import {
  InstitutionCertificateDocument,
  InstitutionRegistrationLetterDocument,
  OfficialIdCardDocument,
  type InstitutionCertificate,
  type InstitutionRegistrationLetter,
  type OfficialIdCard,
} from './OfficialDocumentsTemplates';
import type { PublicApprovalTrackingResult, UserRole } from '../../types';

interface ApprovalTrackerSectionProps {
  initialTrackingId?: string;
  compact?: boolean;
  onOpenRolePortal?: (role: UserRole) => void;
}

type StepStatus = 'waiting' | 'pending' | 'approved' | 'rejected' | 'not_required';

type TrackerPreviewDoc =
  | { kind: 'id_card'; data: OfficialIdCard }
  | { kind: 'reg_letter'; data: InstitutionRegistrationLetter }
  | { kind: 'founder_cert'; data: InstitutionCertificate };

function formatRoleLabel(role: 'institute' | 'teacher' | 'student' | 'offer_letter'): string {
  if (role === 'offer_letter') return 'Teacher Offer Letter';
  if (role === 'institute') return 'Institution';
  if (role === 'teacher') return 'Teacher';
  return 'Student';
}

function formatMoney(amount: number, currency: string): string {
  const sym =
    currency === 'INR'
      ? '₹'
      : currency === 'USD'
      ? '$'
      : currency === 'EUR'
      ? '€'
      : currency === 'GBP'
      ? '£'
      : `${currency} `;
  return `${sym}${Number(amount || 0).toLocaleString('en-US')}`;
}

function formatDecisionLabel(decision: string, toStage: string): string {
  if (decision === 'offer_submitted') return 'Offer issued by Institution';
  if (decision === 'offer_founder_approved') return 'Admin approved & released Offer Letter';
  if (decision === 'offer_founder_rejected') return 'Offer rejected by Admin';
  if (decision === 'offer_teacher_accepted') return 'Offer Letter accepted by Teacher';
  if (decision === 'offer_teacher_declined') return 'Offer Letter declined by Teacher';
  if (decision === 'offer_cancelled') return 'Offer closed (teacher accepted another offer)';
  if (decision === 'submitted') return 'Application submitted';
  if (decision === 'approved') {
    if (toStage === 'approved') return 'Final approval granted';
    if (toStage === 'founder') return 'Forwarded to Founder';
    if (toStage === 'institute') return 'Forwarded to Institution';
    return 'Stage approved';
  }
  if (decision === 'rejected') return 'Request rejected';
  if (decision === 'reopened') return 'Institution returned to pending review';
  if (decision === 'cascade_suspended') return 'Paused pending institution approval';
  return decision;
}

export const ApprovalTrackerSection: React.FC<ApprovalTrackerSectionProps> = ({
  initialTrackingId = '',
  compact = false,
  onOpenRolePortal,
}) => {
  const [inputId, setInputId] = useState(initialTrackingId.toUpperCase());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PublicApprovalTrackingResult | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<TrackerPreviewDoc | null>(null);

  useEscapeKey(Boolean(previewDoc), () => setPreviewDoc(null));

  const performLookup = async (codeToLookup: string, passToUse: string) => {
    const cleaned = codeToLookup.trim().toUpperCase();
    if (!cleaned) {
      setError('Enter your Tracking ID or Offer Code (e.g. TRK-INST-XXXXXX, TRK-TCHR-XXXXXX, TRK-STUD-XXXXXX).');
      return;
    }
    if (!passToUse) {
      setError('Enter your registered account password to securely verify your identity.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ tracking: PublicApprovalTrackingResult }>(
        '/api/approvals/track',
        {
          method: 'POST',
          body: JSON.stringify({ trackingId: cleaned, password: passToUse }),
        }
      );
      setResult(res.tracking);
    } catch (err: any) {
      setResult(null);
      setError(err?.message || 'Invalid Tracking ID or password. Please double-check and try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialTrackingId.trim()) {
      setInputId(initialTrackingId.trim().toUpperCase());
    }
  }, [initialTrackingId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLookup(inputId, password);
  };

  const handleCopyId = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handlePrintPreview = () => {
    document.body.classList.add('printing-official-document');
    const cleanup = () => {
      document.body.classList.remove('printing-official-document');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1200);
    }, 80);
  };

  const getSteps = (
    data: PublicApprovalTrackingResult
  ): {
    number: number;
    title: string;
    detail: string;
    status: StepStatus;
    completedAt: number | null;
  }[] => {
    if (data.role === 'offer_letter') {
      return [
        {
          number: 1,
          title: 'Stage 1 · Institution Offer Issued',
          detail: `${data.requestedInstituteName} submitted the faculty hiring offer and monthly salary terms.`,
          status: data.instituteStatus,
          completedAt: data.instituteApprovedAt,
        },
        {
          number: 2,
          title: 'Stage 2 · Founder / Admin Approval',
          detail:
            'Platform Founder / Admin reviews salary terms and stamps the Official Offer Letter before release.',
          status: data.founderStatus,
          completedAt: data.founderApprovedAt,
        },
        {
          number: 3,
          title: 'Stage 3 · Teacher Acceptance & Hiring',
          detail:
            'Teacher receives the Official Offer Letter and accepts to officially join the institution.',
          status: data.teacherStatus,
          completedAt: data.teacherApprovedAt,
        },
      ];
    }

    if (data.role === 'student') {
      return [
        {
          number: 1,
          title: 'Stage 1 · Teacher Verification & Approval Letter',
          detail: 'Assigned teacher verifies student details and generates the Admin Approval Letter.',
          status: data.teacherStatus,
          completedAt: data.teacherApprovedAt,
        },
        {
          number: 2,
          title: 'Stage 2 · Institution Admin Review',
          detail: 'Institution verifies the teacher letter and uploaded Institution ID Card.',
          status: data.instituteStatus,
          completedAt: data.instituteApprovedAt,
        },
        {
          number: 3,
          title: 'Stage 3 · Founder Final ID Verification',
          detail: 'Founder verifies the Institution ID Card and activates Student portal access.',
          status: data.founderStatus,
          completedAt: data.founderApprovedAt,
        },
      ];
    }

    if (data.role === 'teacher') {
      return [
        {
          number: 1,
          title: 'Stage 1 · Institution Approval',
          detail: 'Your Institution Admin verifies your Institution ID Card and formal approval letter.',
          status: data.instituteStatus,
          completedAt: data.instituteApprovedAt,
        },
        {
          number: 2,
          title: 'Stage 2 · Founder Final Authorization',
          detail:
            'Founder verifies your Institution is approved and activates your Teacher account.',
          status: data.founderStatus,
          completedAt: data.founderApprovedAt,
        },
      ];
    }

    return [
      {
        number: 1,
        title: 'Founder Registration & ID Card Review',
        detail: 'Platform Founder verifies your Institution registration and official ID Card.',
        status: data.founderStatus,
        completedAt: data.founderApprovedAt,
      },
    ];
  };

  return (
    <section className={compact ? 'space-y-5' : 'mx-auto max-w-4xl space-y-6'}>
      {/* Header & Password-Protected Search Form */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400">
              <Lock className="h-3.5 w-3.5" />
              Password-Protected Tracking &amp; Official Documents
            </div>
            <h2
              className={`mt-1 font-display font-bold text-slate-900 dark:text-white ${
                compact ? 'text-lg' : 'text-2xl'
              }`}
            >
              Approval, ID Card &amp; Certificate Tracker
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Enter both your <strong>Tracking ID</strong> and your <strong>Account Password</strong> to
              securely view your approval status (Approved / Pending / Rejected with reason), live Photo
              ID Card status, Institution Registration Letter, and Founder Certificate.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 grid gap-2.5 sm:grid-cols-12">
          <div className="relative sm:col-span-5">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              required
              value={inputId}
              onChange={(e) => setInputId(e.target.value.toUpperCase())}
              placeholder="Tracking ID (e.g. TRK-INST-XXXXXX)"
              aria-label="Approval Tracking ID or Offer Code"
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 font-mono text-sm uppercase tracking-wider text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="relative sm:col-span-4">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Account Password"
              aria-label="Registered Account Password"
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 sm:col-span-3 dark:bg-blue-600 dark:hover:bg-blue-700"
          >
            <ShieldCheck className="h-4 w-4" />
            {loading ? 'Verifying...' : 'Unlock & Track'}
          </button>
        </form>

        <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
          Format guide: <span className="font-mono text-slate-700 dark:text-slate-300">TRK-INST-XXXXXX</span> (Institute) ·{' '}
          <span className="font-mono text-slate-700 dark:text-slate-300">TRK-TCHR-XXXXXX</span> (Teacher) ·{' '}
          <span className="font-mono text-slate-700 dark:text-slate-300">TRK-STUD-XXXXXX</span> (Student) ·{' '}
          <span className="font-mono text-slate-700 dark:text-slate-300">OFR-YYYY-XXXXX</span> (Offer Letter)
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </div>
        )}
      </div>

      {/* Live Verified Result Card */}
      {result && (
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          {/* Applicant & Tracking Summary Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {result.trackingId}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyId(result.trackingId)}
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline dark:text-blue-400"
                  title="Copy Tracking ID"
                >
                  {copiedId ? (
                    <>
                      <Check className="h-3 w-3" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
                <span aria-hidden="true">·</span>
                <span>
                  {result.role === 'offer_letter'
                    ? 'Teacher Offer Letter'
                    : `${formatRoleLabel(result.role)} Account`}
                </span>
                <span aria-hidden="true">·</span>
                <span>{result.maskedEmail}</span>
              </div>

              <h3 className="mt-1.5 font-display text-xl font-bold text-slate-900 dark:text-white">
                {result.role === 'offer_letter' && result.offerDetails
                  ? `${result.applicantName} — ${result.offerDetails.roleTitle}`
                  : result.applicantName}
              </h3>

              {result.requestedInstituteName && (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {result.role === 'offer_letter' ? 'Hiring Institution:' : 'Institution:'}{' '}
                  <strong className="font-semibold text-slate-900 dark:text-white">
                    {result.requestedInstituteName}
                  </strong>
                  {result.role === 'offer_letter' && result.offerDetails ? (
                    <span className="text-slate-500 dark:text-slate-400">
                      {' '}
                      · Salary:{' '}
                      <strong className="font-mono text-slate-800 dark:text-slate-200">
                        {formatMoney(result.offerDetails.monthlySalary, result.offerDetails.currency)} / mo
                      </strong>
                      {result.offerDetails.joiningDate
                        ? ` · Joining: ${result.offerDetails.joiningDate}`
                        : ''}
                    </span>
                  ) : (
                    result.requestedInstituteStatus && (
                      <span className="text-slate-500 dark:text-slate-400">
                        {' '}
                        · Institution status: {result.requestedInstituteStatus}
                      </span>
                    )
                  )}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <StatusBadge
                size="md"
                tooltipAlign="right"
                accountRole={result.role}
                workflowStage={
                  result.role === 'offer_letter' && result.offerDetails
                    ? result.offerDetails.offerStatus
                    : result.currentStage
                }
                status={
                  result.accountActive
                    ? 'approved'
                    : result.currentStage === 'rejected'
                    ? 'suspended'
                    : 'pending'
                }
                label={
                  result.role === 'offer_letter'
                    ? result.accountActive
                      ? 'Offer Accepted'
                      : result.currentStage === 'rejected'
                      ? 'Rejected / Closed'
                      : result.currentStage === 'teacher'
                      ? 'Sent to Teacher'
                      : 'Pending Admin'
                    : result.accountActive
                    ? 'Approved'
                    : result.currentStage === 'rejected'
                    ? 'Rejected'
                    : result.currentStage === 'approved'
                    ? 'Suspended / Deactivated'
                    : 'Pending Review'
                }
                tooltip={result.statusSummary}
              />

              <button
                type="button"
                onClick={() => performLookup(result.trackingId, password)}
                disabled={loading}
                title="Refresh live status"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Explicit Approval / Rejection Banner */}
          <div
            className={`rounded-xl border p-4 text-xs leading-relaxed ${
              result.accountActive
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
                : result.currentStage === 'rejected' || Boolean(result.rejectionReason)
                ? 'border-red-200 bg-red-50/70 text-red-950 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200'
                : 'border-amber-200 bg-amber-50/70 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {result.accountActive ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : result.currentStage === 'rejected' || Boolean(result.rejectionReason) ? (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              ) : (
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <div className="space-y-1">
                <p className="font-bold uppercase tracking-wider">
                  {result.accountActive
                    ? 'Status: Approved & Active'
                    : result.currentStage === 'rejected'
                    ? 'Status: Rejected'
                    : result.currentStage === 'approved'
                    ? 'Status: Account Inactive / Suspended'
                    : 'Status: Pending Verification'}
                </p>
                <p>{result.statusSummary}</p>
                {result.rejectionReason && (
                  <div className="mt-2 rounded-lg border border-red-300 bg-white/90 px-3 py-2 text-red-800 dark:border-red-800 dark:bg-slate-900 dark:text-red-300">
                    <span className="font-bold">Reason: </span>
                    {result.rejectionReason}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* OFFICIAL PHOTO ID CARD STATUS (For Students & Teachers) */}
          {result.officialIdCard && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <IdCard className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  <div>
                    <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Official Photo ID Card Status
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Live validity synchronized with institution membership &amp; account status.
                    </p>
                  </div>
                </div>

                <span
                  className={`font-mono text-xs font-extrabold uppercase tracking-wider ${
                    result.officialIdCard.status === 'valid'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : result.officialIdCard.status === 'invalid'
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {result.officialIdCard.status === 'valid'
                    ? 'VALID & ACTIVE'
                    : result.officialIdCard.status === 'invalid'
                    ? 'INVALID / REVOKED'
                    : 'NOT YET ISSUED'}
                </span>
              </div>

              {result.officialIdCard.status === 'invalid' && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <div>
                    <p className="font-semibold">ID Card Marked Invalid</p>
                    <p className="mt-0.5">
                      {result.officialIdCard.invalidationReason ||
                        'Your account was removed or deactivated, so this ID card is no longer valid.'}
                    </p>
                  </div>
                </div>
              )}

              {result.officialIdCard.status === 'not_issued' && (
                <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
                  {result.officialIdCard.invalidationReason}
                </p>
              )}

              {result.officialIdCard.card && (
                <div className="mt-5 flex flex-col items-center gap-3">
                  <OfficialIdCardDocument card={result.officialIdCard.card} />
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewDoc({ kind: 'id_card', data: result.officialIdCard!.card })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print / Save Photo ID Card
                  </button>
                </div>
              )}
            </div>
          )}

          {/* INSTITUTION REGISTRATION LETTER & FOUNDER CERTIFICATE (For Institutions) */}
          {result.role === 'institute' && (
            <div className="grid gap-4 md:grid-cols-2">
              {result.institutionRegistrationLetter && (
                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/40">
                  <div>
                    <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400">
                      <FileText className="h-4 w-4" />
                      <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Institution Registration Letter
                      </h4>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      Ref: {result.institutionRegistrationLetter.letterNo} · Status:{' '}
                      <span className="font-bold uppercase text-slate-800 dark:text-slate-200">
                        {result.institutionRegistrationLetter.status}
                      </span>
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      Official registration record for{' '}
                      <strong>{result.institutionRegistrationLetter.instituteName}</strong> showing
                      submission date, campus details, and live approval or rejection status.
                    </p>
                  </div>
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          kind: 'reg_letter',
                          data: result.institutionRegistrationLetter!,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <Printer className="h-3.5 w-3.5" /> View &amp; Print Registration Letter
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-col justify-between rounded-xl border border-amber-200 bg-amber-50/40 p-5 dark:border-amber-900/50 dark:bg-amber-950/20">
                <div>
                  <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
                    <Award className="h-4 w-4" />
                    <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Official Founder Certificate
                    </h4>
                  </div>
                  {result.founderCertificate ? (
                    <>
                      <p className="mt-1 font-mono text-[11px] text-amber-800 dark:text-amber-300">
                        {result.founderCertificate.certNo} · Verify:{' '}
                        {result.founderCertificate.verificationCode}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        Branded EDU by DeenJourney Partner Institution Certificate issued by{' '}
                        <strong>{result.founderCertificate.issuedByName}</strong> for{' '}
                        <strong>{result.founderCertificate.planName}</strong>.
                      </p>
                    </>
                  ) : (
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {result.currentStage === 'rejected'
                        ? 'Not issued because the institution registration was rejected.'
                        : 'Your Official Founder Certificate (with EDU by DeenJourney logo) will appear here once issued by the Platform Founder / Admin.'}
                    </p>
                  )}
                </div>
                {result.founderCertificate && (
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          kind: 'founder_cert',
                          data: result.founderCertificate,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      <Printer className="h-3.5 w-3.5" /> View &amp; Print Founder Certificate
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Institution Dependency Notice */}
          {result.role !== 'institute' &&
            result.requestedInstituteStatus &&
            result.requestedInstituteStatus !== 'approved' && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <p>
                  Your linked institution (<strong>{result.requestedInstituteName}</strong>) is
                  currently <strong>{result.requestedInstituteStatus}</strong>. The Founder must
                  approve the institution before linked accounts can become active.
                </p>
              </div>
            )}

          {/* Multi-Stage Stepper */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Approval Stages
            </h4>
            {getSteps(result).map((step) => {
              const styleMap = {
                approved: {
                  border:
                    'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/40 dark:bg-emerald-950/20',
                  text: 'text-emerald-700 dark:text-emerald-300',
                  label: 'Approved',
                  Icon: CheckCircle2,
                },
                pending: {
                  border:
                    'border-amber-200 bg-amber-50/60 dark:border-amber-900/40 dark:bg-amber-950/20',
                  text: 'text-amber-800 dark:text-amber-300',
                  label: 'In Review',
                  Icon: Clock,
                },
                waiting: {
                  border:
                    'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/40',
                  text: 'text-slate-500 dark:text-slate-400',
                  label: 'Waiting',
                  Icon: Clock,
                },
                rejected: {
                  border:
                    'border-red-200 bg-red-50/60 dark:border-red-900/40 dark:bg-red-950/20',
                  text: 'text-red-700 dark:text-red-300',
                  label: 'Rejected',
                  Icon: XCircle,
                },
                not_required: {
                  border: 'border-slate-200 bg-slate-50',
                  text: 'text-slate-500',
                  label: 'Skipped',
                  Icon: CheckCircle2,
                },
              }[step.status];

              const StepIcon = styleMap.Icon;

              return (
                <div
                  key={step.number}
                  className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3.5 ${styleMap.border}`}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold tabular-nums text-slate-800 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700">
                      {step.number}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {step.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                        {step.detail}
                      </p>
                      {step.completedAt && (
                        <p className="mt-1 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          Completed {new Date(step.completedAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                  </div>

                  <div
                    className={`inline-flex shrink-0 items-center gap-1 text-xs font-semibold ${styleMap.text}`}
                  >
                    <StepIcon className="h-3.5 w-3.5" />
                    <span>{styleMap.label}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Document Verification & Activity Footer */}
          <div className="grid gap-5 border-t border-slate-200 pt-5 sm:grid-cols-2 dark:border-slate-800">
            <div>
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {result.role === 'offer_letter'
                  ? 'Offer Letter & Payroll Summary'
                  : 'Submitted Verification Files'}
              </h4>
              {result.role === 'offer_letter' && result.offerDetails ? (
                <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <li className="flex items-center gap-2">
                    <FileCheck2
                      className={`h-3.5 w-3.5 ${
                        result.founderStatus === 'approved'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-500'
                      }`}
                    />
                    <span>
                      Official Offer Letter:{' '}
                      {result.founderStatus === 'approved'
                        ? 'Admin-approved & released to Teacher'
                        : result.founderStatus === 'rejected'
                        ? 'Not approved by Admin'
                        : 'Drafted — waiting for Admin approval stamp'}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <FileCheck2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>
                      Monthly Salary:{' '}
                      <strong className="font-mono text-slate-800 dark:text-slate-200">
                        {formatMoney(result.offerDetails.monthlySalary, result.offerDetails.currency)}
                      </strong>{' '}
                      paid by {result.requestedInstituteName}
                    </span>
                  </li>
                </ul>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <li className="flex items-center gap-2">
                    <FileCheck2
                      className={`h-3.5 w-3.5 ${
                        result.hasIdCard
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400'
                      }`}
                    />
                    <span>
                      Institution ID Card: {result.hasIdCard ? 'Uploaded and verified on file' : 'Pending upload'}
                    </span>
                  </li>
                  {result.role !== 'institute' && (
                    <li className="flex items-center gap-2">
                      <FileCheck2
                        className={`h-3.5 w-3.5 ${
                          result.hasApprovalLetter
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      />
                      <span>
                        Approval Letter:{' '}
                        {result.hasApprovalLetter
                          ? 'Attached on file'
                          : 'Generated during Teacher approval'}
                      </span>
                    </li>
                  )}
                </ul>
              )}
              <p className="mt-3 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                Submitted {new Date(result.createdAt).toLocaleString()} · Updated{' '}
                {new Date(result.updatedAt).toLocaleString()}
              </p>
            </div>

            {result.timeline.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Verification Timeline
                </h4>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  {result.timeline.slice(0, 6).map((item) => (
                    <li
                      key={item.id}
                      className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-1 last:border-b-0 dark:border-slate-800"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {formatDecisionLabel(item.decision, item.toStage)}
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums text-slate-400">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {onOpenRolePortal && (result.accountActive || result.role === 'offer_letter') && (
            <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
              {result.role === 'offer_letter' ? (
                result.currentStage === 'founder' ? (
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Pending administrative review before release to the Teacher Portal.
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenRolePortal('teacher')}
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
                  >
                    <span>
                      {result.currentStage === 'teacher'
                        ? 'Open Teacher Portal to View & Accept Offer Letter'
                        : 'Open Teacher Portal'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenRolePortal(result.role as UserRole)}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                >
                  <span>Proceed to {formatRoleLabel(result.role)} Sign In</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* How Password-Protected Tracking Works Guide */}
      {!result && !compact && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <Building2 className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
              Institutions · Letter &amp; Cert
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Enter <span className="font-mono text-slate-800 dark:text-slate-200">TRK-INST</span> +
              password to view your Registration Letter, approval or rejection reason, and Founder
              Certificate.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <Users className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
              Teachers · Photo ID Status
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Enter <span className="font-mono text-slate-800 dark:text-slate-200">TRK-TCHR</span> +
              password to track approval stages and live Official Teacher Photo ID Card validity.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <GraduationCap className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
              Students · Photo ID Status
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Enter <span className="font-mono text-slate-800 dark:text-slate-200">TRK-STUD</span> +
              password to check approval status, rejection notes, and valid/invalid Student Photo ID
              status.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <Briefcase className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
              Offer Letters · Verified
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Enter <span className="font-mono text-slate-800 dark:text-slate-200">OFR-YYYY</span> +
              teacher or institute password to verify live offer approval progress.
            </p>
          </div>
        </div>
      )}

      {/* Printable Preview Modal for ID Card, Institution Registration Letter, or Founder Certificate */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 sm:p-6">
          <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="no-print flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <BadgeCheck className="h-4 w-4 text-blue-600" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {previewDoc.kind === 'id_card'
                    ? `Official Photo ID Card · ${previewDoc.data.cardNo}`
                    : previewDoc.kind === 'reg_letter'
                    ? `Institution Registration Letter · ${previewDoc.data.letterNo}`
                    : `Official Founder Certificate · ${previewDoc.data.certNo}`}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintPreview}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Printer className="h-3.5 w-3.5" /> Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div id="official-credential-print-sheet">
                {previewDoc.kind === 'id_card' && <OfficialIdCardDocument card={previewDoc.data} />}
                {previewDoc.kind === 'reg_letter' && (
                  <InstitutionRegistrationLetterDocument letter={previewDoc.data} />
                )}
                {previewDoc.kind === 'founder_cert' && (
                  <InstitutionCertificateDocument cert={previewDoc.data} />
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
