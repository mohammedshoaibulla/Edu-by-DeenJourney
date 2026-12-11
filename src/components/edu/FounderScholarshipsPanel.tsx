import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Filter,
  GraduationCap,
  MessageCircle,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, downloadAuthenticatedCsv } from '../../lib/api';
import {
  ACADEMIC_SCORE_OPTIONS,
  INCOME_BRACKET_OPTIONS,
  matchesAcademicScore,
  matchesIncomeBracket,
  type AcademicScoreFilter,
  type IncomeBracketFilter,
} from '../../lib/scholarshipFilters';
import { buildWhatsAppUrl } from './PlanContactModal';
import { FounderScholarshipCharts } from './FounderScholarshipCharts';
import { NadakacheriStatusChip, ScholarshipStatusBadge } from './ScholarshipStatusBadge';
import type {
  AuthUser,
  NadakacheriVerifyStatus,
  ScholarshipApplication,
  ScholarshipProgramConfig,
  ScholarshipStatus,
} from '../../types';

interface FounderScholarshipsPanelProps {
  students: AuthUser[];
  onCountChange?: (pendingCount: number) => void;
  onEditCriteria?: () => void;
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export const FounderScholarshipsPanel: React.FC<FounderScholarshipsPanelProps> = ({
  students,
  onCountChange,
  onEditCriteria,
}) => {
  const [applications, setApplications] = useState<ScholarshipApplication[]>([]);
  const [config, setConfig] = useState<ScholarshipProgramConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [statusFilter, setStatusFilter] = useState<'all' | ScholarshipStatus>('all');
  const [incomeFilter, setIncomeFilter] = useState<IncomeBracketFilter>('all');
  const [scoreFilter, setScoreFilter] = useState<AcademicScoreFilter>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'lowest_income' | 'highest_score'>('newest');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [showCharts, setShowCharts] = useState(true);
  const [exportingMode, setExportingMode] = useState<'' | 'beneficiaries' | 'verified' | 'filtered'>('');

  // Inline edits keyed by application id
  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        status: ScholarshipStatus;
        nadakacheriStatus: NadakacheriVerifyStatus;
        aadhaarVerified: boolean;
        grantedWaiverPct: number;
        grantedMonthlyWaiver: number;
        validityLabel: string;
        founderNotes: string;
      }
    >
  >({});
  const [savingId, setSavingId] = useState('');

