import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileCheck2,
  GraduationCap,
  Info,
  Lock,
  MessageCircle,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { PricingConfig, ScholarshipProgramConfig } from '../../types';
import {
  buildWhatsAppUrl,
  DEFAULT_WHATSAPP_PRIMARY,
  formatDisplayPhone,
} from './PlanContactModal';
import { NadakacheriStatusChip, ScholarshipStatusBadge } from './ScholarshipStatusBadge';

const FALLBACK_SCHOLARSHIP_CONFIG: ScholarshipProgramConfig = {
  enabled: true,
  programTitle: 'DeenJourney Middle-Class Student Scholarship',
  programSubtitle:
    'Financial tuition support personally verified and awarded by the Founder for deserving middle-class and economically weaker students.',
  targetGroupLabel: 'Middle-Class & Economically Weaker Students',
  maxAnnualIncome: 300000,
  minAcademicPct: 50,
  eligibleCategories: [
    'Category 2A (OBC)',
    'Category 2B (Minority / Muslim)',
    'Category 3A / 3B',
    'SC / ST',
    'Category 1',
    'General (EWS / Middle Class)',
  ],
  requireIncomeCasteCert: true,
  requireAadhaarCard: true,
  nadakacheriPortalUrl: 'https://nadakacheri.karnataka.gov.in/',
  nadakacheriInstructions:
    'Upload a clear copy of your valid Income & Caste Certificate with its Nadakacheri RD Number along with your Aadhaar Card. The Founder verifies every RD Number directly on the official Nadakacheri portal.',
  tiers: [
    {
      id: 'tier-100',
      name: 'Full Fee Waiver (BPL / Extreme Need)',
      waiverPct: 100,
      maxAnnualIncome: 100000,
      description: '100% tuition fee waiver for families with annual income up to ₹1,00,000.',
    },
    {
      id: 'tier-75',
      name: 'High Support Scholarship',
      waiverPct: 75,
      maxAnnualIncome: 180000,
      description: '75% tuition fee waiver for families with annual income up to ₹1,80,000.',
    },
    {
      id: 'tier-50',
      name: 'Middle-Class Merit & Need Grant',
      waiverPct: 50,
      maxAnnualIncome: 250000,
      description: '50% tuition fee waiver for families with annual income up to ₹2,50,000.',
    },
    {
      id: 'tier-25',
      name: 'Middle-Class Assistance Grant',
      waiverPct: 25,
      maxAnnualIncome: 300000,
      description: '25% tuition fee waiver for families with annual income up to ₹3,00,000.',
    },
  ],
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

interface TrackedScholarship {
  applicationCode: string;
  awardCode: string;
  studentName: string;
  gradeOrCourse: string;
  casteCategory: string;
  nadakacheriStatus: 'pending' | 'verified' | 'mismatch';
  aadhaarVerified: boolean;
  status: 'pending' | 'nadakacheri_verifying' | 'approved' | 'rejected' | 'info_requested';
  grantedWaiverPct: number;
  grantedMonthlyWaiver: number;
  validityLabel: string;
  founderNotes: string;
  createdAt: number;
  updatedAt: number;
}

interface PublicScholarshipPortalProps {
  pricingConfig: PricingConfig;
  defaultStudentName?: string;
  defaultStudentEmail?: string;
  defaultInstituteName?: string;
  defaultAnnualIncome?: string;
  defaultAcademicPct?: string;
  onApplicationSubmitted?: () => void;
}

export const PublicScholarshipPortal: React.FC<PublicScholarshipPortalProps> = ({
  pricingConfig,
  defaultStudentName = '',
  defaultStudentEmail = '',
  defaultInstituteName = '',
  defaultAnnualIncome = '',
  defaultAcademicPct = '',
  onApplicationSubmitted,
}) => {
  const [config, setConfig] = useState<ScholarshipProgramConfig>(FALLBACK_SCHOLARSHIP_CONFIG);
  const [activeTab, setActiveTab] = useState<'apply' | 'eligibility' | 'track'>('apply');

  // Quick eligibility pre-check
  const [checkIncome, setCheckIncome] = useState(defaultAnnualIncome || '180000');
  const [checkPct, setCheckPct] = useState(defaultAcademicPct || '72');

  // Application form fields
  const [studentName, setStudentName] = useState(defaultStudentName);
  const [guardianName, setGuardianName] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [studentEmail, setStudentEmail] = useState(defaultStudentEmail);
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [instituteOrSchool, setInstituteOrSchool] = useState(defaultInstituteName);
  const [gradeOrCourse, setGradeOrCourse] = useState('');
  const [previousPercentage, setPreviousPercentage] = useState(defaultAcademicPct);
  const [annualFamilyIncome, setAnnualFamilyIncome] = useState(defaultAnnualIncome);
  const [casteCategory, setCasteCategory] = useState(
    FALLBACK_SCHOLARSHIP_CONFIG.eligibleCategories[0]
  );
  const [subCaste, setSubCaste] = useState('');
  const [nadakacheriRdNumber, setNadakacheriRdNumber] = useState('');
  const [certificateType, setCertificateType] = useState('Income & Caste Certificate');
  const [issuingTalukDistrict, setIssuingTalukDistrict] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [statementOfNeed, setStatementOfNeed] = useState('');
  const [declarationChecked, setDeclarationChecked] = useState(false);

  const [incomeCasteDoc, setIncomeCasteDoc] = useState<{
    fileName: string;
    sizeKb: number;
    dataBase64: string;
  } | null>(null);
  const [aadhaarDoc, setAadhaarDoc] = useState<{
    fileName: string;
    sizeKb: number;
    dataBase64: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedCode, setSubmittedCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Tracker state
  const [trackCode, setTrackCode] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [trackedRecord, setTrackedRecord] = useState<TrackedScholarship | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ config: ScholarshipProgramConfig }>('/api/public/scholarship-config')
      .then((res) => {
        if (!active || !res?.config) return;
        setConfig(res.config);
        if (res.config.eligibleCategories?.length) {
          setCasteCategory(res.config.eligibleCategories[0]);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const preCheckResult = useMemo(() => {
    const inc = Number(checkIncome || 0);
    const pct = Number(checkPct || 0);
    if (!Number.isFinite(inc) || inc <= 0) return null;
    if (config.maxAnnualIncome > 0 && inc > config.maxAnnualIncome) {
      return {
        eligible: false,
        reason: `Annual family income exceeds the ${formatInr(config.maxAnnualIncome)} limit.`,
        tier: null,
      };
    }
    if (config.minAcademicPct > 0 && pct < config.minAcademicPct) {
      return {
        eligible: false,
        reason: `Minimum academic score required is ${config.minAcademicPct}%.`,
        tier: null,
      };
    }
    const sortedTiers = [...config.tiers].sort((a, b) => a.maxAnnualIncome - b.maxAnnualIncome);
    const matchedTier =
      sortedTiers.find((t) => inc <= t.maxAnnualIncome) ||
      sortedTiers[sortedTiers.length - 1] ||
      null;
    return {
      eligible: true,
      reason: matchedTier
        ? `You qualify for up to ${matchedTier.waiverPct}% tuition waiver (${matchedTier.name}) subject to Nadakacheri verification.`
        : 'You meet the income & academic criteria for Founder review.',
      tier: matchedTier,
    };
  }, [checkIncome, checkPct, config]);

  const handleFileSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'income' | 'aadhaar'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setSubmitError('Document must be 10 MB or smaller.');
      return;
    }
    try {
      const dataBase64 = await readFileAsBase64(file);
      const payload = {
        fileName: file.name,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        dataBase64,
      };
      setSubmitError('');
      if (target === 'income') setIncomeCasteDoc(payload);
      else setAadhaarDoc(payload);
    } catch (err: any) {
      setSubmitError(err?.message || 'Could not read document.');
    }
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (!declarationChecked) {
      setSubmitError('Please confirm that your Income & Caste Certificate and Aadhaar details are genuine.');
      return;
    }

    const aadhaarDigits = aadhaarNumber.replace(/\D/g, '');
    if (config.requireAadhaarCard && aadhaarDigits.length !== 12) {
      setSubmitError('Please enter a valid 12-digit Aadhaar number.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        applicationCode: string;
        message: string;
      }>('/api/public/scholarships/apply', {
        method: 'POST',
        body: JSON.stringify({
          studentName,
          guardianName,
          studentPhone,
          studentEmail,
          dateOfBirth,
          instituteOrSchool,
          gradeOrCourse,
          previousPercentage: Number(previousPercentage || 0),
          annualFamilyIncome: Number(annualFamilyIncome || 0),
          casteCategory,
          subCaste,
          nadakacheriRdNumber,
          certificateType,
          issuingTalukDistrict,
          aadhaarNumber: aadhaarDigits,
          statementOfNeed,
          incomeCasteDoc: incomeCasteDoc
            ? { fileName: incomeCasteDoc.fileName, dataBase64: incomeCasteDoc.dataBase64 }
            : null,
          aadhaarDoc: aadhaarDoc
            ? { fileName: aadhaarDoc.fileName, dataBase64: aadhaarDoc.dataBase64 }
            : null,
        }),
      });
      setSubmittedCode(res.applicationCode);
      setTrackCode(res.applicationCode);
      setTrackPhone(studentPhone);
      onApplicationSubmitted?.();
    } catch (err: any) {
      setSubmitError(err?.message || 'Unable to submit scholarship application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackedRecord(null);
    setTracking(true);
    try {
      const res = await apiFetch<{ record: TrackedScholarship }>('/api/public/scholarships/track', {
        method: 'POST',
        body: JSON.stringify({
          applicationCode: trackCode.trim(),
          phone: trackPhone.trim(),
        }),
      });
      setTrackedRecord(res.record);
    } catch (err: any) {
      setTrackError(err?.message || 'No matching scholarship record found.');
    } finally {
      setTracking(false);
    }
  };

  const primaryWhatsApp = pricingConfig.whatsappPrimary || DEFAULT_WHATSAPP_PRIMARY;
  const whatsappFollowupUrl = submittedCode
    ? buildWhatsAppUrl(
        primaryWhatsApp,
        [
          'Assalamu Alaikum / Hello Founder Admin,',
          `I have submitted a Middle-Class Student Scholarship application on EDU by DeenJourney.`,
          `Application Code: ${submittedCode}`,
          `Student Name: ${studentName}`,
          `Nadakacheri RD Number: ${nadakacheriRdNumber || 'Uploaded'}`,
          'Please review my Income & Caste Certificate and Aadhaar details.',
        ].join('\n')
      )
    : '';

  return (
    <section className="mt-2 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-6 lg:flex-row lg:items-end lg:justify-between dark:border-slate-800">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            <GraduationCap className="h-4 w-4" />
            {config.targetGroupLabel}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            {config.programTitle}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {config.programSubtitle}
          </p>
        </div>

        {/* Sub-navigation */}
        <div
          role="tablist"
          aria-label="Scholarship Portal Sections"
          className="flex flex-wrap items-center gap-1 self-start rounded-lg bg-slate-100 p-1 lg:self-end dark:bg-slate-800/80"
        >
          {(
            [
              { id: 'apply', label: 'Apply Now' },
              { id: 'eligibility', label: 'Eligibility & Tiers' },
              { id: 'track', label: 'Track Status' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                activeTab === t.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Key Eligibility Summary Strip */}
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Annual Family Income Cap
          </p>
          <p className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-white">
            Up to {formatInr(config.maxAnnualIncome)} / yr
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            For middle-class &amp; economically weaker families
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Mandatory Verification
          </p>
          <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
            Nadakacheri Certificate + Aadhaar
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            RD Number checked on official Nadakacheri portal by Founder
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Tuition Fee Support
          </p>
          <p className="mt-1 font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400">
            Up to {Math.max(...config.tiers.map((t) => t.waiverPct), 100)}% Waiver
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {config.minAcademicPct > 0
              ? `Min. ${config.minAcademicPct}% previous score`
              : 'Need-based & merit consideration'}
          </p>
        </div>
      </div>

      {/* TAB 1: ELIGIBILITY CRITERIA & QUICK CHECK */}
      {activeTab === 'eligibility' && (
        <div className="mt-6 space-y-6">
          {/* Interactive Quick Pre-Check */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Quick Eligibility Checker
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Enter your family annual income (as printed on your Income Certificate) and previous exam percentage to preview your eligible waiver tier.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Annual Family Income (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={checkIncome}
                  onChange={(e) => setCheckIncome(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Previous Class Percentage (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={checkPct}
                  onChange={(e) => setCheckPct(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>
            {preCheckResult && (
              <div
                className={`mt-4 flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-xs ${
                  preCheckResult.eligible
                    ? 'border-emerald-300 bg-white text-emerald-800 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300'
                    : 'border-amber-300 bg-white text-amber-800 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-300'
                }`}
              >
                {preCheckResult.eligible ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                )}
                <div>
                  <p className="font-semibold">
                    {preCheckResult.eligible ? 'Eligible to Apply' : 'Does Not Meet Current Criteria'}
                  </p>
                  <p className="mt-0.5">{preCheckResult.reason}</p>
                </div>
              </div>
            )}
          </div>

          {/* Tiers Grid */}
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Scholarship Support Tiers
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {config.tiers.map((tier) => (
                <div
                  key={tier.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{tier.name}</h3>
                    <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                      {tier.waiverPct}% OFF
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                    {tier.description}
                  </p>
                  <p className="mt-2 font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Income Limit: ≤ {formatInr(tier.maxAnnualIncome)} / year
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Required Documents & Nadakacheri Process */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/50">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Mandatory Documents &amp; Nadakacheri Verification Rules
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {config.nadakacheriInstructions}
            </p>
            <ul className="mt-3 space-y-2 text-xs text-slate-700 dark:text-slate-200">
              <li className="flex items-start gap-2">
                <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>
                  <strong>Valid Income &amp; Caste Certificate:</strong> Issued by Nadakacheri / Atalji Janasnehi Kendra / Tahsildar with clearly readable <strong>RD Number</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  <strong>Student Aadhaar Card:</strong> Used strictly for identity verification by the Founder Admin. Stored securely in private verification storage; only the last 4 digits are recorded.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Award className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  <strong>Eligible Categories:</strong> {config.eligibleCategories.join(', ')}.
                </span>
              </li>
            </ul>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => setActiveTab('apply')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Proceed to Scholarship Form
              </button>
              <a
                href={config.nadakacheriPortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Visit Official Nadakacheri Portal
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: APPLICATION FORM */}
      {activeTab === 'apply' && (
        <div className="mt-6">
          {!config.enabled ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center dark:border-amber-900/60 dark:bg-amber-950/30">
              <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                Scholarship Applications Temporarily Paused
              </p>
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                Please contact Founder Admin on WhatsApp or check back soon for the next scholarship cycle.
              </p>
            </div>
          ) : submittedCode ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center dark:border-emerald-900/60 dark:bg-emerald-950/25">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h2 className="mt-3 font-display text-xl font-bold text-slate-900 dark:text-white">
                Scholarship Application Submitted!
              </h2>
              <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Your Income &amp; Caste Certificate (RD Number) and Aadhaar Card have been securely received for Founder verification on the Nadakacheri portal. Save your Application Code below:
              </p>

              <div className="mx-auto mt-4 inline-flex items-center gap-3 rounded-xl border border-emerald-300 bg-white px-5 py-3 dark:border-emerald-800 dark:bg-slate-900">
                <span className="font-mono text-lg font-bold tracking-wider text-emerald-700 dark:text-emerald-400">
                  {submittedCode}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(submittedCode).catch(() => {});
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  {copiedCode ? (
                    <>
                      <ClipboardCheck className="h-3.5 w-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <a
                  href={whatsappFollowupUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" />
                  Notify Founder on WhatsApp ({formatDisplayPhone(primaryWhatsApp)})
                </a>
                <button
                  type="button"
                  onClick={() => setActiveTab('track')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <Search className="h-3.5 w-3.5" />
                  Track My Status
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedCode('');
                    setStudentName('');
                    setGuardianName('');
                    setStudentPhone('');
                    setStudentEmail('');
                    setNadakacheriRdNumber('');
                    setAadhaarNumber('');
                    setIncomeCasteDoc(null);
                    setAadhaarDoc(null);
                    setStatementOfNeed('');
                    setDeclarationChecked(false);
                  }}
                  className="text-xs font-medium text-slate-500 hover:underline"
                >
                  Submit Another Application
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleApply} className="space-y-6">
              {submitError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {submitError}
                </div>
              )}

              {/* Section 1: Student & Academic Details */}
              <div className="rounded-xl border border-slate-200 p-5 dark:border-slate-800">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  1. Student &amp; Academic Details
                </h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Student Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="As on Aadhaar / School records"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Father / Mother / Guardian Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      placeholder="Parent or guardian name"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Mobile / WhatsApp Number *
                    </label>
                    <input
                      type="tel"
                      required
                      value={studentPhone}
                      onChange={(e) => setStudentPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Email Address (Optional)
                    </label>
                    <input
                      type="email"
                      value={studentEmail}
                      onChange={(e) => setStudentEmail(e.target.value)}
                      placeholder="student@example.com"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      School / College / Institute Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={instituteOrSchool}
                      onChange={(e) => setInstituteOrSchool(e.target.value)}
                      placeholder="Current school or coaching academy"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Class / Grade / Course *
                    </label>
                    <input
                      type="text"
                      required
                      value={gradeOrCourse}
                      onChange={(e) => setGradeOrCourse(e.target.value)}
                      placeholder="e.g., Class 10, 2nd PUC, NEET Batch"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Previous Class Marks (%) {config.minAcademicPct > 0 ? `(Min ${config.minAcademicPct}%) *` : ''}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.1"
                      required={config.minAcademicPct > 0}
                      value={previousPercentage}
                      onChange={(e) => setPreviousPercentage(e.target.value)}
                      placeholder="e.g., 78"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Income, Caste & Nadakacheri Details */}
              <div className="rounded-xl border border-slate-200 p-5 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    2. Income, Caste &amp; Nadakacheri Verification Details
                  </h2>
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Income Cap: ≤ {formatInr(config.maxAnnualIncome)} / year
                  </span>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Annual Family Income (₹) *
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={config.maxAnnualIncome > 0 ? config.maxAnnualIncome : undefined}
                      value={annualFamilyIncome}
                      onChange={(e) => setAnnualFamilyIncome(e.target.value)}
                      placeholder={`Max ${config.maxAnnualIncome}`}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Caste / Category *
                    </label>
                    <select
                      value={casteCategory}
                      onChange={(e) => setCasteCategory(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      {config.eligibleCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Sub-Caste (Optional)
                    </label>
                    <input
                      type="text"
                      value={subCaste}
                      onChange={(e) => setSubCaste(e.target.value)}
                      placeholder="As mentioned on certificate"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Nadakacheri RD Number {config.requireIncomeCasteCert ? '*' : ''}
                    </label>
                    <input
                      type="text"
                      required={config.requireIncomeCasteCert}
                      value={nadakacheriRdNumber}
                      onChange={(e) => setNadakacheriRdNumber(e.target.value.toUpperCase())}
                      placeholder="e.g., RD0038XXXXXXXXX"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Certificate Type
                    </label>
                    <select
                      value={certificateType}
                      onChange={(e) => setCertificateType(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      <option value="Income & Caste Certificate">Income &amp; Caste Certificate</option>
                      <option value="Income Certificate (Nadakacheri)">Income Certificate (Nadakacheri)</option>
                      <option value="Caste Certificate (Nadakacheri)">Caste Certificate (Nadakacheri)</option>
                      <option value="EWS / Income Certificate">EWS / Income Certificate</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Issuing Taluk / District
                    </label>
                    <input
                      type="text"
                      value={issuingTalukDistrict}
                      onChange={(e) => setIssuingTalukDistrict(e.target.value)}
                      placeholder="e.g., Bengaluru Urban / Mysuru"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Private Document Uploads (Income/Caste + Aadhaar) */}
              <div className="rounded-xl border border-slate-200 p-5 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    3. Upload Required Documents (Private &amp; Secure)
                  </h2>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <Lock className="h-3 w-3 text-emerald-600" />
                    Visible only to Founder Admin for verification
                  </span>
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {/* Income & Caste Certificate Upload */}
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-950/60">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Income &amp; Caste Certificate (Nadakacheri) {config.requireIncomeCasteCert ? '*' : ''}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      PDF, JPG, PNG, or WEBP (Max 10 MB) — ensure RD Number is readable
                    </p>
                    <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-blue-500 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                      <Upload className="h-4 w-4 text-blue-600" />
                      <span>
                        {incomeCasteDoc
                          ? `${incomeCasteDoc.fileName} (${incomeCasteDoc.sizeKb} KB)`
                          : 'Choose Income & Caste Certificate'}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                        onChange={(e) => handleFileSelect(e, 'income')}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  {/* Aadhaar Card Number + Upload */}
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-950/60">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Student Aadhaar Card {config.requireAadhaarCard ? '*' : ''}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Only the last 4 digits are saved in records; file is kept strictly private
                    </p>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={14}
                      required={config.requireAadhaarCard}
                      value={aadhaarNumber}
                      onChange={(e) => setAadhaarNumber(e.target.value.replace(/[^\d\s-]/g, ''))}
                      placeholder="12-digit Aadhaar number (e.g., 1234 5678 9012)"
                      className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <label className="mt-2.5 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-blue-500 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                      <Upload className="h-4 w-4 text-emerald-600" />
                      <span>
                        {aadhaarDoc
                          ? `${aadhaarDoc.fileName} (${aadhaarDoc.sizeKb} KB)`
                          : 'Upload Aadhaar Card Copy (PDF/JPG/PNG)'}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                        onChange={(e) => handleFileSelect(e, 'aadhaar')}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Section 4: Statement of Need & Submit */}
              <div className="rounded-xl border border-slate-200 p-5 dark:border-slate-800">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  4. Brief Note on Why You Need This Scholarship (Optional)
                </label>
                <textarea
                  rows={3}
                  value={statementOfNeed}
                  onChange={(e) => setStatementOfNeed(e.target.value)}
                  placeholder="Share your study goals, family background, or subjects you want help with..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />

                <label className="mt-4 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={declarationChecked}
                    onChange={(e) => setDeclarationChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600"
                  />
                  <span>
                    I declare that the Income &amp; Caste Certificate RD Number and Aadhaar Card submitted above belong to the applicant and are genuine. I consent to Founder Admin verifying the certificate on the official Nadakacheri portal.
                  </span>
                </label>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    No application fee · Verified directly by Founder Admin
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <GraduationCap className="h-4 w-4" />
                    {submitting ? 'Submitting Application...' : 'Submit Scholarship Application'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: TRACK APPLICATION STATUS */}
      {activeTab === 'track' && (
        <div className="mt-6 max-w-2xl space-y-5">
          <form
            onSubmit={handleTrack}
            className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/50"
          >
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Check Scholarship Verification &amp; Award Status
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Enter your Scholarship Application Code (or Award Code) and registered phone number.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Application / Award Code
                </label>
                <input
                  type="text"
                  required
                  value={trackCode}
                  onChange={(e) => setTrackCode(e.target.value.toUpperCase())}
                  placeholder="SCH-2026-XXXXXX"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Registered Phone Number
                </label>
                <input
                  type="tel"
                  required
                  value={trackPhone}
                  onChange={(e) => setTrackPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>
            {trackError && (
              <p className="mt-3 text-xs font-medium text-red-600 dark:text-red-400">{trackError}</p>
            )}
            <button
              type="submit"
              disabled={tracking}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Search className="h-3.5 w-3.5" />
              {tracking ? 'Checking...' : 'Check Status'}
            </button>
          </form>

          {trackedRecord && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <div>
                  <p className="font-mono text-xs font-bold text-slate-500">
                    {trackedRecord.applicationCode}
                  </p>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {trackedRecord.studentName}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {trackedRecord.gradeOrCourse || 'Student'} · {trackedRecord.casteCategory}
                  </p>
                </div>
                <ScholarshipStatusBadge status={trackedRecord.status} size="md" />
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950/60">
                  <p className="text-[11px] font-semibold text-slate-500">Nadakacheri Verification</p>
                  <div className="mt-1.5">
                    <NadakacheriStatusChip status={trackedRecord.nadakacheriStatus} />
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950/60">
                  <p className="text-[11px] font-semibold text-slate-500">Aadhaar Identity Check</p>
                  <p className="mt-0.5 font-bold text-slate-900 dark:text-white">
                    {trackedRecord.aadhaarVerified ? 'Verified' : 'Pending Review'}
                  </p>
                </div>
              </div>

              {trackedRecord.status === 'approved' && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    Congratulations! Scholarship Approved
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-emerald-900 dark:text-white">
                    {trackedRecord.grantedWaiverPct}% Tuition Fee Waiver
                    {trackedRecord.grantedMonthlyWaiver > 0
                      ? ` (${formatInr(trackedRecord.grantedMonthlyWaiver)}/mo)`
                      : ''}
                  </p>
                  <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                    Award Code: <strong className="font-mono">{trackedRecord.awardCode}</strong>
                    {trackedRecord.validityLabel ? ` · Valid: ${trackedRecord.validityLabel}` : ''}
                  </p>
                </div>
              )}

              {trackedRecord.founderNotes && (
                <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  <p className="font-semibold text-slate-900 dark:text-white">Founder Admin Remarks:</p>
                  <p className="mt-1">{trackedRecord.founderNotes}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
