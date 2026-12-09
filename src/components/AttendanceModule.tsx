import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  Download,
  Printer,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { apiFetch, downloadCsvFile } from '../lib/api';
import { useEscapeKey } from '../lib/keyboardShortcuts';
import type { AttendanceRecord, AuthUser, Classroom } from '../types';

interface AttendanceModuleProps {
  user: AuthUser;
  classrooms: Classroom[];
  students?: { id: string; name: string; email: string }[];
}

export const AttendanceModule: React.FC<AttendanceModuleProps> = ({
  user,
  classrooms,
  students = [],
}) => {
  const isStaff = user.role !== 'student';
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filters
  const [selectedClass, setSelectedClass] = useState('all');
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'records' | 'monthly'>('records');

  // Manual marking modal
  const [showMarkModal, setShowMarkModal] = useState(false);
  const [markClassId, setMarkClassId] = useState(classrooms[0]?.id || '');
  const [markStudentUid, setMarkStudentUid] = useState('');
  const [markStudentName, setMarkStudentName] = useState('');
  const [markStudentEmail, setMarkStudentEmail] = useState('');
  const [markDate, setMarkDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [markStatus, setMarkStatus] = useState<'present' | 'absent' | 'late' | 'excused'>('present');
  const [markNotes, setMarkNotes] = useState('');

  useEscapeKey(showMarkModal, () => setShowMarkModal(false));

  const loadAttendance = async () => {
    setLoading(true);
    setError('');
    try {
      const url =
        selectedClass !== 'all'
          ? `/api/attendance?classroomId=${encodeURIComponent(selectedClass)}`
          : '/api/attendance';
      const data = await apiFetch<{ records: AttendanceRecord[] }>(url);
      setRecords(data.records || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load attendance records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAttendance();
  }, [selectedClass]);

  useEffect(() => {
    if (!markClassId && classrooms[0]?.id) setMarkClassId(classrooms[0].id);
  }, [classrooms, markClassId]);

  const filtered = useMemo(() => {
    return records.filter((r) => {
      if (r.role && r.role !== 'student') return false;
      if (selectedMonth && !r.sessionDate.startsWith(selectedMonth)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !r.participantName.toLowerCase().includes(q) &&
          !(r.participantEmail || '').toLowerCase().includes(q) &&
          !(r.classTitle || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [records, selectedMonth, search]);

  // Monthly grouped summary per student
  const monthlySummary = useMemo(() => {
    const map = new Map<
      string,
      { name: string; email: string; present: number; late: number; absent: number; excused: number; total: number }
    >();
    filtered.forEach((r) => {
      const key = r.participantEmail || r.participantName;
      const cur = map.get(key) || {
        name: r.participantName,
        email: r.participantEmail || '',
        present: 0,
        late: 0,
        absent: 0,
        excused: 0,
        total: 0,
      };
      cur.total += 1;
      if (r.status === 'present') cur.present += 1;
      else if (r.status === 'late') cur.late += 1;
      else if (r.status === 'absent') cur.absent += 1;
      else if (r.status === 'excused') cur.excused += 1;
      map.set(key, cur);
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [filtered]);

  const handleMarkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!markClassId || !markStudentName.trim()) return;
    setError('');
    try {
      await apiFetch('/api/attendance/manual', {
        method: 'POST',
        body: JSON.stringify({
          classroomId: markClassId,
          participantUid: markStudentUid,
          participantName: markStudentName.trim(),
          participantEmail: markStudentEmail.trim(),
          sessionDate: markDate,
          status: markStatus,
          notes: markNotes.trim(),
        }),
      });
      setShowMarkModal(false);
      setMarkStudentUid('');
      setMarkStudentName('');
      setMarkStudentEmail('');
      setMarkNotes('');
      setNotice('Attendance recorded.');
      await loadAttendance();
    } catch (err: any) {
      setError(err?.message || 'Failed to record attendance.');
    }
  };

  const handleStatusChange = async (id: string, nextStatus: string) => {
    try {
      await apiFetch(`/api/attendance/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setRecords((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status: nextStatus as AttendanceRecord['status'] } : r))
      );
    } catch (err: any) {
      setError(err?.message || 'Could not update status.');
    }
  };

  const exportCsv = () => {
    if (viewMode === 'monthly') {
      downloadCsvFile(
        `edu-by-deenjourney-attendance-monthly-${selectedMonth || 'all'}.csv`,
        ['Student', 'Email', 'Present', 'Late', 'Absent', 'Excused', 'Total Sessions', 'Attendance %'],
        monthlySummary.map((s) => [
          s.name,
          s.email,
          s.present,
          s.late,
          s.absent,
          s.excused,
          s.total,
          `${s.total ? Math.round(((s.present + s.late) / s.total) * 100) : 0}%`,
        ])
      );
    } else {
      downloadCsvFile(
        `edu-by-deenjourney-attendance-${selectedMonth || 'all'}.csv`,
        ['Date', 'Classroom', 'Participant', 'Email', 'Status', 'Source', 'Duration (min)', 'Notes'],
        filtered.map((r) => [
          r.sessionDate,
          r.classTitle || r.classroomId,
          r.participantName,
          r.participantEmail,
          r.status,
          r.source === 'manual' ? 'Teacher Manual' : 'Live Studio Presence',
          Math.round(r.durationSeconds / 60),
          r.notes || '',
        ])
      );
    }
  };

  const studentOverallPct = useMemo(() => {
    if (filtered.length === 0) return 0;
    const attended = filtered.filter((r) => r.status === 'present' || r.status === 'late').length;
    return Math.round((attended / filtered.length) * 100);
  }, [filtered]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Attendance & Monthly Reports
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Recorded from verified live Studio presence or manual teacher roll-call (never auto-marked from Meet link clicks).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          {isStaff && (
            <button
              type="button"
              onClick={() => setShowMarkModal(true)}
              disabled={classrooms.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
            >
              <Plus className="h-4 w-4" />
              Mark Attendance
            </button>
          )}
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel (CSV)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      {!isStaff && (
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Monthly Attendance Rate</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {studentOverallPct}%
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Sessions Attended</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
              {filtered.filter((r) => r.status === 'present' || r.status === 'late').length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500">Absences</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-rose-700 tabular-nums dark:text-rose-400">
              {filtered.filter((r) => r.status === 'absent').length}
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 no-print dark:border-slate-800 dark:bg-slate-900">
        <div className="relative flex-1 min-w-44">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by student or class..."
            className="w-full rounded-lg border border-slate-200 py-1.5 pr-3 pl-9 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
        <select
          value={selectedClass}
          onChange={(e) => setSelectedClass(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="all">All Classrooms</option>
          {classrooms.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        <input
          type="month"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
        {isStaff && (
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode('records')}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                viewMode === 'records'
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Daily Log
            </button>
            <button
              type="button"
              onClick={() => setViewMode('monthly')}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                viewMode === 'monthly'
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Monthly Summary
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Loading attendance...</p>
      ) : viewMode === 'monthly' && isStaff ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3 text-right">Present</th>
                <th className="px-4 py-3 text-right">Late</th>
                <th className="px-4 py-3 text-right">Absent</th>
                <th className="px-4 py-3 text-right">Excused</th>
                <th className="px-4 py-3 text-right">Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {monthlySummary.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                    No attendance records for {selectedMonth}.
                  </td>
                </tr>
              ) : (
                monthlySummary.map((row) => {
                  const pct = row.total ? Math.round(((row.present + row.late) / row.total) * 100) : 0;
                  return (
                    <tr key={row.email || row.name}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{row.name}</p>
                        <p className="text-xs text-slate-500">{row.email}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {row.present}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {row.late}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                        {row.absent}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.excused}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {pct}%
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Classroom</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    <CalendarCheck className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                    No attendance records found for this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((rec) => (
                  <tr key={rec.id}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {rec.sessionDate}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {rec.participantName}
                      </p>
                      <p className="text-xs text-slate-500">{rec.participantEmail}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                      {rec.classTitle || 'Classroom'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {rec.source === 'manual' ? 'Teacher Roll-Call' : 'Live Studio'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                      {rec.durationSeconds > 0 ? `${Math.max(1, Math.round(rec.durationSeconds / 60))}m` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {isStaff ? (
                        <select
                          value={rec.status}
                          onChange={(e) => handleStatusChange(rec.id, e.target.value)}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <option value="present">Present</option>
                          <option value="late">Late</option>
                          <option value="absent">Absent</option>
                          <option value="excused">Excused</option>
                          <option value="left_early">Left Early</option>
                        </select>
                      ) : (
                        <span className="text-xs font-medium capitalize text-slate-700 dark:text-slate-200">
                          {rec.status.replace('_', ' ')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Manual Attendance Modal */}
      {showMarkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Mark Student Attendance
              </h3>
              <button type="button" onClick={() => setShowMarkModal(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleMarkSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Classroom
                </label>
                <select
                  value={markClassId}
                  onChange={(e) => setMarkClassId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  required
                >
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              {students.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Pick Registered Student (or type below)
                  </label>
                  <select
                    value={markStudentUid}
                    onChange={(e) => {
                      const st = students.find((s) => s.id === e.target.value);
                      setMarkStudentUid(e.target.value);
                      if (st) {
                        setMarkStudentName(st.name);
                        setMarkStudentEmail(st.email);
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">-- Enter manually --</option>
                    {students.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.email})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Student Name
                </label>
                <input
                  type="text"
                  required
                  value={markStudentName}
                  onChange={(e) => setMarkStudentName(e.target.value)}
                  placeholder="Student full name"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Student Email (Optional)
                </label>
                <input
                  type="email"
                  value={markStudentEmail}
                  onChange={(e) => setMarkStudentEmail(e.target.value)}
                  placeholder="student@school.edu"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Date
                  </label>
                  <input
                    type="date"
                    value={markDate}
                    onChange={(e) => setMarkDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Status
                  </label>
                  <select
                    value={markStatus}
                    onChange={(e) => setMarkStatus(e.target.value as any)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="present">Present</option>
                    <option value="late">Late</option>
                    <option value="absent">Absent</option>
                    <option value="excused">Excused</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notes
                </label>
                <input
                  type="text"
                  value={markNotes}
                  onChange={(e) => setMarkNotes(e.target.value)}
                  placeholder="Optional remark"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMarkModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-blue-600"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
