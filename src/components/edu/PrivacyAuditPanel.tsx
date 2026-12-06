import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck,
  Loader2,
  Lock,
  Shield,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { AuthUser } from '../../types';

export const PrivacyAuditPanel: React.FC<{ user: AuthUser }> = ({ user }) => {
  const canViewLogs =
    user.role === 'founder' || user.role === 'institute' || user.role === 'teacher';

  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [consents, setConsents] = useState<any[]>([]);
  const [loading, setLoading] = useState(canViewLogs);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    if (!canViewLogs) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ auditLogs: any[]; recordingConsents: any[] }>(
        '/api/edu/privacy/audit-logs'
      );
      setAuditLogs(res.auditLogs || []);
      setConsents(res.recordingConsents || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load audit records.');
    } finally {
      setLoading(false);
    }
  }, [canViewLogs]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const handleDeletePersonalAiData = async () => {
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/edu/privacy/my-ai-data', { method: 'DELETE' });
      setConfirmDelete(false);
      setNotice('Your personal AI tutor messages and AI usage logs have been permanently deleted.');
      await loadLogs();
    } catch (e: any) {
      setError(e?.message || 'Failed to delete personal AI data.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Shield className="w-5 h-5 text-blue-600" />
          Privacy, Consent &amp; Security Controls
        </h2>
        <p className="text-sm text-slate-500">
          Role-based access control, institute-level isolation, recording consent tracking, and personal AI data deletion.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Active Protections Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <Lock className="w-4 h-4 text-blue-600" />
          <p className="text-sm font-bold text-slate-900">Institute Data Isolation</p>
          <p className="text-xs text-slate-600">
            All classrooms, reports, exams, and doubts enforce strict institute and enrollment boundaries on the server.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <FileCheck className="w-4 h-4 text-emerald-600" />
          <p className="text-sm font-bold text-slate-900">Explicit Recording Consent</p>
          <p className="text-xs text-slate-600">
            Session recording and Class-to-Notes conversion log verified teacher consent timestamps before processing.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <Trash2 className="w-4 h-4 text-red-600" />
          <p className="text-sm font-bold text-slate-900">Delete Personal AI Data</p>
          <p className="text-xs text-slate-600">
            Erase your Personal AI Tutor conversation history and AI activity logs at any time.
          </p>
          {!confirmDelete ? (
            <button
              onClick={() => setConfirmDelete(true)}
              className="mt-1 px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100"
            >
              Delete My AI Data
            </button>
          ) : (
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={handleDeletePersonalAiData}
                disabled={deleting}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Confirm Erase'}
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {canViewLogs && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Audit Logs */}
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              Security &amp; Academic Audit Log ({auditLogs.length})
            </h3>
            {loading ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 py-8 justify-center">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Loading audit records...
              </div>
            ) : auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No audit events recorded yet.</p>
            ) : (
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Action</th>
                      <th className="px-3 py-2 font-semibold">Role</th>
                      <th className="px-3 py-2 font-semibold">Target</th>
                      <th className="px-3 py-2 font-semibold">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {log.action.replace(/_/g, ' ')}
                        </td>
                        <td className="px-3 py-2 capitalize text-slate-600">{log.role}</td>
                        <td className="px-3 py-2 text-slate-600">
                          {log.targetType} {log.details ? `· ${log.details}` : ''}
                        </td>
                        <td className="px-3 py-2 text-slate-500">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recording Consents */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              Recording Consent Log ({consents.length})
            </h3>
            {consents.length === 0 ? (
              <p className="text-xs text-slate-500">No recording consents logged yet.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {consents.map((c) => (
                  <div key={c.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                    <p className="font-semibold text-slate-900">
                      {c.userName} ({c.role})
                    </p>
                    <p className="text-slate-500 mt-0.5">
                      Consent Confirmed · {new Date(c.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
