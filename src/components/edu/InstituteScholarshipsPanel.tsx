import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Download,
  FileSpreadsheet,
  Filter,
  GraduationCap,
  RotateCcw,
  Search,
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
import { NadakacheriStatusChip, ScholarshipStatusBadge } from './ScholarshipStatusBadge';
import type { ScholarshipApplication, ScholarshipStatus } from '../../types';

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export const InstituteScholarshipsPanel: React.FC = () => {
  const [applications, setApplications] = useState<ScholarshipApplication[]>([]);
  const [instituteName, setInstituteName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [exportingMode, setExportingMode] = useState<'' | 'beneficiaries' | 'verified' | 'filtered'>('');

  const [statusFilter, setStatusFilter] = useState<'all' | ScholarshipStatus>('all');
  const [incomeFilter, setIncomeFilter] = useState<IncomeBracketFilter>('all');
  const [scoreFilter, setScoreFilter] = useState<AcademicScoreFilter>('all');
  const [search, setSearch] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        instituteName?: string;
        applications: ScholarshipApplication[];
      }>('/api/institute/scholarships');
      setApplications(res.applications || []);
      if (res.instituteName) setInstituteName(res.instituteName);
    } catch (err: any) {
      setError(err?.message || 'Unable to load institute scholarship records.');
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
    const approved = applications.filter((a) => a.status === 'approved').length;
    const verified = applications.filter(
      (a) => a.status === 'approved' || a.nadakacheriStatus === 'verified'
    ).length;
    const pending = applications.filter(
      (a) => a.status === 'pending' || a.status === 'nadakacheri_verifying'
    ).length;
    return { total: applications.length, approved, verified, pending };
  }, [applications]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!matchesIncomeBracket(a.annualFamilyIncome, incomeFilter)) return false;
      if (!matchesAcademicScore(a.previousPercentage, scoreFilter)) return false;
      if (!q) return true;
      return (
        a.studentName.toLowerCase().includes(q) ||
        a.applicationCode.toLowerCase().includes(q) ||
        a.awardCode.toLowerCase().includes(q) ||
        a.nadakacheriRdNumber.toLowerCase().includes(q) ||
        a.casteCategory.toLowerCase().includes(q)
      );
    });
  }, [applications, statusFilter, incomeFilter, scoreFilter, search]);

  const hasActiveFilters =
    statusFilter !== 'all' ||
    incomeFilter !== 'all' ||
    scoreFilter !== 'all' ||
    search.trim().length > 0;

  const resetFilters = () => {
    setStatusFilter('all');
    setIncomeFilter('all');
    setScoreFilter('all');
    setSearch('');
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

      const fallback = `institute-${mode}-scholarships.csv`;
      const result = await downloadAuthenticatedCsv(
        `/api/scholarships/export-csv?${params.toString()}`,
        fallback
      );
      flashNotice(
        `Exported ${result.rowCount ?? 0} scholarship record${result.rowCount === 1 ? '' : 's'} to ${result.fileName}.`
      );
    } catch (err: any) {
      setError(err?.message || 'Could not export scholarship CSV report.');
    } finally {
      setExportingMode('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & CSV Export Actions */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Scholarships &amp; Beneficiary Reports
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              View Nadakacheri-verified scholarship applications and approved tuition waiver beneficiaries linked to{' '}
              <strong className="text-slate-700 dark:text-slate-200">
                {instituteName || 'your institution'}
              </strong>
              , and download formatted CSV reports for fee reconciliation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingMode !== ''}
              onClick={() => handleExportCsv('beneficiaries')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {exportingMode === 'beneficiaries'
                ? 'Exporting...'
                : 'Export Beneficiaries CSV'}
            </button>
            <button
              type="button"
              disabled={exportingMode !== ''}
              onClick={() => handleExportCsv('verified')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              {exportingMode === 'verified' ? 'Exporting...' : 'Export Verified CSV'}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                disabled={exportingMode !== ''}
                onClick={() => handleExportCsv('filtered')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-60 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
              >
                <Download className="h-3.5 w-3.5" />
                {exportingMode === 'filtered' ? 'Exporting...' : 'Export Filtered CSV'}
              </button>
            )}
          </div>
        </div>

        {/* KPI Cards */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-[11px] font-semibold text-slate-500">Total Linked</p>
            <p className="mt-0.5 font-mono text-xl font-bold text-slate-900 dark:text-white">
              {stats.total}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
              Approved Beneficiaries
            </p>
            <p className="mt-0.5 font-mono text-xl font-bold text-emerald-900 dark:text-emerald-200">
              {stats.approved}
            </p>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-900/50 dark:bg-blue-950/20">
            <p className="text-[11px] font-semibold text-blue-800 dark:text-blue-300">
              Nadakacheri Verified
            </p>
            <p className="mt-0.5 font-mono text-xl font-bold text-blue-900 dark:text-blue-200">
              {stats.verified}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
            <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              Pending Founder Review
            </p>
            <p className="mt-0.5 font-mono text-xl font-bold text-amber-900 dark:text-amber-200">
              {stats.pending}
            </p>
          </div>
        </div>
      </div>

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

      {/* Filter Bar */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Search Student / Code
            </label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, award code, RD no..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <Filter className="h-3 w-3 text-emerald-600" />
              Income Bracket
            </label>
            <select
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
            <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <GraduationCap className="h-3 w-3 text-blue-600" />
              Academic Score
            </label>
            <select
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
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Status
            </label>
            <div className="mt-1 flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | ScholarshipStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="all">All Statuses</option>
                <option value="approved">Approved Beneficiaries</option>
                <option value="nadakacheri_verifying">Nadakacheri Verifying</option>
                <option value="pending">Pending Review</option>
                <option value="info_requested">Info Requested</option>
                <option value="rejected">Rejected</option>
              </select>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Reset filters"
                  className="shrink-0 rounded-lg border border-slate-300 bg-slate-50 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Applications List */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Institute Scholarship Records ({filtered.length}
            {hasActiveFilters ? ` of ${applications.length}` : ''})
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Private Aadhaar &amp; certificate uploads stay restricted to Founder Admin
          </span>
        </div>

        {loading ? (
          <p className="py-8 text-center text-xs text-slate-500">Loading scholarship records...</p>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center">
            <Award className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
              {applications.length === 0
                ? 'No scholarship applications linked to your institute yet'
                : 'No records match the selected filters'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {applications.length === 0
                ? 'When enrolled students apply for scholarships or receive Founder tuition waivers, they will appear here for fee waiver tracking and CSV export.'
                : 'Reset filters to view all scholarship records for your institute.'}
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {filtered.map((app) => (
              <div
                key={app.id}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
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
                    <h4 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                      {app.studentName}
                    </h4>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {app.gradeOrCourse || 'Student'} · {app.casteCategory || 'General'}
                      {app.annualFamilyIncome > 0
                        ? ` · Income: ${formatInr(app.annualFamilyIncome)}/yr`
                        : ''}
                      {app.previousPercentage > 0 ? ` · Score: ${app.previousPercentage}%` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <NadakacheriStatusChip status={app.nadakacheriStatus} />
                    <ScholarshipStatusBadge status={app.status} size="md" />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                  {app.nadakacheriRdNumber && (
                    <span>
                      RD No: <strong className="font-mono">{app.nadakacheriRdNumber}</strong>
                    </span>
                  )}
                  <span>
                    Aadhaar: <strong>{app.aadhaarVerified ? 'Verified' : 'Pending'}</strong>
                  </span>
                  {app.status === 'approved' && (
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      Waiver: {app.grantedWaiverPct}%
                      {app.grantedMonthlyWaiver > 0
                        ? ` (${formatInr(app.grantedMonthlyWaiver)}/mo)`
                        : ''}
                      {app.validityLabel ? ` · ${app.validityLabel}` : ''}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
