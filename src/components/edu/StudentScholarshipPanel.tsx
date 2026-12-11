import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ExternalLink,
  Filter,
  GraduationCap,
  Info,
  RotateCcw,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  ACADEMIC_SCORE_OPTIONS,
  INCOME_BRACKET_OPTIONS,
  getScoreBracketMidpoint,
  getScoreBracketMinimum,
  matchesAcademicScore,
  matchesIncomeBracket,
  matchesTierIncomeBracket,
  type AcademicScoreFilter,
  type IncomeBracketFilter,
} from '../../lib/scholarshipFilters';
import {
  DEFAULT_INQUIRY_EMAIL,
  DEFAULT_WHATSAPP_PRIMARY,
  DEFAULT_WHATSAPP_SECONDARY,
} from './PlanContactModal';
import { PublicScholarshipPortal } from './PublicScholarshipPortal';
import { NadakacheriStatusChip, ScholarshipStatusBadge } from './ScholarshipStatusBadge';
import type {
  AuthUser,
  PricingConfig,
  ScholarshipApplication,
  ScholarshipProgramConfig,
  ScholarshipStatus,
} from '../../types';

interface StudentScholarshipPanelProps {
  user: AuthUser;
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export const StudentScholarshipPanel: React.FC<StudentScholarshipPanelProps> = ({ user }) => {
  const [view, setView] = useState<'overview' | 'apply'>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [config, setConfig] = useState<ScholarshipProgramConfig | null>(null);
  const [applications, setApplications] = useState<ScholarshipApplication[]>([]);
  const [pricingConfig, setPricingConfig] = useState<PricingConfig>({
    offerBannerEnabled: false,
    offerBannerText: '',
    offerCode: '',
    offerExpiry: '',
    whatsappPrimary: DEFAULT_WHATSAPP_PRIMARY,
    whatsappSecondary: DEFAULT_WHATSAPP_SECONDARY,
    inquiryEmail: DEFAULT_INQUIRY_EMAIL,
    plans: [],
  });

  // Income Bracket, Academic Score & Application Status Filters
  const [incomeFilter, setIncomeFilter] = useState<IncomeBracketFilter>('all');
  const [scoreFilter, setScoreFilter] = useState<AcademicScoreFilter>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ScholarshipStatus>('all');
  const [prefillIncome, setPrefillIncome] = useState('');
  const [prefillPct, setPrefillPct] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [cfgRes, appRes, prcRes] = await Promise.all([
        apiFetch<{ config: ScholarshipProgramConfig }>('/api/public/scholarship-config'),
        apiFetch<{ applications: ScholarshipApplication[] }>('/api/student/scholarships'),
        apiFetch<{ pricing: PricingConfig }>('/api/public/pricing').catch(() => ({ pricing: null })),
      ]);
      if (cfgRes?.config) setConfig(cfgRes.config);
      setApplications(appRes.applications || []);
      if (prcRes?.pricing) setPricingConfig(prcRes.pricing);
    } catch (err: any) {
      setError(err?.message || 'Unable to load scholarship details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const minRequiredScore = config?.minAcademicPct ?? 50;
  const selectedScoreMin = getScoreBracketMinimum(scoreFilter);
  const selectedScoreMeetsRequirement =
    scoreFilter === 'all' ||
    minRequiredScore <= 0 ||
    (selectedScoreMin !== null && selectedScoreMin >= minRequiredScore) ||
    (scoreFilter === 'below_50' && minRequiredScore <= 0);

  const filteredTiers = useMemo(() => {
    if (!config?.tiers) return [];
    const sorted = [...config.tiers].sort((a, b) => b.waiverPct - a.waiverPct);
    return sorted.filter((tier) => matchesTierIncomeBracket(tier.maxAnnualIncome, incomeFilter));
  }, [config, incomeFilter]);

  const filteredApplications = useMemo(() => {
    return applications.filter((app) => {
      if (statusFilter !== 'all' && app.status !== statusFilter) return false;
      if (!matchesIncomeBracket(app.annualFamilyIncome, incomeFilter)) return false;
      if (!matchesAcademicScore(app.previousPercentage, scoreFilter)) return false;
      return true;
    });
  }, [applications, statusFilter, incomeFilter, scoreFilter]);

  const hasActiveFilters =
    incomeFilter !== 'all' || scoreFilter !== 'all' || statusFilter !== 'all';

  const resetFilters = () => {
    setIncomeFilter('all');
    setScoreFilter('all');
    setStatusFilter('all');
  };

  const handleApplyWithPrefill = (suggestedMaxIncome?: number) => {
    const incVal = suggestedMaxIncome
      ? String(suggestedMaxIncome)
      : incomeFilter !== 'all'
        ? String(
            INCOME_BRACKET_OPTIONS.find((o) => o.id === incomeFilter)?.max === Infinity
              ? ''
              : INCOME_BRACKET_OPTIONS.find((o) => o.id === incomeFilter)?.max || ''
          )
        : '';
    const midPct = getScoreBracketMidpoint(scoreFilter);
    setPrefillIncome(incVal);
    setPrefillPct(midPct ? String(midPct) : '');
    setView('apply');
  };

  const approvedCount = applications.filter((a) => a.status === 'approved').length;

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <GraduationCap className="h-4 w-4" />
              Middle-Class Student Scholarship Program
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
              {config?.programTitle || 'Scholarships & Financial Aid'}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Filter available scholarship tiers and your submitted applications by family income bracket and academic score.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 self-start rounded-lg bg-slate-100 p-1 sm:self-center dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setView('overview')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                view === 'overview'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              Tiers &amp; My Applications ({applications.length})
            </button>
            <button
              type="button"
              onClick={() => handleApplyWithPrefill()}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                view === 'apply'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40'
              }`}
            >
              + Apply Now
            </button>
          </div>
        </div>

        {/* Summary Stats */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[11px] font-semibold text-slate-500">Max Family Income</p>
            <p className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-white">
              {config ? formatInr(config.maxAnnualIncome) : '₹3,00,000'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[11px] font-semibold text-slate-500">Min Academic Score</p>
            <p className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-white">
              {minRequiredScore > 0 ? `${minRequiredScore}%` : 'No Minimum'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[11px] font-semibold text-slate-500">My Applications</p>
            <p className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-white">
              {applications.length}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
              Approved Awards
            </p>
            <p className="mt-0.5 font-mono text-base font-bold text-emerald-900 dark:text-emerald-200">
              {approvedCount}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {view === 'apply' ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setView('overview')}
              className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              ← Back to Scholarship Tiers &amp; My Applications
            </button>
          </div>
          <PublicScholarshipPortal
            pricingConfig={pricingConfig}
            defaultStudentName={user.name}
            defaultStudentEmail={user.email}
            defaultInstituteName={user.instituteName || ''}
            defaultAnnualIncome={prefillIncome}
            defaultAcademicPct={prefillPct}
            onApplicationSubmitted={() => {
              loadData();
            }}
          />
        </div>
      ) : (
        <>
          {/* Filter Bar: Income Bracket, Academic Score & Application Status */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                <Filter className="h-3.5 w-3.5 text-emerald-600" />
                Filter Scholarships by Income Bracket &amp; Academic Score
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset Filters
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="student-sch-income-filter"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  Family Income Bracket
                </label>
                <select
                  id="student-sch-income-filter"
                  value={incomeFilter}
                  onChange={(e) => setIncomeFilter(e.target.value as IncomeBracketFilter)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  {INCOME_BRACKET_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="student-sch-score-filter"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  Academic Score Bracket
                </label>
                <select
                  id="student-sch-score-filter"
                  value={scoreFilter}
                  onChange={(e) => setScoreFilter(e.target.value as AcademicScoreFilter)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  {ACADEMIC_SCORE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="student-sch-status-filter"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  Application Status
                </label>
                <select
                  id="student-sch-status-filter"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | ScholarshipStatus)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending Review</option>
                  <option value="nadakacheri_verifying">Nadakacheri Verifying</option>
                  <option value="approved">Approved</option>
                  <option value="info_requested">More Info Requested</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
            </div>

            {/* Academic Score Compatibility Feedback */}
            {scoreFilter !== 'all' && (
              <div
                className={`mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                  selectedScoreMeetsRequirement
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/25 dark:text-emerald-300'
                    : 'border-amber-200 bg-amber-50/70 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/25 dark:text-amber-300'
                }`}
              >
                {selectedScoreMeetsRequirement ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                )}
                <span>
                  {selectedScoreMeetsRequirement
                    ? `Academic score bracket meets the ${minRequiredScore}% minimum requirement for all eligible tiers below.`
                    : `Selected academic score bracket is below the ${minRequiredScore}% minimum score criterion. Contact Founder Admin if you have special circumstances.`}
                </span>
              </div>
            )}
          </div>

          {/* Matching Scholarship Tiers */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Eligible Scholarship Tiers ({filteredTiers.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Requires Nadakacheri Income &amp; Caste Certificate RD Number and Aadhaar Card for verification.
                </p>
              </div>
              {config?.nadakacheriPortalUrl && (
                <a
                  href={config.nadakacheriPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  Nadakacheri Portal
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            {loading ? (
              <p className="mt-4 text-xs text-slate-500">Loading scholarship tiers...</p>
            ) : filteredTiers.length === 0 ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-5 text-center dark:border-amber-900/50 dark:bg-amber-950/20">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  No scholarship tiers match this income bracket
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Current maximum annual family income limit is{' '}
                  <strong>{formatInr(config?.maxAnnualIncome || 300000)}</strong>. Reset filters to view all tiers.
                </p>
              </div>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {filteredTiers.map((tier) => (
                  <div
                    key={tier.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/50"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                          {tier.name}
                        </h4>
                        <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-xs font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                          {tier.waiverPct}% OFF
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                        {tier.description}
                      </p>
                      <p className="mt-2 font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Income Cap: ≤ {formatInr(tier.maxAnnualIncome)} / yr
                        {minRequiredScore > 0 ? ` · Min Marks: ${minRequiredScore}%` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!selectedScoreMeetsRequirement || !config?.enabled}
                      onClick={() => handleApplyWithPrefill(tier.maxAnnualIncome)}
                      className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      Apply for This Tier
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Student's Submitted Applications & Direct Founder Grants */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                My Scholarship Applications &amp; Awards ({filteredApplications.length}
                {hasActiveFilters ? ` of ${applications.length}` : ''})
              </h3>
              <button
                type="button"
                onClick={() => handleApplyWithPrefill()}
                className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                + New Application
              </button>
            </div>

            {loading ? (
              <p className="mt-4 text-xs text-slate-500">Loading your applications...</p>
            ) : filteredApplications.length === 0 ? (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-6 text-center dark:border-slate-800 dark:bg-slate-950/40">
                <Award className="mx-auto h-7 w-7 text-slate-400" />
                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                  {applications.length === 0
                    ? 'No scholarship applications yet'
                    : 'No applications match the selected income or score filter'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {applications.length === 0
                    ? 'Submit your Nadakacheri Income & Caste Certificate and Aadhaar Card to request a tuition waiver.'
                    : 'Clear or adjust the income bracket and academic score filters above to see your records.'}
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {filteredApplications.map((app) => (
                  <div
                    key={app.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                            {app.applicationCode}
                          </span>
                          {app.awardCode && (
                            <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                              {app.awardCode}
                            </span>
                          )}
                          {app.source === 'founder_direct' && (
                            <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
                              Direct Founder Award
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                          {app.casteCategory || 'General'}
                          {app.annualFamilyIncome > 0
                            ? ` · Family Income: ${formatInr(app.annualFamilyIncome)}/yr`
                            : ''}
                          {app.previousPercentage > 0 ? ` · Score: ${app.previousPercentage}%` : ''}
                        </p>
                      </div>

                      <ScholarshipStatusBadge status={app.status} size="md" />
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                      <NadakacheriStatusChip status={app.nadakacheriStatus} />
                      <span>
                        Aadhaar:{' '}
                        <strong>{app.aadhaarVerified ? 'Verified' : 'Pending'}</strong>
                      </span>
                      {app.status === 'approved' && (
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          Awarded: {app.grantedWaiverPct}% Tuition Waiver
                          {app.validityLabel ? ` (${app.validityLabel})` : ''}
                        </span>
                      )}
                    </div>

                    {app.founderNotes && (
                      <p className="mt-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                        <strong>Founder Remarks:</strong> {app.founderNotes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
