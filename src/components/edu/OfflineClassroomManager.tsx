import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CloudOff,
  Download,
  Loader2,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { loadBoardOffline, saveBoardOffline } from '../../utils/offlineBoardCache';
import type { AuthUser, Classroom } from '../../types';

const ATT_QUEUE_KEY = 'deskboard_offline_att_queue_v1';
const HW_QUEUE_KEY = 'deskboard_offline_hw_queue_v1';
const NOTES_CACHE_KEY = 'deskboard_offline_notes_v1';

interface ConflictItem {
  kind: string;
  id: string;
  title: string;
  localUpdatedAt: number;
  serverUpdatedAt: number;
  serverSummary: string;
}

export const OfflineClassroomManager: React.FC<{ user: AuthUser; classrooms: Classroom[] }> = ({
  user,
  classrooms,
}) => {
  const isTeacher = user.role === 'teacher' || user.role === 'institute' || user.role === 'founder';

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [cachedNotes, setCachedNotes] = useState<any[]>([]);
  const [attendanceQueue, setAttendanceQueue] = useState<any[]>([]);
  const [homeworkQueue, setHomeworkQueue] = useState<any[]>([]);
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);

  // Offline quick-draft forms for teachers
  const [attClassId, setAttClassId] = useState(classrooms[0]?.id || '');
  const [attStudentName, setAttStudentName] = useState('');
  const [attStatus, setAttStatus] = useState<'present' | 'absent' | 'late' | 'excused'>('present');

  const [hwClassId, setHwClassId] = useState(classrooms[0]?.id || '');
  const [hwTitle, setHwTitle] = useState('');
  const [hwDesc, setHwDesc] = useState('');

  const [syncing, setSyncing] = useState(false);
  const [caching, setCaching] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (classrooms.length > 0) {
      if (!attClassId) setAttClassId(classrooms[0].id);
      if (!hwClassId) setHwClassId(classrooms[0].id);
    }
  }, [classrooms, attClassId, hwClassId]);

  const reloadLocalCaches = () => {
    try {
      setCachedNotes(JSON.parse(localStorage.getItem(NOTES_CACHE_KEY) || '[]'));
      setAttendanceQueue(JSON.parse(localStorage.getItem(ATT_QUEUE_KEY) || '[]'));
      setHomeworkQueue(JSON.parse(localStorage.getItem(HW_QUEUE_KEY) || '[]'));
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    reloadLocalCaches();
  }, []);

  const handleDownloadNotesAndBoards = async () => {
    setCaching(true);
    setError(null);
    setNotice(null);
    try {
      const notesRes = await apiFetch<{ notes: any[] }>('/api/edu/notes');
      localStorage.setItem(
        NOTES_CACHE_KEY,
        JSON.stringify((notesRes.notes || []).slice(0, 30).map((n) => ({ ...n, cachedAt: Date.now() })))
      );

      let boardsCached = 0;
      for (const cls of classrooms.slice(0, 5)) {
        try {
          const bRes = await apiFetch<any>(`/api/classrooms/${encodeURIComponent(cls.id)}/board`);
          if (bRes?.pages) {
            await saveBoardOffline(cls.id, bRes.pages, bRes.surface || 'whiteboard', bRes.customBgColor || '#FFFFFF');
            boardsCached += 1;
          }
        } catch {
          // skip individual failure
        }
      }
      reloadLocalCaches();
      setNotice(
        `Cached ${(notesRes.notes || []).length} lesson note(s) and ${boardsCached} whiteboard(s) locally for offline access.`
      );
    } catch (e: any) {
      setError(e?.message || 'Could not download offline materials. Check your internet connection.');
    } finally {
      setCaching(false);
    }
  };

  const handleQueueAttendance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!attClassId || !attStudentName.trim()) return;
    const item = {
      localId: `loc_att_${Date.now()}`,
      classroomId: attClassId,
      participantName: attStudentName.trim(),
      status: attStatus,
      sessionDate: new Date().toISOString().slice(0, 10),
      createdAt: Date.now(),
    };
    const next = [item, ...attendanceQueue];
    localStorage.setItem(ATT_QUEUE_KEY, JSON.stringify(next));
    setAttendanceQueue(next);
    setAttStudentName('');
    setNotice('Attendance saved locally in offline queue. Sync whenever you are online.');
  };

  const handleQueueHomework = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hwClassId || !hwTitle.trim()) return;
    const item = {
      localId: `loc_hw_${Date.now()}`,
      classroomId: hwClassId,
      title: hwTitle.trim(),
      description: hwDesc.trim(),
      questions: [],
      dueDate: Date.now() + 3 * 86400_000,
      maxMarks: 50,
      createdAt: Date.now(),
    };
    const next = [item, ...homeworkQueue];
    localStorage.setItem(HW_QUEUE_KEY, JSON.stringify(next));
    setHomeworkQueue(next);
    setHwTitle('');
    setHwDesc('');
    setNotice('Homework draft saved locally. Sync to publish to your classroom.');
  };

  const runSync = async (forceOverwriteBoardIds: string[] = []) => {
    if (!isOnline) {
      setError('You are currently offline. Reconnect to sync queued items.');
      return;
    }
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      // Collect locally cached boards for teacher sync check
      const boardsPayload: any[] = [];
      if (isTeacher) {
        for (const cls of classrooms.slice(0, 5)) {
          const cached = await loadBoardOffline(cls.id);
          if (cached) {
            boardsPayload.push({
              classroomId: cls.id,
              pages: cached.pages,
              surface: cached.surface,
              customBgColor: cached.customBgColor,
              savedAt: cached.savedAt,
              baseUpdatedAt: cached.savedAt,
              forceOverwrite: forceOverwriteBoardIds.includes(cls.id),
            });
          }
        }
      }

      const res = await apiFetch<{ synced: any[]; conflicts: ConflictItem[] }>('/api/edu/offline/sync', {
        method: 'POST',
        body: JSON.stringify({
          boards: forceOverwriteBoardIds.length > 0 ? boardsPayload.filter((b) => forceOverwriteBoardIds.includes(b.classroomId)) : [],
          attendanceDrafts: attendanceQueue,
          homeworkDrafts: homeworkQueue,
        }),
      });

      const syncedAttIds = new Set(res.synced.filter((s) => s.kind === 'attendance').map((s) => s.id));
      const syncedHwIds = new Set(res.synced.filter((s) => s.kind === 'homework').map((s) => s.id));

      const remainingAtt = attendanceQueue.filter((a) => !syncedAttIds.has(a.localId));
      const remainingHw = homeworkQueue.filter((h) => !syncedHwIds.has(h.localId));

      localStorage.setItem(ATT_QUEUE_KEY, JSON.stringify(remainingAtt));
      localStorage.setItem(HW_QUEUE_KEY, JSON.stringify(remainingHw));
      setAttendanceQueue(remainingAtt);
      setHomeworkQueue(remainingHw);
      setConflicts(res.conflicts || []);
      setNotice(
        `Synced ${res.synced.length} item(s). ${
          res.conflicts?.length ? `${res.conflicts.length} conflict(s) require your choice below.` : 'All caught up!'
        }`
      );
    } catch (e: any) {
      setError(e?.message || 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const resolveKeepServer = async (conflict: ConflictItem) => {
    try {
      const bRes = await apiFetch<any>(`/api/classrooms/${encodeURIComponent(conflict.id)}/board`);
      if (bRes?.pages) {
        await saveBoardOffline(conflict.id, bRes.pages, bRes.surface || 'whiteboard', bRes.customBgColor || '#FFFFFF');
      }
      setConflicts((prev) => prev.filter((c) => c.id !== conflict.id));
      setNotice(`Kept newer server board for "${conflict.title}" and updated local cache.`);
    } catch (e: any) {
      setError(e?.message || 'Failed to pull server version.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <CloudOff className="w-5 h-5 text-blue-600" />
            Offline Classroom Mode
          </h2>
          <p className="text-sm text-slate-500">
            Cache lesson notes and whiteboards for low-connectivity classes, draft attendance/homework offline, and sync safely.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
              isOnline
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-300'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {isOnline ? 'Online' : 'Offline Mode Active'}
          </span>

          <button
            onClick={handleDownloadNotesAndBoards}
            disabled={caching || !isOnline}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            {caching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Cache Notes &amp; Boards Locally
          </button>

          {isTeacher && (
            <button
              onClick={() => runSync()}
              disabled={syncing || !isOnline || (attendanceQueue.length === 0 && homeworkQueue.length === 0)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Sync Queued Items ({attendanceQueue.length + homeworkQueue.length})
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Conflict Resolution Panel */}
      {conflicts.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            Sync Conflicts Detected — Choose Which Version to Keep
          </h3>
          {conflicts.map((c) => (
            <div
              key={c.id}
              className="bg-white border border-amber-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-bold text-slate-900">{c.title}</p>
                <p className="text-xs text-slate-600">
                  Local saved {new Date(c.localUpdatedAt).toLocaleString()} · Server: {c.serverSummary}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => resolveKeepServer(c)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Keep Server Version
                </button>
                <button
                  onClick={() => runSync([c.id])}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
                >
                  Overwrite with Offline Version
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Teacher Offline Attendance & Homework Queues */}
      {isTeacher && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={handleQueueAttendance}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900">Record Offline Attendance</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={attClassId}
                onChange={(e) => setAttClassId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                required
              >
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              <select
                value={attStatus}
                onChange={(e) => setAttStatus(e.target.value as any)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="present">Present</option>
                <option value="late">Late</option>
                <option value="absent">Absent</option>
                <option value="excused">Excused</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={attStudentName}
                onChange={(e) => setAttStudentName(e.target.value)}
                placeholder="Student name..."
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm"
                required
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                Queue Offline
              </button>
            </div>

            {attendanceQueue.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-xs font-bold text-slate-500">
                  Pending Sync ({attendanceQueue.length})
                </p>
                {attendanceQueue.map((item) => (
                  <div
                    key={item.localId}
                    className="flex items-center justify-between text-xs p-2 rounded bg-slate-50 border border-slate-200"
                  >
                    <span>
                      <strong>{item.participantName}</strong> — {item.status} ({item.sessionDate})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = attendanceQueue.filter((x) => x.localId !== item.localId);
                        localStorage.setItem(ATT_QUEUE_KEY, JSON.stringify(next));
                        setAttendanceQueue(next);
                      }}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </form>

          <form
            onSubmit={handleQueueHomework}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900">Draft Offline Homework</h3>
            <select
              value={hwClassId}
              onChange={(e) => setHwClassId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              required
            >
              {classrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={hwTitle}
              onChange={(e) => setHwTitle(e.target.value)}
              placeholder="Homework title..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              required
            />
            <textarea
              rows={2}
              value={hwDesc}
              onChange={(e) => setHwDesc(e.target.value)}
              placeholder="Instructions or problem numbers..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                Save Draft Offline
              </button>
            </div>

            {homeworkQueue.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-xs font-bold text-slate-500">Pending Sync ({homeworkQueue.length})</p>
                {homeworkQueue.map((hw) => (
                  <div
                    key={hw.localId}
                    className="flex items-center justify-between text-xs p-2 rounded bg-slate-50 border border-slate-200"
                  >
                    <span className="font-medium text-slate-800">{hw.title}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = homeworkQueue.filter((x) => x.localId !== hw.localId);
                        localStorage.setItem(HW_QUEUE_KEY, JSON.stringify(next));
                        setHomeworkQueue(next);
                      }}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </form>
        </div>
      )}

      {/* Offline Cached Lesson Notes */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-blue-600" />
          Offline Downloaded Lesson Notes ({cachedNotes.length})
        </h3>
        {cachedNotes.length === 0 ? (
          <p className="text-xs text-slate-500">
            Click “Cache Notes &amp; Boards Locally” while online to read your study notes without internet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {cachedNotes.map((n) => (
              <div key={n.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <p className="text-sm font-bold text-slate-900">{n.title}</p>
                <p className="text-xs text-slate-500">
                  {n.classTitle} · {n.subject}
                </p>
                <p className="text-xs text-slate-700 leading-relaxed">{n.summary}</p>
                {n.revisionNotes && (
                  <p className="text-xs text-blue-800 pt-1">
                    <strong>Revision:</strong> {n.revisionNotes}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
