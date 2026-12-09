import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Building2,
  CheckCircle2,
  Flag,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { StatusBadge } from './StatusBadge';
import type { ConductReport, ParentComplianceStudent } from '../../types';

interface ConductGovernancePanelProps {
  mode: 'student' | 'institute' | 'founder';
}

const CATEGORY_LABELS: Record<string, string> = {
  poor_teaching: 'Teacher not teaching class properly',
  missed_classes: 'Teacher skipped / missed scheduled classes',
  abnormal_behavior: 'Institution / staff abnormal behavior',
  student_mistreatment: 'Improper behavior or mistreatment of students',
  other: 'Other policy / conduct violation',
};

export const ConductGovernancePanel: React.FC<ConductGovernancePanelProps> = ({ mode }) => {
  const [subTab, setSubTab] = useState<'reports' | 'parent_compliance'>('reports');
  const [reports, setReports] = useState<ConductReport[]>([]);
  const [complianceStudents, setComplianceStudents] = useState<ParentComplianceStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Student report submission state
  const [targets, setTargets] = useState<{
    teachers: { id: string; name: string; status: string }[];
    institutes: { id: string; name: string; status: string }[];
  }>({ teachers: [], institutes: [] });
  const [targetType, setTargetType] = useState<'teacher' | 'institute'>('teacher');
  const [targetId, setTargetId] = useState('');
  const [category, setCategory] = useState<string>('poor_teaching');
  const [severity, setSeverity] = useState<'low' | 'medium' | 'high' | 'critical'>('high');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Admin / Founder moderation note state per report
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [thresholdDays, setThresholdDays] = useState(7);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const promises: Promise<any>[] = [
        apiFetch<{ reports: ConductReport[] }>('/api/governance/conduct-reports'),
      ];
      if (mode === 'student') {
        promises.push(apiFetch<any>('/api/governance/report-targets'));
      } else {
        promises.push(
          apiFetch<{ students: ParentComplianceStudent[] }>('/api/governance/parent-report-compliance')
        );
      }
      const res = await Promise.all(promises);
      setReports(res[0]?.reports || []);
      if (mode === 'student') {
        const t = res[1] || { teachers: [], institutes: [] };
        setTargets(t);
        if (!targetId) {
          if (targetType === 'teacher' && t.teachers?.[0]?.id) setTargetId(t.teachers[0].id);
          else if (targetType === 'institute' && t.institutes?.[0]?.id) setTargetId(t.institutes[0].id);
        }
      } else {
        setComplianceStudents(res[1]?.students || []);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load conduct & compliance data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [mode]);

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await apiFetch('/api/governance/conduct-reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          category,
          severity,
          description,
        }),
      });
      setDescription('');
      setNotice(
        'Your conduct report has been submitted directly to the Platform Founder and Institution Admin for review.'
      );
      loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to submit conduct report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleModerateReport = async (
    reportId: string,
    action: 'under_review' | 'suspend_target' | 'resolved' | 'dismissed'
  ) => {
    setBusyId(reportId);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/governance/conduct-reports/${reportId}/action`, {
        method: 'PATCH',
        body: JSON.stringify({
          action,
          resolutionNotes: notesById[reportId] || '',
        }),
      });
      setNotice(
        action === 'suspend_target'
          ? 'Account suspended immediately and reporter notified.'
          : 'Conduct report updated.'
      );
      loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to process moderation action.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendParentWarning = async (studentUid?: string) => {
    setBusyId(studentUid || 'bulk_warn');
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ ok: boolean; warnedCount: number }>(
        '/api/governance/parent-report-compliance/warn',
        {
          method: 'POST',
          body: JSON.stringify(
            studentUid ? { studentUid } : { thresholdDays }
          ),
        }
      );
      setNotice(
        res.warnedCount > 0
          ? `Suspension warning sent for ${res.warnedCount} student(s) — notified Parent/Student, Institute Admin, and Founder.`
          : 'All active students have recent parent report reviews within the selected window.'
      );
      loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to send suspension warning.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSuspendStudent = async (studentUid: string) => {
    setBusyId(`susp_${studentUid}`);
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/governance/parent-report-compliance/suspend-student', {
        method: 'POST',
        body: JSON.stringify({ studentUid }),
      });
      setNotice('Student ID suspended due to unreviewed parent report. Parent, Admin, and Founder notified.');
      loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to suspend student.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnsuspend = async (targetTypeVal: 'teacher' | 'student' | 'institute', id: string) => {
    setBusyId(`unsusp_${id}`);
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/governance/unsuspend', {
        method: 'POST',
        body: JSON.stringify({ targetType: targetTypeVal, targetId: id }),
      });
      setNotice('Account reactivated.');
      loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to reactivate account.');
    } finally {
      setBusyId(null);
    }
  };

  const activeList = targetType === 'teacher' ? targets.teachers : targets.institutes;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {mode === 'student'
              ? 'Report Teacher or Institution Conduct'
              : mode === 'institute'
              ? 'Conduct Reports & Parent Report Compliance'
              : 'Platform Conduct, Suspensions & Parent Report Alerts'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {mode === 'student'
              ? 'If a teacher is not taking class properly or an institution behaves improperly with students, submit a formal report directly to Administration and the Founder.'
              : 'Review student conduct reports, suspend non-compliant teachers or institutions, and monitor parents who have not reviewed student reports.'}
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {mode !== 'student' && (
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('reports')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              subTab === 'reports'
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            Conduct Reports ({reports.filter((r) => r.status === 'open' || r.status === 'under_review').length} open)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('parent_compliance')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              subTab === 'parent_compliance'
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <BellRing className="h-3.5 w-3.5" />
            Parent Report Review & Suspension Alerts ({complianceStudents.filter((s) => s.lastReviewedAt === null || (s.daysSinceReview ?? 0) >= 7).length} unchecked)
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* STUDENT MODE: SUBMIT CONDUCT REPORT */}
      {mode === 'student' && (
        <form
          onSubmit={handleSubmitReport}
          className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            File a Formal Conduct Report
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Who are you reporting?
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTargetType('teacher');
                    setCategory('poor_teaching');
                    setTargetId(targets.teachers[0]?.id || '');
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    targetType === 'teacher'
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  Teacher
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetType('institute');
                    setCategory('abnormal_behavior');
                    setTargetId(targets.institutes[0]?.id || '');
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    targetType === 'institute'
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  Institution
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Select {targetType === 'teacher' ? 'Teacher' : 'Institution'}
              </label>
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">-- Choose {targetType === 'teacher' ? 'Teacher' : 'Institution'} --</option>
                {activeList.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} {item.status === 'suspended' ? '(Already Suspended)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Issue Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Severity
              </label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as any)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High — Urgent Review</option>
                <option value="critical">Critical — Immediate Suspension Review</option>
              </select>
            </div>
          </div>

          <div className="mt-3">
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Describe what happened (date, class, and details)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              required
              minLength={10}
              placeholder="Explain clearly if the teacher did not conduct the class properly or if institutional staff behaved inappropriately..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={submitting || !targetId}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              <Flag className="h-3.5 w-3.5" />
              {submitting ? 'Submitting Report...' : 'Submit Conduct Report'}
            </button>
          </div>
        </form>
      )}

      {/* CONDUCT REPORTS LIST */}
      {(mode === 'student' || subTab === 'reports') && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {mode === 'student' ? 'My Submitted Reports' : 'Submitted Conduct Reports'} ({reports.length})
          </h3>
          {loading ? (
            <p className="text-xs text-slate-500">Loading conduct reports...</p>
          ) : reports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              No conduct reports filed yet.
            </div>
          ) : (
            reports.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                        {r.targetType === 'institute' ? (
                          <Building2 className="h-3.5 w-3.5 text-amber-600" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                        )}
                        {r.targetType}: {r.targetName}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                          r.severity === 'critical' || r.severity === 'high'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                        }`}
                      >
                        {r.severity}
                      </span>
                      <StatusBadge
                        status={
                          r.status === 'suspended_target'
                            ? 'suspended'
                            : r.status === 'resolved' || r.status === 'dismissed'
                            ? 'approved'
                            : 'pending'
                        }
                        label={
                          r.status === 'suspended_target'
                            ? 'Target Suspended'
                            : r.status.replace(/_/g, ' ')
                        }
                      />
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {CATEGORY_LABELS[r.category] || r.category}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {r.description}
                    </p>
                    <p className="mt-1.5 text-[11px] text-slate-400">
                      Reported by {r.reporterName} ({r.reporterRole}) ·{' '}
                      {new Date(r.createdAt).toLocaleString()}
                    </p>
                    {r.resolutionNotes && (
                      <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <strong>Admin Action Note ({r.reviewedByName || 'Admin'}):</strong>{' '}
                        {r.resolutionNotes}
                      </div>
                    )}
                  </div>
                </div>

                {mode !== 'student' && (
                  <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <input
                      type="text"
                      value={notesById[r.id] || ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [r.id]: e.target.value }))
                      }
                      placeholder="Add investigation / suspension reason note..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      {(r.targetType === 'teacher' || mode === 'founder') &&
                        r.status !== 'suspended_target' && (
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => handleModerateReport(r.id, 'suspend_target')}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            <UserX className="h-3.5 w-3.5" />
                            Suspend {r.targetType === 'institute' ? 'Institution' : 'Teacher'}
                          </button>
                        )}
                      {r.status === 'suspended_target' &&
                        (r.targetType === 'teacher' || mode === 'founder') && (
                          <button
                            type="button"
                            disabled={busyId === `unsusp_${r.targetId}`}
                            onClick={() => handleUnsuspend(r.targetType, r.targetId)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Reactivate {r.targetType === 'institute' ? 'Institution' : 'Teacher'}
                          </button>
                        )}
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => handleModerateReport(r.id, 'under_review')}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        Mark Under Review
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => handleModerateReport(r.id, 'resolved')}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => handleModerateReport(r.id, 'dismissed')}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ADMIN & FOUNDER: PARENT REPORT COMPLIANCE & SUSPENSION WARNINGS */}
      {mode !== 'student' && subTab === 'parent_compliance' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
            <div className="text-xs text-amber-950 dark:text-amber-100">
              <p className="font-bold">Automated Parent Report Check & Suspension Warning Dispatch</p>
              <p className="mt-0.5 opacity-90">
                Notify Parents/Students, Institute Admin, and the Founder whenever a parent has not checked their child’s report within the threshold.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                Unchecked ≥
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={thresholdDays}
                  onChange={(e) => setThresholdDays(Number(e.target.value) || 0)}
                  className="w-16 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                days
              </label>
              <button
                type="button"
                disabled={busyId === 'bulk_warn'}
                onClick={() => handleSendParentWarning()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                <BellRing className="h-3.5 w-3.5" />
                {busyId === 'bulk_warn' ? 'Notifying...' : 'Send Warnings to All Unchecked'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Student</th>
                  {mode === 'founder' && <th className="px-4 py-3 font-semibold">Institution</th>}
                  <th className="px-4 py-3 font-semibold">Last Parent Report Check</th>
                  <th className="px-4 py-3 font-semibold">Student ID Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {complianceStudents.length === 0 ? (
                  <tr>
                    <td colSpan={mode === 'founder' ? 5 : 4} className="px-4 py-6 text-center text-slate-500">
                      No students found in scope yet.
                    </td>
                  </tr>
                ) : (
                  complianceStudents.map((st) => {
                    const isOverdue =
                      st.lastReviewedAt === null || (st.daysSinceReview ?? 0) >= thresholdDays;
                    return (
                      <tr key={st.studentUid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {st.studentName}
                          </div>
                          <div className="text-[11px] text-slate-500">{st.studentEmail}</div>
                        </td>
                        {mode === 'founder' && (
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {st.instituteName}
                          </td>
                        )}
                        <td className="px-4 py-3">
                          {st.lastReviewedAt ? (
                            <div>
                              <span
                                className={`font-semibold ${
                                  isOverdue ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {new Date(st.lastReviewedAt).toLocaleDateString()} ({st.daysSinceReview}d ago)
                              </span>
                            </div>
                          ) : (
                            <span className="font-semibold text-rose-600 dark:text-rose-400">
                              Never Reviewed by Parent
                            </span>
                          )}
                          {st.activeWarningsCount > 0 && (
                            <div className="mt-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              {st.activeWarningsCount} active suspension warning(s) sent
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            status={
                              st.studentStatus === 'active'
                                ? 'approved'
                                : st.studentStatus === 'suspended'
                                ? 'suspended'
                                : 'pending'
                            }
                            label={st.studentStatus}
                          />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === st.studentUid}
                              onClick={() => handleSendParentWarning(st.studentUid)}
                              className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300"
                            >
                              <BellRing className="h-3 w-3" /> Warn Parent & Admin
                            </button>
                            {st.studentStatus !== 'suspended' ? (
                              <button
                                type="button"
                                disabled={busyId === `susp_${st.studentUid}`}
                                onClick={() => handleSuspendStudent(st.studentUid)}
                                className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                              >
                                <UserX className="h-3 w-3" /> Suspend ID
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyId === `unsusp_${st.studentUid}`}
                                onClick={() => handleUnsuspend('student', st.studentUid)}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                <ShieldCheck className="h-3 w-3" /> Restore ID
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
