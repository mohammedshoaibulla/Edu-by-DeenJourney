import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Building2,
  CheckCircle2,
  Lock,
  Monitor,
  Receipt,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { useEscapeKey } from '../../lib/keyboardShortcuts';

interface PrivacyPolicyContentProps {
  onBack?: () => void;
  compact?: boolean;
}

const POLICY_SECTIONS = [
  {
    icon: Lock,
    title: '1. Mandatory Login & Admin Approval Gate',
    body: 'No Online, Offline, or Hybrid Institution, Teacher, or Student can sign in or access classrooms on EDU by DeenJourney without verified account registration and formal Admin/Founder approval. All accounts require identity verification (Institution ID Card and, for teachers, a signed Approval Request Letter) before activation.',
  },
  {
    icon: AlertTriangle,
    title: '2. Teacher & Institution Conduct & Suspension Policy',
    body: 'Teachers are required to conduct scheduled online and in-campus offline classes properly, maintain respectful academic conduct, and support students fairly. Institutions must treat all students and faculty ethically and safely. If a teacher does not teach properly or an institution behaves abnormally or mistreats students, Institute Admins or the Platform Founder may suspend the account immediately.',
  },
  {
    icon: ShieldCheck,
    title: '3. Student Reporting Rights & Protection',
    body: 'Students in both online and offline campus batches have the built-in right to report teachers who skip or do not conduct classes properly, or institutions behaving abnormally, directly from their Student Dashboard. Every report is delivered directly to the Platform Founder (and Institute Admin for teacher reports) with full audit logging and follow-up status tracking.',
  },
  {
    icon: Bell,
    title: '4. Mandatory Parent Report Review & Suspension Warnings',
    body: 'Parents and guardians must regularly sign in with their unique Parent Access Key to check attendance, homework, and academic progress reports. If a parent does not check their child’s report within the required period, automated suspension-warning notifications are sent to the Parent/Student, Institute Admin, and Platform Founder, and the Student ID may be suspended until the report is reviewed and confirmed.',
  },
  {
    icon: Receipt,
    title: '5. Institute Fee-Collector Sub-Admins (Max 5, Fees Only)',
    body: 'Approved Online and Offline Institutions may create up to five (5) dedicated Institute Fee Admins. Fee Admins are strictly restricted by server-side access controls to fee invoicing, payment collection, and receipt generation for their institution only—they cannot access classrooms, student grades, teacher hiring, approvals, or platform governance.',
  },
  {
    icon: UserCheck,
    title: '6. Data Privacy, Retention & Security',
    body: 'Verification ID cards, attendance logs, fee receipts, physical campus details, and academic records are stored privately in access-controlled storage and are never sold or shared with third-party advertisers. Role-based access controls enforce strict institution isolation, and suspended or deactivated accounts lose active session and ID card validity immediately.',
  },
  {
    icon: Building2,
    title: '7. Offline Campus Institutions & Academic Tracking',
    body: 'Offline and Hybrid institutions register with a verified Physical Campus Address, Campus Contact Phone, classroom/hall details, and batch timings. EDU by DeenJourney tracks in-campus attendance, homework, study resources, report cards, official photo ID cards, and fee invoices under the exact same approval, privacy, and conduct governance as online classrooms.',
  },
  {
    icon: Monitor,
    title: '8. Smart Board / Projector Classroom Privacy',
    body: 'Offline classrooms include full access to the Smart Whiteboard and Smart Board Fullscreen mode so teachers can explain lessons directly on classroom Smart Boards or projectors. Smart Board classroom views are strictly isolated from private institutional records—student fee balances, parent access keys, personal phone numbers, and confidential admin data are never displayed on shared classroom screens.',
  },
];

export const PrivacyPolicyContent: React.FC<PrivacyPolicyContentProps> = ({
  onBack,
  compact = false,
}) => {
  return (
    <div className={compact ? 'space-y-4' : 'mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6'}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
          )}
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            <ShieldCheck className="h-4 w-4" />
            EDU by DeenJourney · Privacy & Governance
          </div>
          <h1
            className={`mt-1 font-display font-bold tracking-tight text-slate-900 dark:text-white ${
              compact ? 'text-lg' : 'text-2xl sm:text-3xl'
            }`}
          >
            Privacy Policy & Platform Conduct Rules
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Effective Date: December 2026 · Applies to all Online, Offline (In-Campus), and Hybrid Institutions, Fee Admins, Teachers, Students, and Parents.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs leading-relaxed text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-100">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <p>
            By creating an account or signing in to <strong>EDU by DeenJourney</strong> (for Online, Offline Campus, or Hybrid teaching), you agree to identity verification, Admin/Founder approval before access, Smart Board classroom privacy rules, respectful academic conduct, and mandatory parent progress review compliance.
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {POLICY_SECTIONS.map((sec) => {
          const Icon = sec.icon;
          return (
            <section
              key={sec.title}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-blue-700 dark:bg-slate-800 dark:text-blue-400">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">{sec.title}</h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {sec.body}
                  </p>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
        <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
          <Building2 className="h-4 w-4 text-slate-500" />
          Governance & Appeals Contact
        </div>
        <p className="mt-1 leading-relaxed">
          Account suspension reviews, privacy inquiries, and institutional compliance appeals are overseen directly by the EDU by DeenJourney Founder Administration.
        </p>
      </div>
    </div>
  );
};

interface PrivacyPolicyModalProps {
  open: boolean;
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({ open, onClose }) => {
  useEscapeKey(open, onClose);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-blue-600" />
            Privacy Policy & Conduct Governance
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Privacy Policy"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">
          <PrivacyPolicyContent compact />
        </div>
        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
          >
            I Understand
          </button>
        </div>
      </div>
    </div>
  );
};
