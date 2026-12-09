import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Loader2,
  Mail,
  MessageCircle,
  Send,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { UserRole } from '../../types';

interface ParentAlertItem {
  id: string;
  studentUid: string;
  studentName: string;
  teacherUid: string;
  teacherName: string;
  alertType: 'weekly_digest' | 'absence' | 'homework' | 'marks' | 'fee_due';
  title: string;
  message: string;
  whatsappText: string;
  createdAt: number;
}

interface ParentAlertsPanelProps {
  role: UserRole;
}

const ALERT_TYPES = [
  { id: 'weekly_digest', label: 'Weekly AI Digest' },
  { id: 'absence', label: 'Absence Alert' },
  { id: 'homework', label: 'Homework Reminder' },
  { id: 'marks', label: 'Test Marks Update' },
  { id: 'fee_due', label: 'Fee Due Notice' },
] as const;

export const ParentAlertsPanel: React.FC<ParentAlertsPanelProps> = ({ role }) => {
  const canSend = role === 'founder' || role === 'institute' || role === 'teacher';
  const visibleAlertTypes =
    role === 'teacher' ? ALERT_TYPES.filter((t) => t.id !== 'fee_due') : ALERT_TYPES;
  const [students, setStudents] = useState<{ uid: string; name: string; email: string }[]>([]);
  const [alerts, setAlerts] = useState<ParentAlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Composer state
  const [studentUid, setStudentUid] = useState('');
  const [alertType, setAlertType] = useState<ParentAlertItem['alertType']>('weekly_digest');
  const [teacherNote, setTeacherNote] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [whatsappText, setWhatsappText] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [alertsRes, dirRes] = await Promise.all([
        apiFetch<{ alerts: ParentAlertItem[] }>('/api/suite/parent-alerts'),
        canSend
          ? apiFetch<{ students: { uid: string; name: string; email: string }[] }>('/api/suite/directory')
          : Promise.resolve({ students: [] }),
      ]);
      setAlerts(alertsRes.alerts || []);
      setStudents(dirRes.students || []);
      if (canSend && !studentUid && dirRes.students?.length > 0) {
        setStudentUid(dirRes.students[0].uid);
        setParentEmail(dirRes.students[0].email || '');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not load parent alerts.');
    } finally {
      setLoading(false);
    }
  }, [canSend, studentUid]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleGenerateAiDraft = async () => {
    if (!studentUid) {
      setError('Select a student first.');
      return;
    }
    setDrafting(true);
    setError('');
    try {
      const res = await apiFetch<{ title: string; message: string; whatsappText: string }>(
        '/api/suite/parent-alerts/generate-digest',
        {
          method: 'POST',
          body: JSON.stringify({ studentUid, alertType, teacherNote }),
        }
      );
      setTitle(res.title || '');
      setMessage(res.message || '');
      setWhatsappText(res.whatsappText || res.message || '');
    } catch (err: any) {
      setError(err?.message || 'Could not generate AI parent digest.');
    } finally {
      setDrafting(false);
    }
  };

  const handleSaveAndSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentUid || !title.trim() || !message.trim()) {
      setError('Student, subject title, and message are required.');
      return;
    }
    setSending(true);
    setError('');
    try {
      await apiFetch('/api/suite/parent-alerts', {
        method: 'POST',
        body: JSON.stringify({
          studentUid,
          alertType,
          title: title.trim(),
          message: message.trim(),
          whatsappText: (whatsappText || message).trim(),
        }),
      });
      setToast('Saved to Parent Connect & student notifications! Use WhatsApp or Email below to send externally.');
      setTimeout(() => setToast(''), 4500);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not save parent alert.');
    } finally {
      setSending(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2200);
  };

  const buildWhatsappHref = (text: string, phone = '') => {
    const cleanPhone = phone.replace(/[^\d]/g, '');
    const encoded = encodeURIComponent(text);
    return cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
  };

  const buildMailtoHref = (subject: string, body: string, email = '') => {
    return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
          <MessageCircle className="h-4 w-4" />
          WhatsApp / Email Parent Alerts &amp; Weekly Digest
        </div>
        <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
          {canSend ? 'Instant Parent Alerts & AI Weekly Progress Digests' : 'Parent Alerts & Weekly Progress Digests'}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          {canSend
            ? role === 'teacher'
              ? 'Auto-draft factual weekly parent updates from real attendance, homework & marks, then publish to Parent Connect or share via WhatsApp/Email in one click.'
              : 'Auto-draft factual weekly parent updates from real attendance, homework, marks & fee invoices, then publish to Parent Connect or share via WhatsApp/Email in one click.'
            : 'All official alerts, absence notifications, and weekly academic digests sent by teachers and institute admins.'}
        </p>
      </div>

      {toast && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
          {toast}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Teacher / Institute Composer */}
      {canSend && (
        <form
          onSubmit={handleSaveAndSend}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Student *</label>
              <select
                value={studentUid}
                onChange={(e) => {
                  const uid = e.target.value;
                  setStudentUid(uid);
                  const st = students.find((s) => s.uid === uid);
                  if (st) setParentEmail(st.email || '');
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">-- Select student --</option>
                {students.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Alert Type</label>
              <select
                value={alertType}
                onChange={(e) => setAlertType(e.target.value as any)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {visibleAlertTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Parent WhatsApp Phone (Optional)</label>
              <input
                value={parentPhone}
                onChange={(e) => setParentPhone(e.target.value)}
                placeholder="e.g., 919876543210"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Parent Email (Optional)</label>
              <input
                value={parentEmail}
                onChange={(e) => setParentEmail(e.target.value)}
                placeholder="parent@email.com"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[220px]">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Optional Teacher Remark (included in AI draft)
              </label>
              <input
                value={teacherNote}
                onChange={(e) => setTeacherNote(e.target.value)}
                placeholder="e.g., Great focus in Physics lab today; please practice chapter 4 numericals."
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <button
              type="button"
              onClick={handleGenerateAiDraft}
              disabled={drafting || !studentUid}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {drafting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              Draft with AI from Real Records
            </button>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Subject / Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Weekly Progress Digest — Grade 10"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <label className="block pt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Portal &amp; Email Message *
              </label>
              <textarea
                required
                rows={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write or auto-draft the parent update message..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                WhatsApp Formatted Version
              </label>
              <textarea
                rows={7}
                value={whatsappText}
                onChange={(e) => setWhatsappText(e.target.value)}
                placeholder="Formatted with *bold* labels for instant WhatsApp sharing..."
                className="w-full rounded-lg border border-slate-200 bg-emerald-50/40 px-3 py-2 text-xs leading-relaxed dark:border-slate-700 dark:bg-emerald-950/20"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {(whatsappText || message) && (
                <>
                  <a
                    href={buildWhatsappHref(whatsappText || message, parentPhone)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Send on WhatsApp
                  </a>
                  <a
                    href={buildMailtoHref(title || 'EDU by DeenJourney Parent Update', message, parentEmail)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Open Email Draft
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopy('draft', whatsappText || message)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {copiedId === 'draft' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedId === 'draft' ? 'Copied' : 'Copy Text'}
                  </button>
                </>
              )}
            </div>

            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Publish to Parent Connect
            </button>
          </div>
        </form>
      )}

      {/* Alerts & Weekly Digest Feed */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
          <Bell className="h-4 w-4 text-blue-600" />
          Alert &amp; Weekly Digest Log ({alerts.length})
        </h3>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading alerts...
          </div>
        ) : alerts.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">No parent alerts published yet.</p>
        ) : (
          <div className="space-y-3">
            {alerts.map((al) => (
              <div
                key={al.id}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                      {al.alertType.replace('_', ' ')}
                    </span>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">{al.title}</h4>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {new Date(al.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-slate-500">
                  Student: {al.studentName} · Sent by {al.teacherName}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {al.message}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a
                    href={buildWhatsappHref(al.whatsappText || al.message)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3 w-3" /> WhatsApp
                  </a>
                  <button
                    onClick={() => handleCopy(al.id, al.whatsappText || al.message)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {copiedId === al.id ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                    {copiedId === al.id ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