  // Direct Founder Grant modal state
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantStudentUid, setGrantStudentUid] = useState('');
  const [grantStudentName, setGrantStudentName] = useState('');
  const [grantStudentEmail, setGrantStudentEmail] = useState('');
  const [grantStudentPhone, setGrantStudentPhone] = useState('');
  const [grantGrade, setGrantGrade] = useState('');
  const [grantCategory, setGrantCategory] = useState('Middle-Class / Direct Founder Grant');
  const [grantRdNumber, setGrantRdNumber] = useState('');
  const [grantWaiverPct, setGrantWaiverPct] = useState(50);
  const [grantMonthlyWaiver, setGrantMonthlyWaiver] = useState(0);
  const [grantValidity, setGrantValidity] = useState('Academic Year 2026-27');
  const [grantNotes, setGrantNotes] = useState('Directly awarded by Founder Admin.');
  const [granting, setGranting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [appRes, cfgRes] = await Promise.all([
        apiFetch<{ applications: ScholarshipApplication[] }>('/api/founder/scholarships'),
        apiFetch<{ config: ScholarshipProgramConfig }>('/api/public/scholarship-config'),
      ]);
      const list = appRes.applications || [];
      setApplications(list);
      if (cfgRes?.config) setConfig(cfgRes.config);

      const nextDrafts: typeof drafts = {};
      for (const a of list) {
        nextDrafts[a.id] = {
          status: a.status,
          nadakacheriStatus: a.nadakacheriStatus,
          aadhaarVerified: a.aadhaarVerified,
          grantedWaiverPct: a.grantedWaiverPct || 50,
          grantedMonthlyWaiver: a.grantedMonthlyWaiver || 0,
          validityLabel: a.validityLabel || 'Academic Year 2026-27',
          founderNotes: a.founderNotes || '',
        };
      }
      setDrafts(nextDrafts);
      onCountChange?.(
        list.filter((a) => a.status === 'pending' || a.status === 'nadakacheri_verifying').length
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to load scholarship applications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setError('');
    setTimeout(() => setNotice(''), 4000);
  };

  const stats = useMemo(() => {
    return {
      total: applications.length,
      pending: applications.filter(
        (a) => a.status === 'pending' || a.status === 'nadakacheri_verifying'
      ).length,
      approved: applications.filter((a) => a.status === 'approved').length,
      directGrants: applications.filter((a) => a.source === 'founder_direct').length,
    };
  }, [applications]);

  const hasActiveFilters =
    statusFilter !== 'all' ||
    incomeFilter !== 'all' ||
    scoreFilter !== 'all' ||
    search.trim().length > 0 ||
    sortBy !== 'newest';

  const resetFilters = () => {
    setStatusFilter('all');
    setIncomeFilter('all');
    setScoreFilter('all');
    setSortBy('newest');
    setSearch('');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = applications.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!matchesIncomeBracket(a.annualFamilyIncome, incomeFilter)) return false;
      if (!matchesAcademicScore(a.previousPercentage, scoreFilter)) return false;
      if (!q) return true;
      return (
        a.studentName.toLowerCase().includes(q) ||
        a.applicationCode.toLowerCase().includes(q) ||
        a.awardCode.toLowerCase().includes(q) ||
        a.nadakacheriRdNumber.toLowerCase().includes(q) ||
        a.studentPhone.toLowerCase().includes(q) ||
        a.casteCategory.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'lowest_income') {
      return [...list].sort((a, b) => {
        const aInc = a.annualFamilyIncome > 0 ? a.annualFamilyIncome : Number.MAX_SAFE_INTEGER;
        const bInc = b.annualFamilyIncome > 0 ? b.annualFamilyIncome : Number.MAX_SAFE_INTEGER;
        return aInc - bInc;
      });
    }
    if (sortBy === 'highest_score') {
      return [...list].sort((a, b) => (b.previousPercentage || 0) - (a.previousPercentage || 0));
    }
    return list;
  }, [applications, statusFilter, incomeFilter, scoreFilter, sortBy, search]);

  const handleSaveDecision = async (id: string) => {
    const draft = drafts[id];
    if (!draft) return;
    setSavingId(id);
    setError('');
    try {
      await apiFetch(`/api/founder/scholarships/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(draft),
      });
      flashNotice('Scholarship verification & decision saved!');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not update scholarship application.');
    } finally {
      setSavingId('');
    }
  };

  const handleDelete = async (id: string, code: string) => {
    try {
      await apiFetch(`/api/founder/scholarships/${id}`, { method: 'DELETE' });
      flashNotice(`Deleted scholarship record ${code}.`);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not delete scholarship record.');
    }
  };

  const handleDirectGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    setGranting(true);
    setError('');
    try {
      await apiFetch('/api/founder/scholarships/grant', {
        method: 'POST',
        body: JSON.stringify({
          studentUid: grantStudentUid || null,
          studentName: grantStudentName,
          studentEmail: grantStudentEmail,
          studentPhone: grantStudentPhone,
          gradeOrCourse: grantGrade,
          casteCategory: grantCategory,
          nadakacheriRdNumber: grantRdNumber,
          grantedWaiverPct: grantWaiverPct,
          grantedMonthlyWaiver: grantMonthlyWaiver,
          validityLabel: grantValidity,
          founderNotes: grantNotes,
        }),
      });
      setGrantOpen(false);
      setGrantStudentUid('');
      setGrantStudentName('');
      setGrantStudentEmail('');
      setGrantStudentPhone('');
      setGrantGrade('');
      setGrantRdNumber('');
      flashNotice('Direct Founder Scholarship awarded!');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not award scholarship.');
    } finally {
      setGranting(false);
    }
  };

  const handleExportCsv = async (mode: 'beneficiaries' | 'verified' | 'filtered') => {
    setExportingMode(mode);
    setError('');
    try {
      const params = new URLSearchParams();
      if (mode === 'beneficiaries') {
        params.set('scope', 'beneficiaries');
      } else if (mode === 'verified') {
        params.set('scope', 'verified');
      } else {
        params.set('scope', 'all');
        if (statusFilter !== 'all') params.set('status', statusFilter);
        if (incomeFilter !== 'all') params.set('incomeBracket', incomeFilter);
        if (scoreFilter !== 'all') params.set('academicScore', scoreFilter);
      }
      const res = await downloadAuthenticatedCsv(
        `/api/scholarships/export-csv?${params.toString()}`,
        `founder-${mode}-scholarships.csv`
      );
      flashNotice(
        `Exported ${res.rowCount ?? 0} scholarship record${res.rowCount === 1 ? '' : 's'} to ${res.fileName}.`
      );
    } catch (err: any) {
      setError(err?.message || 'Could not export CSV report.');
    } finally {
      setExportingMode('');
    }
  };

  const nadakacheriUrl = config?.nadakacheriPortalUrl || 'https://nadakacheri.karnataka.gov.in/';
  const maxIncomeCap = config?.maxAnnualIncome ?? 300000;

  return (
    <div className="space-y-5">
      {/* Header & KPI Strip */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Middle-Class Scholarships &amp; Nadakacheri Verification
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Verify student Income &amp; Caste Certificates on Nadakacheri, inspect private Aadhaar copies, approve tuition waivers, or directly grant scholarships.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onEditCriteria && (
              <button
                type="button"
                onClick={onEditCriteria}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Edit Eligibility Criteria
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCharts((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                showCharts
                  ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              {showCharts ? 'Hide Analytics' : 'Show Analytics'}
            </button>
            <button
              type="button"
              disabled={exportingMode !== ''}
              onClick={() => handleExportCsv('beneficiaries')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {exportingMode === 'beneficiaries' ? 'Exporting...' : 'Beneficiaries CSV'}
            </button>
            <button
              type="button"
              disabled={exportingMode !== ''}
              onClick={() => handleExportCsv('verified')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              {exportingMode === 'verified' ? 'Exporting...' : 'Verified CSV'}
            </button>
            <a
              href={nadakacheriUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Nadakacheri
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={() => setGrantOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              Give Direct Scholarship
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[11px] font-semibold text-slate-500">Total Records</p>
            <p className="mt-0.5 font-mono text-xl font-bold text-slate-900 dark:text-white">
              {stats.total}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
            <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              Pending Verification
            </p>
            <p className="mt-0.5 font-mono text-xl font-bold text-amber-900 dark:text-amber-200">
              {stats.pending}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
              Approved Scholarships
            </p>
            <p className="mt-0.5 font-mono text-xl font-bold text-emerald-900 dark:text-emerald-200">
              {stats.approved}
            </p>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-900/50 dark:bg-blue-950/20">
            <p className="text-[11px] font-semibold text-blue-800 dark:text-blue-300">
              Direct Founder Grants
            </p>
            <p className="mt-0.5 font-mono text-xl font-bold text-blue-900 dark:text-blue-200">
              {stats.directGrants}
            </p>
          </div>
        </div>
      </div>

      {/* Visual Analytics Charts (Approval Trends & Income Bracket Distribution) */}
      {showCharts && <FounderScholarshipCharts applications={applications} />}

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Filter & Search Bar (Status, Income Bracket, Academic Score & Sort) */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pending', label: 'Pending' },
                { id: 'nadakacheri_verifying', label: 'Verifying' },
                { id: 'approved', label: 'Approved' },
                { id: 'rejected', label: 'Rejected' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === f.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, RD No, or code..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
        </div>

        {/* Income Bracket & Academic Score Filters */}
        <div className="grid gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
          <div>
            <label
              htmlFor="founder-sch-income-filter"
              className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
            >
              <Filter className="h-3 w-3 text-emerald-600" />
              Income Bracket
            </label>
            <select
              id="founder-sch-income-filter"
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
              htmlFor="founder-sch-score-filter"
              className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
            >
              <GraduationCap className="h-3 w-3 text-blue-600" />
              Academic Score
            </label>
            <select
              id="founder-sch-score-filter"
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
              htmlFor="founder-sch-sort"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
            >
              Sort Applications
            </label>
            <select
              id="founder-sch-sort"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'newest' | 'lowest_income' | 'highest_score')
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="newest">Newest First</option>
              <option value="lowest_income">Lowest Family Income First</option>
              <option value="highest_score">Highest Academic Score First</option>
            </select>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-2 pb-0.5">
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              Showing <strong className="text-slate-900 dark:text-white">{filtered.length}</strong>{' '}
              of {applications.length}
            </span>
            <div className="flex items-center gap-1.5">
              {hasActiveFilters && (
                <>
                  <button
                    type="button"
                    disabled={exportingMode !== ''}
                    onClick={() => handleExportCsv('filtered')}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
                  >
                    <Download className="h-3 w-3" />
                    Export Filtered
                  </button>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Application List */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Loading scholarship applications...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <GraduationCap className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
            No scholarship records match this filter
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Student applications submitted from the public Scholarships page will appear here, or click “Give Direct Scholarship” above to award one immediately.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((app) => {
            const draft = drafts[app.id];
            if (!draft) return null;
            const withinIncomeCap =
              app.source === 'founder_direct' ||
              maxIncomeCap <= 0 ||
              app.annualFamilyIncome <= maxIncomeCap;

            const studentWhatsApp = app.studentPhone
              ? buildWhatsAppUrl(
                  app.studentPhone,
                  draft.status === 'approved'
                    ? `Assalamu Alaikum / Hello ${app.studentName}, your EDU by DeenJourney Middle-Class Scholarship (${app.applicationCode}) has been APPROVED with ${draft.grantedWaiverPct}% tuition fee waiver! ${draft.founderNotes}`
                    : `Hello ${app.studentName}, update regarding your EDU by DeenJourney Scholarship application (${app.applicationCode}): Status is ${draft.status.replace('_', ' ')}. ${draft.founderNotes}`
                )
              : '';

            return (
              <div
                key={app.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                {/* Top Row */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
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
                          Direct Founder Grant
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                      {app.studentName}
                      {app.guardianName && (
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          (Guardian: {app.guardianName})
                        </span>
                      )}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {app.gradeOrCourse || 'Student'}
                      {app.instituteOrSchool ? ` · ${app.instituteOrSchool}` : ''}
                      {app.previousPercentage > 0 ? ` · Marks: ${app.previousPercentage}%` : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Phone: {app.studentPhone || '—'}
                      {app.studentEmail ? ` · Email: ${app.studentEmail}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <NadakacheriStatusChip status={app.nadakacheriStatus} />
                    <ScholarshipStatusBadge status={app.status} size="md" />
                    <button
                      type="button"
                      onClick={() => handleDelete(app.id, app.applicationCode)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      title="Delete Record"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Middle Row: Income, Caste, Nadakacheri RD & Private Documents */}
                <div className="mt-4 grid gap-3 lg:grid-cols-3">
                  {/* Income & Category */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Financial &amp; Category
                    </p>
                    <p className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-white">
                      {app.annualFamilyIncome > 0
                        ? `${formatInr(app.annualFamilyIncome)} / yr`
                        : 'Direct Grant'}
                    </p>
                    {app.source === 'student_application' && (
                      <p
                        className={`mt-0.5 text-[11px] font-semibold ${
                          withinIncomeCap
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {withinIncomeCap
                          ? `Within ${formatInr(maxIncomeCap)} middle-class cap`
                          : `Above ${formatInr(maxIncomeCap)} cap`}
                      </p>
                    )}
                    <p className="mt-1.5 text-slate-700 dark:text-slate-300">
                      Category: <strong>{app.casteCategory || '—'}</strong>
                      {app.subCaste ? ` (${app.subCaste})` : ''}
                    </p>
                  </div>

                  {/* Nadakacheri RD Number & Verification Link */}
                  <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 text-xs dark:border-blue-900/60 dark:bg-blue-950/20">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-800 dark:text-blue-300">
                      Nadakacheri Certificate Verification
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                        {app.nadakacheriRdNumber || 'Not Provided'}
                      </span>
                      {app.nadakacheriRdNumber && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(app.nadakacheriRdNumber).catch(() => {});
                            setCopiedId(app.id);
                            setTimeout(() => setCopiedId(''), 1800);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300"
                        >
                          {copiedId === app.id ? (
                            <>
                              <ClipboardCheck className="h-3 w-3" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy RD
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                      {app.certificateType}
                      {app.issuingTalukDistrict ? ` · ${app.issuingTalukDistrict}` : ''}
                    </p>
                    <a
                      href={nadakacheriUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline dark:text-blue-400"
                    >
                      Verify RD Number on Nadakacheri Portal
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  {/* Private Uploaded Documents */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Private Verification Documents
                    </p>
                    <p className="mt-1 text-slate-700 dark:text-slate-300">
                      Aadhaar: <strong className="font-mono">{app.aadhaarMasked || '—'}</strong>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {app.incomeCasteDocUrl ? (
                        <a
                          href={app.incomeCasteDocUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:border-blue-500 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <FileText className="h-3.5 w-3.5 text-blue-600" />
                          View Income/Caste Cert
                        </a>
                      ) : (
                        <span className="text-[11px] text-slate-400">No cert file</span>
                      )}
                      {app.aadhaarDocUrl ? (
                        <a
                          href={app.aadhaarDocUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                          View Aadhaar Card
                        </a>
                      ) : (
                        <span className="text-[11px] text-slate-400">No Aadhaar file</span>
                      )}
                    </div>
                  </div>
                </div>

                {app.statementOfNeed && (
                  <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-950/50 dark:text-slate-300">
                    <strong className="text-slate-800 dark:text-slate-100">Student Note:</strong>{' '}
                    {app.statementOfNeed}
                  </p>
                )}

                {/* Bottom Row: Founder Verification & Approval Controls */}
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Nadakacheri Result
                      </label>
                      <select
                        value={draft.nadakacheriStatus}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [app.id]: {
                              ...draft,
                              nadakacheriStatus: e.target.value as NadakacheriVerifyStatus,
                            },
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      >
                        <option value="pending">Pending Check</option>
                        <option value="verified">Verified on Nadakacheri</option>
                        <option value="mismatch">Mismatch / Invalid</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Decision Status
                      </label>
                      <select
                        value={draft.status}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [app.id]: {
                              ...draft,
                              status: e.target.value as ScholarshipStatus,
                            },
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      >
                        <option value="pending">Pending</option>
                        <option value="nadakacheri_verifying">Nadakacheri Verifying</option>
                        <option value="approved">Approved (Award Scholarship)</option>
                        <option value="info_requested">More Info Requested</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Tuition Waiver (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={draft.grantedWaiverPct}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [app.id]: {
                              ...draft,
                              grantedWaiverPct: Number(e.target.value) || 0,
                            },
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Validity Period
                      </label>
                      <input
                        type="text"
                        value={draft.validityLabel}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [app.id]: { ...draft, validityLabel: e.target.value },
                          }))
                        }
                        placeholder="Academic Year 2026-27"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="flex items-end pb-1">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={draft.aadhaarVerified}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [app.id]: { ...draft, aadhaarVerified: e.target.checked },
                            }))
                          }
                          className="h-4 w-4 rounded text-emerald-600"
                        />
                        Aadhaar Verified
                      </label>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={draft.founderNotes}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [app.id]: { ...draft, founderNotes: e.target.value },
                        }))
                      }
                      placeholder="Founder remarks (shown to student on status tracker)..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      {studentWhatsApp && (
                        <a
                          href={studentWhatsApp}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp Student
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={savingId === app.id}
                        onClick={() => handleSaveDecision(app.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingId === app.id ? 'Saving...' : 'Save Decision'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Direct Founder Scholarship Grant Modal */}
      {grantOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-emerald-600" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Directly Grant Scholarship to Student
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setGrantOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleDirectGrant} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Link Existing Registered Student (Optional)
                </label>
                <select
                  value={grantStudentUid}
                  onChange={(e) => {
                    const uid = e.target.value;
                    setGrantStudentUid(uid);
                    const found = students.find((s) => s.id === uid);
                    if (found) {
                      setGrantStudentName(found.name);
                      setGrantStudentEmail(found.email);
                    }
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="">-- Enter student details manually --</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Student Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={grantStudentName}
                    onChange={(e) => setGrantStudentName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Mobile / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={grantStudentPhone}
                    onChange={(e) => setGrantStudentPhone(e.target.value)}
                    placeholder="10-digit number"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Email
                  </label>
                  <input
                    type="email"
                    value={grantStudentEmail}
                    onChange={(e) => setGrantStudentEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Class / Course
                  </label>
                  <input
                    type="text"
                    value={grantGrade}
                    onChange={(e) => setGrantGrade(e.target.value)}
                    placeholder="e.g., Class 10 / PUC"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Scholarship Waiver (%) *
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={100}
                    required
                    value={grantWaiverPct}
                    onChange={(e) => setGrantWaiverPct(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Monthly Waiver Amount (₹ Optional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={grantMonthlyWaiver}
                    onChange={(e) => setGrantMonthlyWaiver(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Validity Label
                  </label>
                  <input
                    type="text"
                    value={grantValidity}
                    onChange={(e) => setGrantValidity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nadakacheri RD Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={grantRdNumber}
                    onChange={(e) => setGrantRdNumber(e.target.value.toUpperCase())}
                    placeholder="RD0038..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Category / Reason
                </label>
                <input
                  type="text"
                  value={grantCategory}
                  onChange={(e) => setGrantCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Founder Notes
                </label>
                <textarea
                  rows={2}
                  value={grantNotes}
                  onChange={(e) => setGrantNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setGrantOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={granting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {granting ? 'Granting...' : 'Award Scholarship Now'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
