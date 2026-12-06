import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  ExternalLink,
  Loader2,
  Plus,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { UserRole } from '../../types';

interface TimetableSlot {
  id: string;
  classroomId: string | null;
  title: string;
  subject: string;
  teacherUid: string;
  teacherName: string;
  dayOfWeek: number; // 0=Sun..6=Sat
  startTime: string;
  endTime: string;
  roomLabel: string;
  meetUri: string;
}

const DAYS = [
  { id: 1, label: 'Monday', short: 'Mon' },
  { id: 2, label: 'Tuesday', short: 'Tue' },
  { id: 3, label: 'Wednesday', short: 'Wed' },
  { id: 4, label: 'Thursday', short: 'Thu' },
  { id: 5, label: 'Friday', short: 'Fri' },
  { id: 6, label: 'Saturday', short: 'Sat' },
  { id: 0, label: 'Sunday', short: 'Sun' },
];

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

interface SmartTimetablePanelProps {
  role: UserRole;
  onJoinClassroom?: (classroomId: string) => void;
}

export const SmartTimetablePanel: React.FC<SmartTimetablePanelProps> = ({
  role,
  onJoinClassroom,
}) => {
  const canEdit = role === 'founder' || role === 'institute' || role === 'teacher';
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [classrooms, setClassrooms] = useState<{ id: string; title: string; subject: string; meetUri: string }[]>([]);
  const [teachers, setTeachers] = useState<{ uid: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  // Add slot state
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Mathematics');
  const [classroomId, setClassroomId] = useState('');
  const [teacherUid, setTeacherUid] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [roomLabel, setRoomLabel] = useState('Room A');
  const [meetUri, setMeetUri] = useState('');
  const [saving, setSaving] = useState(false);

  // Live clock tick for Class Reminder Bell
  const [nowDate, setNowDate] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNowDate(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ttRes, dirRes] = await Promise.all([
        apiFetch<{ slots: TimetableSlot[] }>('/api/suite/timetable'),
        canEdit
          ? apiFetch<{ classrooms: any[]; teachers: any[] }>('/api/suite/directory')
          : Promise.resolve({ classrooms: [], teachers: [] }),
      ]);
      setSlots(ttRes.slots || []);
      setClassrooms(dirRes.classrooms || []);
      setTeachers(dirRes.teachers || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load timetable.');
    } finally {
      setLoading(false);
    }
  }, [canEdit]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Class Reminder Bell: alert for any class starting in <= 15 min OR currently live today
  const upcomingBell = useMemo(() => {
    const todayDay = nowDate.getDay();
    const curMin = nowDate.getHours() * 60 + nowDate.getMinutes();
    return slots
      .filter((s) => s.dayOfWeek === todayDay)
      .map((s) => {
        const start = parseMinutes(s.startTime);
        const end = parseMinutes(s.endTime);
        const diff = start - curMin;
        const isLive = curMin >= start && curMin <= end;
        return { slot: s, diff, isLive };
      })
      .filter((x) => x.isLive || (x.diff >= 0 && x.diff <= 15))
      .sort((a, b) => a.diff - b.diff);
  }, [slots, nowDate]);

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiFetch('/api/suite/timetable', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          subject: subject.trim(),
          classroomId: classroomId || undefined,
          teacherUid: teacherUid || undefined,
          dayOfWeek,
          startTime,
          endTime,
          roomLabel: roomLabel.trim(),
          meetUri: meetUri.trim(),
        }),
      });
      setShowAdd(false);
      setTitle('');
      setMeetUri('');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not add timetable slot.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSlot = async (id: string) => {
    try {
      await apiFetch(`/api/suite/timetable/${id}`, { method: 'DELETE' });
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not remove slot.');
    }
  };

  const todayDow = nowDate.getDay();

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            <CalendarClock className="h-4 w-4" />
            Smart Timetable &amp; Class Reminder Bell
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
            Weekly Class Schedule with Auto Clash Detection
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Prevents double-booked teacher periods and rings automatically 15 minutes before class starts.
          </p>
        </div>

        {canEdit && (
          <button
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Add Period
          </button>
        )}
      </div>

      {/* Live Class Reminder Bell Banner */}
      {upcomingBell.length > 0 && (
        <div className="space-y-2">
          {upcomingBell.map(({ slot, diff, isLive }) => (
            <div
              key={slot.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-800 dark:bg-amber-950/40"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500 text-white">
                  <BellRing className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                    {isLive ? 'Class In Progress Now:' : `Class Bell — Starts in ${diff} min:`} {slot.title}
                  </p>
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    {slot.startTime} – {slot.endTime} · {slot.teacherName} {slot.roomLabel ? `· ${slot.roomLabel}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {slot.meetUri && (
                  <a
                    href={slot.meetUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Video className="h-3.5 w-3.5" /> Join Google Meet
                  </a>
                )}
                {slot.classroomId && onJoinClassroom && (
                  <button
                    onClick={() => onJoinClassroom(slot.classroomId!)}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Open Studio
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Add Timetable Slot Form */}
      {showAdd && canEdit && (
        <form
          onSubmit={handleAddSlot}
          className="space-y-4 rounded-xl border border-blue-200 bg-blue-50/40 p-5 dark:border-blue-900/50 dark:bg-blue-950/20"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-900 dark:text-white">Schedule Timetable Period</h3>
            <button type="button" onClick={() => setShowAdd(false)} className="text-slate-500">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Link Classroom (Optional)</label>
              <select
                value={classroomId}
                onChange={(e) => {
                  const id = e.target.value;
                  setClassroomId(id);
                  const cls = classrooms.find((c) => c.id === id);
                  if (cls) {
                    if (!title) setTitle(cls.title);
                    if (cls.subject) setSubject(cls.subject);
                    if (cls.meetUri) setMeetUri(cls.meetUri);
                  }
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">-- Optional Classroom --</option>
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>{c.title} ({c.subject})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Class / Period Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Grade 10 Physics"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Subject</label>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            {teachers.length > 0 && (
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Teacher</label>
                <select
                  value={teacherUid}
                  onChange={(e) => setTeacherUid(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">Current Account</option>
                  {teachers.map((t) => (
                    <option key={t.uid} value={t.uid}>{t.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Day of Week</label>
              <select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {DAYS.map((d) => (
                  <option key={d.id} value={d.id}>{d.label}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Start *</label>
                <input
                  required
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">End *</label>
                <input
                  required
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Room / Batch Label</label>
              <input
                value={roomLabel}
                onChange={(e) => setRoomLabel(e.target.value)}
                placeholder="e.g., Batch A / Online"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Google Meet Link (Optional)</label>
              <input
                value={meetUri}
                onChange={(e) => setMeetUri(e.target.value)}
                placeholder="https://meet.google.com/xxx-xxxx-xxx"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold">Cancel</button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Period
            </button>
          </div>
        </form>
      )}

      {/* Weekly Timetable Grid */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-12 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading weekly timetable...
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {DAYS.map((day) => {
            const daySlots = slots.filter((s) => s.dayOfWeek === day.id);
            const isToday = day.id === todayDow;
            return (
              <div
                key={day.id}
                className={`rounded-xl border p-4 ${
                  isToday
                    ? 'border-blue-400 bg-blue-50/40 dark:border-blue-700 dark:bg-blue-950/20'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {day.label}
                  </h3>
                  {isToday && (
                    <span className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                      Today
                    </span>
                  )}
                </div>
                {daySlots.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">No classes scheduled</p>
                ) : (
                  <div className="space-y-2.5">
                    {daySlots.map((slot) => (
                      <div
                        key={slot.id}
                        className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-700 dark:bg-slate-800"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono text-[11px] font-bold text-blue-700 dark:text-blue-400">
                              {slot.startTime} – {slot.endTime}
                            </p>
                            <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                              {slot.title}
                            </p>
                            <p className="text-xs text-slate-500">
                              {slot.subject} · {slot.teacherName} {slot.roomLabel ? `· ${slot.roomLabel}` : ''}
                            </p>
                          </div>
                          {canEdit && (
                            <button
                              onClick={() => handleDeleteSlot(slot.id)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Delete period"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {slot.meetUri && (
                            <a
                              href={slot.meetUri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300"
                            >
                              <ExternalLink className="h-3 w-3" /> Google Meet
                            </a>
                          )}
                          {slot.classroomId && onJoinClassroom && (
                            <button
                              onClick={() => onJoinClassroom(slot.classroomId!)}
                              className="rounded-md bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300"
                            >
                              Join Class
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
