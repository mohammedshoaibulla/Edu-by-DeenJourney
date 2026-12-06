import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileCheck2,
  GraduationCap,
  RefreshCw,
  Search,
  Users,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { StatusBadge } from './StatusBadge';
import type { PublicApprovalTrackingResult, UserRole } from '../../types';

interface ApprovalTrackerSectionProps {
  initialTrackingId?: string;
  compact?: boolean;
  onOpenRolePortal?: (role: UserRole) => void;
}

type StepStatus = 'waiting' | 'pending' | 'approved' | 'rejected' | 'not_required';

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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PublicApprovalTrackingResult | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const performLookup = async (codeToLookup: string) => {
    const cleaned = codeToLookup.trim().toUpperCase();
    if (!cleaned) {
      setError('Enter your Tracking ID or Offer Code (for example: TRK-TCHR-7K4M92 or OFR-2026-XXXXX).');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ tracking: PublicApprovalTrackingResult }>(
        `/api/approvals/track?trackingId=${encodeURIComponent(cleaned)}`
      );
      setResult(res.tracking);
    } catch (err: any) {
      setResult(null);
      setError(err?.message || 'Could not find an approval request with that Tracking ID.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialTrackingId.trim()) {
      const normalized = initialTrackingId.trim().toUpperCase();
      setInputId(normalized);
      performLookup(normalized);
    }
  }, [initialTrackingId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLookup(inputId);
  };

  const handleCopyId = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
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
      {/* Header & Search Form */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="max-w-2xl">
          <h2
            className={
              compact
                ? 'font-display text-lg font-bold text-slate-900 dark:text-white'
                : 'font-display text-2xl font-bold text-slate-900 dark:text-white'
            }
          >
            Approval Status Tracker
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Track live multi-stage verification for Institution, Teacher, and Student registrations
            or Teacher Hiring Offer Letters using your unique Tracking ID or Offer Code.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={inputId}
              onChange={(e) => setInputId(e.target.value.toUpperCase())}
              placeholder="Enter Tracking ID or Offer Code (e.g. TRK-TCHR-7K4M92 or OFR-2026-LK373)"
              aria-label="Approval Tracking ID or Offer Code"
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 font-mono text-sm uppercase tracking-wider text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-700"
          >
            {loading ? 'Checking...' : 'Track Status'}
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

      {/* Live Result Card */}
      {result && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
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
                      ? 'Closed'
                      : result.currentStage === 'teacher'
                      ? 'Sent to Teacher'
                      : 'Pending Admin'
                    : result.accountActive
                    ? 'Approved'
                    : result.currentStage === 'rejected'
                    ? 'Suspended'
                    : 'Pending'
                }
                tooltip={result.statusSummary}
                responsibleParty={
                  result.role === 'offer_letter'
                    ? result.accountActive
                      ? `Institution Admin (${result.requestedInstituteName})`
                      : result.currentStage === 'teacher'
                      ? `Teacher (${result.applicantName})`
                      : result.currentStage === 'founder'
                      ? 'Founder / Platform Admin'
                      : `Institution Admin (${result.requestedInstituteName})`
                    : result.accountActive
                    ? 'None (Workflow Complete)'
                    : result.currentStage === 'rejected'
                    ? 'Founder / Institution Admin'
                    : result.role !== 'institute' &&
                      result.requestedInstituteStatus &&
                      result.requestedInstituteStatus !== 'approved'
                    ? `Founder / Platform Admin (Approve ${result.requestedInstituteName} First)`
                    : result.currentStage === 'teacher'
                    ? 'Assigned Teacher (Stage 1)'
                    : result.currentStage === 'institute'
                    ? `Institution Admin (${result.requestedInstituteName || 'Campus'})`
                    : 'Founder / Platform Admin'
                }
              />

              <button
                type="button"
                onClick={() => performLookup(result.trackingId)}
                disabled={loading}
                title="Refresh live status"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Live Status Summary Message */}
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200">
            {result.statusSummary}
            {result.rejectionReason && (
              <p className="mt-1.5 font-medium text-red-700 dark:text-red-300">
                Reviewer note: {result.rejectionReason}
              </p>
            )}
          </div>

          {/* Institution Dependency Notice (if teacher/student's institution is not yet approved) */}
          {result.role !== 'institute' &&
            result.requestedInstituteStatus &&
            result.requestedInstituteStatus !== 'approved' && (
              <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <p>
                  Your linked institution (<strong>{result.requestedInstituteName}</strong>) is
                  currently <strong>{result.requestedInstituteStatus}</strong>. The Founder must
                  approve the institution before linked accounts can become active.
                </p>
              </div>
            )}

          {/* Multi-Stage Stepper */}
          <div className="mt-5 space-y-2.5">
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
          <div className="mt-5 grid gap-5 border-t border-slate-200 pt-5 sm:grid-cols-2 dark:border-slate-800">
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
                      {result.offerDetails.paymentsCount > 0
                        ? ` (${result.offerDetails.paymentsCount} payment${result.offerDetails.paymentsCount === 1 ? '' : 's'} recorded)`
                        : ''}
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

          {onOpenRolePortal &&
            (result.accountActive || result.role === 'offer_letter') && (
              <div className="mt-5 flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
                {result.role === 'offer_letter' ? (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenRolePortal(
                        result.currentStage === 'founder' ? 'founder' : 'teacher'
                      )
                    }
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
                  >
                    <span>
                      {result.currentStage === 'founder'
                        ? 'Open Founder Portal to Approve Offer'
                        : result.currentStage === 'teacher'
                        ? 'Open Teacher Portal to View & Accept Offer Letter'
                        : 'Open Teacher Portal'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenRolePortal(result.role === 'offer_letter' ? 'teacher' : result.role)
                    }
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

      {/* How Multi-Stage Tracking Works Guide (Shown before a search result is displayed) */}
      {!result && !compact && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <Building2 className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
              Institutions · 1 Stage
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Register with your Institution ID Card and receive a{' '}
              <span className="font-mono text-slate-800 dark:text-slate-200">TRK-INST</span> code.
              Track Founder verification until your campus workspace activates.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <Users className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
              Teachers · 2 Stages
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Receive a{' '}
              <span className="font-mono text-slate-800 dark:text-slate-200">TRK-TCHR</span> code.
              Follow Stage 1 Institution approval and Stage 2 Founder final activation.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <GraduationCap className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
              Students · 3 Stages
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Receive a{' '}
              <span className="font-mono text-slate-800 dark:text-slate-200">TRK-STUD</span> code.
              Track Stage 1 Teacher letter, Stage 2 Institution review, and Stage 3 Founder ID check.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <Briefcase className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
              Offer Letters · 3 Stages
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Enter an{' '}
              <span className="font-mono text-slate-800 dark:text-slate-200">OFR-YYYY</span> code.
              Track Institution offer issue, Founder Admin approval, and Teacher acceptance.
            </p>
          </div>
        </div>
      )}
    </section>
  );
};
