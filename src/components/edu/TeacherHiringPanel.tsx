import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Building2,
  CheckCircle2,
  Copy,
  Check,
  FileText,
  IndianRupee,
  Printer,
  RefreshCw,
  Send,
  UserPlus,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useEscapeKey } from '../../lib/keyboardShortcuts';
import { BrandLogo } from '../BrandLogo';
import { StatusBadge } from './StatusBadge';
import { EmptyStateIllustration } from './EmptyStateIllustration';
import type { IndependentTeacherSummary, TeacherHiringOffer } from '../../types';

interface TeacherHiringPanelProps {
  mode: 'institute' | 'founder' | 'teacher';
  onOfferAccepted?: () => void;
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

function defaultCurrentMonthLabel(): string {
  return new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function mapOfferBadge(offer: TeacherHiringOffer): {
  status: 'pending' | 'approved' | 'suspended';
  label: string;
  tooltip: string;
  responsibleParty: string;
  nextAction: string;
} {
  if (offer.status === 'accepted') {
    return {
      status: 'approved',
      label: 'Hired & Active',
      tooltip: `${offer.teacherName} accepted this Admin-approved offer and officially joined ${offer.instituteName}.`,
      responsibleParty: `Institution Admin (${offer.instituteName})`,
      nextAction: 'Record and disburse monthly salary payments to the hired teacher.',
    };
  }
  if (offer.status === 'pending_founder') {
    return {
      status: 'pending',
      label: 'Pending Admin Approval',
      tooltip:
        'Offer submitted by the Institution and waiting for Founder / Admin approval before the Offer Letter is released to the teacher.',
      responsibleParty: 'Founder / Platform Admin',
      nextAction: 'Review salary terms and approve to stamp and deliver the Official Offer Letter.',
    };
  }
  if (offer.status === 'pending_teacher') {
    return {
      status: 'pending',
      label: 'Offer Sent to Teacher',
      tooltip:
        'Founder / Admin approved this offer and released the Official Offer Letter. Waiting for the teacher to accept or decline.',
      responsibleParty: `Teacher (${offer.teacherName})`,
      nextAction: 'Review the Official Offer Letter and accept or decline the appointment.',
    };
  }
  if (offer.status === 'rejected_by_founder') {
    return {
      status: 'suspended',
      label: 'Rejected by Admin',
      tooltip: offer.founderNotes || 'Admin did not approve this hiring offer.',
      responsibleParty: `Institution Admin (${offer.instituteName})`,
      nextAction: 'Review Admin feedback and submit an updated hiring offer if needed.',
    };
  }
  if (offer.status === 'declined') {
    return {
      status: 'suspended',
      label: 'Declined by Teacher',
      tooltip: offer.teacherNotes || 'The teacher declined this hiring offer.',
      responsibleParty: `Institution Admin (${offer.instituteName})`,
      nextAction: 'Offer declined—you may send a revised offer or hire another independent teacher.',
    };
  }
  return {
    status: 'suspended',
    label: 'Cancelled',
    tooltip: offer.teacherNotes || 'Offer is no longer active.',
    responsibleParty: 'None (Offer Closed)',
    nextAction: 'Closed because the teacher accepted another institutional offer.',
  };
}

export const TeacherHiringPanel: React.FC<TeacherHiringPanelProps> = ({
  mode,
  onOfferAccepted,
}) => {
  const [offers, setOffers] = useState<TeacherHiringOffer[]>([]);
  const [independentTeachers, setIndependentTeachers] = useState<IndependentTeacherSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  // Create Offer Modal / Form state (Institute mode)
  const [selectedTeacher, setSelectedTeacher] = useState<IndependentTeacherSummary | null>(null);
  const [roleTitle, setRoleTitle] = useState('Faculty Teacher');
  const [subjects, setSubjects] = useState('');
  const [monthlySalary, setMonthlySalary] = useState('35000');
  const [currency, setCurrency] = useState('INR');
  const [joiningDate, setJoiningDate] = useState('');
  const [terms, setTerms] = useState('');

  // Admin / Teacher notes per offer
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  // Salary Payment form state (Institute mode)
  const [payOfferId, setPayOfferId] = useState<string | null>(null);
  const [payMonth, setPayMonth] = useState(defaultCurrentMonthLabel());
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // Printable Offer Letter Modal
  const [activeLetterOffer, setActiveLetterOffer] = useState<TeacherHiringOffer | null>(null);
  const [copiedLetter, setCopiedLetter] = useState(false);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  useEscapeKey(Boolean(selectedTeacher), () => setSelectedTeacher(null));
  useEscapeKey(Boolean(activeLetterOffer), () => setActiveLetterOffer(null));

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const promises: Promise<any>[] = [
        apiFetch<{ offers: TeacherHiringOffer[] }>('/api/hiring/offers'),
      ];
      if (mode === 'institute') {
        promises.push(
          apiFetch<{ teachers: IndependentTeacherSummary[] }>('/api/hiring/independent-teachers')
        );
      }
      const results = await Promise.all(promises);
      setOffers(results[0]?.offers || []);
      if (mode === 'institute' && results[1]) {
        setIndependentTeachers(results[1].teachers || []);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load hiring offers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [mode]);

  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeacher) return;
    setSubmittingId('create');
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ offer: TeacherHiringOffer }>('/api/hiring/offers', {
        method: 'POST',
        body: JSON.stringify({
          teacherUid: selectedTeacher.id,
          roleTitle: roleTitle.trim(),
          subjects: subjects.trim(),
          monthlySalary: Number(monthlySalary),
          currency,
          joiningDate,
          terms: terms.trim(),
        }),
      });
      setNotice(
        `Hiring offer ${res.offer.offerCode} sent to Founder / Admin for approval. Once approved, the Official Offer Letter will be delivered to ${selectedTeacher.name}.`
      );
      setSelectedTeacher(null);
      setRoleTitle('Faculty Teacher');
      setSubjects('');
      setMonthlySalary('35000');
      setJoiningDate('');
      setTerms('');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not create hiring offer.');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleFounderDecision = async (
    offer: TeacherHiringOffer,
    decision: 'approve' | 'reject'
  ) => {
    setSubmittingId(offer.id);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/hiring/offers/${offer.id}/founder-review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          notes: (notesById[offer.id] || '').trim(),
        }),
      });
      setNotice(
        decision === 'approve'
          ? `Approved Offer ${offer.offerCode}. Official Offer Letter has been delivered to ${offer.teacherName}.`
          : `Rejected Offer ${offer.offerCode}.`
      );
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Admin review failed.');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleTeacherRespond = async (
    offer: TeacherHiringOffer,
    decision: 'accept' | 'decline'
  ) => {
    setSubmittingId(offer.id);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/hiring/offers/${offer.id}/teacher-respond`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          notes: (notesById[offer.id] || '').trim(),
        }),
      });
      setNotice(
        decision === 'accept'
          ? `Congratulations! You accepted Offer ${offer.offerCode} and officially joined ${offer.instituteName}.`
          : `You declined Offer ${offer.offerCode}.`
      );
      await loadData();
      if (decision === 'accept') onOfferAccepted?.();
    } catch (err: any) {
      setError(err?.message || 'Could not submit response.');
    } finally {
      setSubmittingId(null);
    }
  };

  const handlePaySalary = async (e: React.FormEvent, offer: TeacherHiringOffer) => {
    e.preventDefault();
    setSubmittingId(`pay_${offer.id}`);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/hiring/offers/${offer.id}/pay-salary`, {
        method: 'POST',
        body: JSON.stringify({
          monthLabel: payMonth.trim(),
          amount: Number(payAmount || offer.monthlySalary),
          paymentRef: payRef.trim(),
          notes: payNotes.trim(),
        }),
      });
      setNotice(
        `Recorded ${payMonth} salary payment of ${formatMoney(
          Number(payAmount || offer.monthlySalary),
          offer.currency
        )} to ${offer.teacherName}.`
      );
      setPayOfferId(null);
      setPayRef('');
      setPayNotes('');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not record salary payment.');
    } finally {
      setSubmittingId(null);
    }
  };

  const handlePrintOfferLetter = () => {
    document.body.classList.add('printing-offer-letter');
    const cleanup = () => {
      document.body.classList.remove('printing-offer-letter');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  };

  const pendingTeacherOffers = offers.filter((o) => o.status === 'pending_teacher');

  const headerMeta = {
    institute: {
      title: 'Hire Independent Teachers & Salary Payroll',
      subtitle:
        'Send formal hiring offers with monthly salary to independent teachers. Offers require Founder Admin approval before the Official Offer Letter is released to the teacher.',
    },
    founder: {
      title: 'Teacher Hiring Offers — Admin Approval',
      subtitle:
        'Review institution hiring requests and monthly salary terms. Approving an offer stamps and releases the Official Offer Letter to the teacher.',
    },
    teacher: {
      title: 'Job Offers, Offer Letters & Salary',
      subtitle:
        'Review Admin-approved hiring offers from institutions, print your Official Offer Letter, accept to join an institution, and track salary payments.',
    },
  }[mode];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">{headerMeta.title}</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {headerMeta.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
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

      {/* Teacher Alert Banner: "You have an Offer!" */}
      {mode === 'teacher' && pendingTeacherOffers.length > 0 && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900/60 dark:bg-blue-950/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Briefcase className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  You have {pendingTeacherOffers.length} Admin-Approved Job{' '}
                  {pendingTeacherOffers.length === 1 ? 'Offer' : 'Offers'}!
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  Review the institution’s monthly salary offer and Official Offer Letter below to
                  accept or decline.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveLetterOffer(pendingTeacherOffers[0])}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <FileText className="h-3.5 w-3.5" />
              View Offer Letter
            </button>
          </div>
        </div>
      )}

      {/* INSTITUTE MODE: Available Independent Teachers Directory */}
      {mode === 'institute' && (
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Available Independent Teachers to Hire
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Active independent teachers not yet affiliated with an institution.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {independentTeachers.length} available
            </span>
          </div>

          {independentTeachers.length === 0 ? (
            <EmptyStateIllustration
              variant="offers"
              compact
              borderless
              title="No independent teachers available right now"
              description="Active independent educators who are not affiliated with an institution will appear here automatically so you can send them a hiring offer."
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {independentTeachers.map((teacher) => (
                <div
                  key={teacher.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {teacher.name}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Independent Educator · {teacher.classroomCount || 0} classrooms · Joined{' '}
                      {new Date(teacher.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTeacher(teacher);
                      setError('');
                    }}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Send Hiring Offer
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create Hiring Offer Form Modal (Institute Mode) */}
      {mode === 'institute' && selectedTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Send Hiring Offer to {selectedTeacher.name}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Submitted to Founder / Admin for approval. Salary will be paid directly by your
                  institution.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTeacher(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateOffer} className="mt-4 space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Position / Role Title
                  </label>
                  <input
                    type="text"
                    required
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="e.g. Senior Mathematics Teacher"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Subjects / Department
                  </label>
                  <input
                    type="text"
                    value={subjects}
                    onChange={(e) => setSubjects(e.target.value)}
                    placeholder="e.g. Mathematics, Physics"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Monthly Salary (Paid by Institution)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={100000000}
                    value={monthlySalary}
                    onChange={(e) => setMonthlySalary(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="AED">AED</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Proposed Joining Date
                </label>
                <input
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Offer Terms &amp; Teaching Schedule
                </label>
                <textarea
                  rows={3}
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  placeholder="Specify class hours, monthly payroll date, and teaching expectations..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedTeacher(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingId === 'create'}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submittingId === 'create'
                    ? 'Submitting to Admin...'
                    : 'Submit Offer for Admin Approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Offers List (All 3 Roles) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {mode === 'founder'
              ? `All Teacher Hiring Offers (${offers.length})`
              : mode === 'institute'
              ? `Sent Hiring Offers & Hired Faculty Payroll (${offers.length})`
              : `Your Official Job Offers (${offers.length})`}
          </h3>
        </div>

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            Loading hiring offers...
          </div>
        ) : offers.length === 0 ? (
          <EmptyStateIllustration
            variant="offers"
            title={
              mode === 'teacher'
                ? 'No pending offers yet'
                : mode === 'institute'
                ? 'No hiring offers sent yet'
                : 'No pending hiring offers'
            }
            description={
              mode === 'teacher'
                ? 'You do not have any Admin-approved institution hiring offers yet. Approved independent teachers appear in institution hiring directories automatically.'
                : mode === 'institute'
                ? 'Select an independent teacher from the directory above to submit a salary offer for Founder Admin approval and issue an official offer letter.'
                : 'No teacher hiring offers have been submitted by institutions yet. New proposals requiring Admin verification will appear here.'
            }
            steps={[
              'Institution proposes role & monthly salary',
              'Founder Admin reviews and approves offer',
              'Teacher accepts & receives official offer letter',
            ]}
          />
        ) : (
          offers.map((offer) => {
            const badge = mapOfferBadge(offer);
            const isPayingThis = payOfferId === offer.id;

            return (
              <div
                key={offer.id}
                className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                {/* Card Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                        {offer.offerCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(offer.offerCode).catch(() => {});
                          setCopiedCodeId(offer.id);
                          setTimeout(() => setCopiedCodeId((prev) => (prev === offer.id ? null : prev)), 1800);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                        title="Copy Offer Tracking Code for Approval Status Tracker"
                      >
                        {copiedCodeId === offer.id ? (
                          <>
                            <Check className="h-3 w-3" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy Tracking Code
                          </>
                        )}
                      </button>
                      <span aria-hidden="true">·</span>
                      <span>{offer.instituteName}</span>
                      {offer.joiningDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">Joining: {offer.joiningDate}</span>
                        </>
                      )}
                    </div>
                    <h4 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                      {mode === 'teacher'
                        ? `${offer.roleTitle} at ${offer.instituteName}`
                        : `${offer.teacherName} — ${offer.roleTitle}`}
                    </h4>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      Monthly Salary:{' '}
                      <strong className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(offer.monthlySalary, offer.currency)} / month
                      </strong>{' '}
                      <span className="text-slate-500">(Paid by {offer.instituteName})</span>
                      {offer.subjects ? ` · Subjects: ${offer.subjects}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      size="md"
                      tooltipAlign="right"
                      accountRole="offer_letter"
                      workflowStage={offer.status}
                      status={badge.status}
                      label={badge.label}
                      tooltip={badge.tooltip}
                      responsibleParty={badge.responsibleParty}
                      nextAction={badge.nextAction}
                    />
                    <button
                      type="button"
                      onClick={() => setActiveLetterOffer(offer)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      Offer Letter
                    </button>
                  </div>
                </div>

                {/* Stage Summary Row */}
                <div className="mt-4 grid gap-2 text-xs sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      1. Founder / Admin Approval
                    </p>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                      Status: <strong className="capitalize">{offer.founderStatus}</strong>
                      {offer.founderReviewedName
                        ? ` · Reviewed by ${offer.founderReviewedName}`
                        : ' · Awaiting Founder review'}
                    </p>
                    {offer.founderNotes && (
                      <p className="mt-1 italic text-slate-500">Note: {offer.founderNotes}</p>
                    )}
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      2. Teacher Acceptance &amp; Offer Letter
                    </p>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                      Status: <strong className="capitalize">{offer.teacherStatus}</strong>
                      {offer.teacherRespondedAt
                        ? ` · ${new Date(offer.teacherRespondedAt).toLocaleDateString()}`
                        : offer.founderStatus === 'approved'
                        ? ' · Offer Letter delivered to teacher'
                        : ' · Queued until Admin approves'}
                    </p>
                    {offer.teacherNotes && (
                      <p className="mt-1 italic text-slate-500">Note: {offer.teacherNotes}</p>
                    )}
                  </div>
                </div>

                {/* FOUNDER ACTION: Approve / Reject Pending Offer */}
                {mode === 'founder' && offer.status === 'pending_founder' && (
                  <div className="mt-4 space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                    <input
                      type="text"
                      value={notesById[offer.id] || ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [offer.id]: e.target.value }))
                      }
                      placeholder="Optional Admin review note..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submittingId === offer.id}
                        onClick={() => handleFounderDecision(offer, 'approve')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve &amp; Release Offer Letter to Teacher
                      </button>
                      <button
                        type="button"
                        disabled={submittingId === offer.id}
                        onClick={() => handleFounderDecision(offer, 'reject')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/50 dark:bg-slate-900 dark:text-red-400"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject Offer
                      </button>
                    </div>
                  </div>
                )}

                {/* TEACHER ACTION: Accept / Decline Admin-Approved Offer */}
                {mode === 'teacher' && offer.status === 'pending_teacher' && (
                  <div className="mt-4 space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                    <input
                      type="text"
                      value={notesById[offer.id] || ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [offer.id]: e.target.value }))
                      }
                      placeholder="Optional message to the institution..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submittingId === offer.id}
                        onClick={() => handleTeacherRespond(offer, 'accept')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Accept Offer &amp; Join {offer.instituteName}
                      </button>
                      <button
                        type="button"
                        disabled={submittingId === offer.id}
                        onClick={() => handleTeacherRespond(offer, 'decline')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/50 dark:bg-slate-900 dark:text-red-400"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Decline Offer
                      </button>
                    </div>
                  </div>
                )}

                {/* SALARY PAYMENTS SECTION (For Accepted Offers) */}
                {offer.status === 'accepted' && (
                  <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                        <Wallet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        Salary Payments ({offer.payments.length})
                      </p>
                      {mode === 'institute' && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isPayingThis) {
                              setPayOfferId(null);
                            } else {
                              setPayOfferId(offer.id);
                              setPayAmount(String(offer.monthlySalary));
                              setPayMonth(defaultCurrentMonthLabel());
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <IndianRupee className="h-3.5 w-3.5" />
                          {isPayingThis ? 'Close Payment Form' : 'Pay Monthly Salary'}
                        </button>
                      )}
                    </div>

                    {mode === 'institute' && isPayingThis && (
                      <form
                        onSubmit={(e) => handlePaySalary(e, offer)}
                        className="mt-3 grid gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-4 dark:border-slate-700 dark:bg-slate-800/50"
                      >
                        <input
                          type="text"
                          required
                          value={payMonth}
                          onChange={(e) => setPayMonth(e.target.value)}
                          placeholder="Month (e.g. December 2026)"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                        <input
                          type="number"
                          required
                          min={1}
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          placeholder="Amount"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                        />
                        <input
                          type="text"
                          value={payRef}
                          onChange={(e) => setPayRef(e.target.value)}
                          placeholder="Bank / UPI Ref (Optional)"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                        <button
                          type="submit"
                          disabled={submittingId === `pay_${offer.id}`}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
                        >
                          {submittingId === `pay_${offer.id}` ? 'Recording...' : 'Record Payment'}
                        </button>
                      </form>
                    )}

                    {offer.payments.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                        No salary disbursements recorded yet.
                      </p>
                    ) : (
                      <div className="mt-2.5 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                            <tr>
                              <th className="px-3 py-2 font-medium">Month</th>
                              <th className="px-3 py-2 font-medium">Amount</th>
                              <th className="px-3 py-2 font-medium">Reference</th>
                              <th className="px-3 py-2 text-right font-medium">Paid On</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {offer.payments.map((p) => (
                              <tr key={p.id}>
                                <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">
                                  {p.monthLabel}
                                </td>
                                <td className="px-3 py-2 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                  {formatMoney(p.amount, p.currency)}
                                </td>
                                <td className="px-3 py-2 font-mono text-slate-500">
                                  {p.paymentRef}
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
                                  {new Date(p.paidAt).toLocaleDateString()}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Formal Printable Official Offer Letter Modal */}
      {activeLetterOffer && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/65 p-4 sm:p-6">
          <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-slate-50 p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-950">
            <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Official Faculty Offer Letter · {activeLetterOffer.offerCode}
                </h3>
                <p className="text-xs text-slate-500">
                  {activeLetterOffer.founderStatus === 'approved'
                    ? 'Verified & Approved by Founder / Platform Admin'
                    : 'Draft preview — pending Founder / Platform Admin approval'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard
                      ?.writeText(activeLetterOffer.offerLetterText)
                      .catch(() => {});
                    setCopiedLetter(true);
                    setTimeout(() => setCopiedLetter(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {copiedLetter ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handlePrintOfferLetter}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Offer Letter
                </button>
                <button
                  type="button"
                  onClick={() => setActiveLetterOffer(null)}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <article
              id="official-offer-letter-sheet"
              className="rounded-xl border border-slate-300 bg-white p-7 text-slate-950 shadow-sm sm:p-10 print:rounded-none print:border-0 print:p-0 print:shadow-none"
            >
              <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
                <div>
                  <BrandLogo size="sm" />
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                    <Building2 className="h-3.5 w-3.5" />
                    {activeLetterOffer.instituteName}
                  </p>
                  <h1 className="mt-1 font-display text-2xl font-bold text-slate-950">
                    Official Offer Letter
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Faculty Appointment &amp; Monthly Compensation Agreement
                  </p>
                </div>
                <div className="text-right text-xs text-slate-700">
                  <p className="font-mono font-bold tabular-nums text-slate-950">
                    Ref: {activeLetterOffer.offerCode}
                  </p>
                  <p className="mt-1 tabular-nums">
                    Issued: {new Date(activeLetterOffer.createdAt).toLocaleDateString()}
                  </p>
                  <p className="mt-0.5 font-semibold text-emerald-700">
                    {activeLetterOffer.founderStatus === 'approved'
                      ? 'Admin Approved'
                      : 'Pending Admin Approval'}
                  </p>
                </div>
              </header>

              <div className="mt-5 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
                <div>
                  <p className="text-slate-500">Offered To</p>
                  <p className="mt-0.5 font-semibold text-slate-950">
                    {activeLetterOffer.teacherName}
                  </p>
                  <p className="font-mono text-[11px] text-slate-600">
                    {activeLetterOffer.teacherEmail}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Monthly Salary (Paid by Institution)</p>
                  <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-950">
                    {formatMoney(activeLetterOffer.monthlySalary, activeLetterOffer.currency)} / month
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Role: {activeLetterOffer.roleTitle}
                    {activeLetterOffer.joiningDate
                      ? ` · Joining: ${activeLetterOffer.joiningDate}`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="mt-5 whitespace-pre-line text-[13px] leading-relaxed text-slate-900">
                {activeLetterOffer.offerLetterText}
              </div>

              <footer className="mt-8 grid grid-cols-1 gap-5 border-t border-slate-300 pt-5 text-xs sm:grid-cols-3 print:grid-cols-3">
                <div>
                  <p className="font-semibold text-slate-800">Issuing Institution</p>
                  <p className="mt-6 border-t border-slate-400 pt-1.5 font-medium text-slate-950">
                    {activeLetterOffer.instituteName}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Admin Governance Approval</p>
                  <p className="mt-6 border-t border-slate-400 pt-1.5 font-medium text-slate-950">
                    {activeLetterOffer.founderReviewedName || 'Pending Founder Approval'}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-800">Teacher Acceptance</p>
                  <p className="mt-6 border-t border-slate-400 pt-1.5 font-medium text-slate-950">
                    {activeLetterOffer.teacherStatus === 'accepted'
                      ? `Accepted by ${activeLetterOffer.teacherName}`
                      : activeLetterOffer.teacherName}
                  </p>
                </div>
              </footer>
            </article>
          </div>
        </div>
      )}
    </div>
  );
};
