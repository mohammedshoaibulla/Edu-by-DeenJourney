import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Bell, CheckCircle2, Loader2, Mail, Send } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { AuthUser } from '../../types';

export const ParentConnectMessages: React.FC<{ user: AuthUser }> = ({ user }) => {
  const isParent = user.role === 'parent';

  const [teachers, setTeachers] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<any>('/api/edu/parent-connect/messages');
      setTeachers(res.teachers || []);
      setMessages(res.messages || []);
      setAnnouncements(res.announcements || []);
      if (isParent && res.teachers?.length > 0) {
        setSelectedTeacherId((prev) => prev || res.teachers[0].id);
      }
      if (!isParent && res.messages?.length > 0) {
        setSelectedStudentId((prev) => prev || res.messages[0].studentUid);
      }
    } catch (e: any) {
      setError(e?.message || 'Could not load Parent Connect messages.');
    } finally {
      setLoading(false);
    }
  }, [isParent]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/edu/parent-connect/messages', {
        method: 'POST',
        body: JSON.stringify(
          isParent
            ? { teacherUid: selectedTeacherId, body: body.trim() }
            : { studentUid: selectedStudentId, body: body.trim() }
        ),
      });
      setBody('');
      setNotice('Message sent securely.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-slate-500 gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Loading Parent Connect...
      </div>
    );
  }

  // Group student threads for teachers
  const studentThreads = !isParent
    ? Array.from(
        new Map<string, { studentUid: string; studentName: string; studentEmail: string }>(
          messages.map((m) => [
            m.studentUid,
            { studentUid: m.studentUid, studentName: m.studentName, studentEmail: m.studentEmail },
          ])
        ).values()
      )
    : [];

  const filteredMessages = isParent
    ? messages.filter((m) => !selectedTeacherId || m.teacherUid === selectedTeacherId)
    : messages.filter((m) => !selectedStudentId || m.studentUid === selectedStudentId);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Mail className="w-5 h-5 text-blue-600" />
          Parent Connect
        </h2>
        <p className="text-sm text-slate-500">
          {isParent
            ? 'Direct communication with authorized teachers of your child’s classrooms and academic announcements.'
            : 'Reply directly to parents of enrolled students with full privacy and classroom authorization.'}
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column: Authorized Teachers (Parent) or Parent Threads (Teacher) */}
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              {isParent ? 'Authorized Teachers' : 'Parent Conversations'}
            </h3>
            {isParent ? (
              teachers.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  Your child is not enrolled in any classroom yet.
                </p>
              ) : (
                teachers.map((t) => (
                  <button
                    key={`${t.id}-${t.classroomId}`}
                    onClick={() => setSelectedTeacherId(t.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      selectedTeacherId === t.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <p className="text-sm font-semibold">{t.name}</p>
                    <p
                      className={`text-xs ${
                        selectedTeacherId === t.id ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {t.classTitle} ({t.subject})
                    </p>
                  </button>
                ))
              )
            ) : studentThreads.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No parent messages received yet.</p>
            ) : (
              studentThreads.map((st) => (
                <button
                  key={st.studentUid}
                  onClick={() => setSelectedStudentId(st.studentUid)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    selectedStudentId === st.studentUid
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <p className="text-sm font-semibold">Parent of {st.studentName}</p>
                  <p
                    className={`text-xs ${
                      selectedStudentId === st.studentUid ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {st.studentEmail}
                  </p>
                </button>
              ))
            )}
          </div>

          {isParent && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-blue-600" />
                Teacher Announcements &amp; Alerts
              </h3>
              {announcements.length === 0 ? (
                <p className="text-xs text-slate-500">No announcements yet.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {announcements.map((a) => (
                    <div key={a.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-xs font-bold text-slate-900">{a.title}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{a.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right column: Conversation Thread & Composer */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl flex flex-col h-[520px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
            <p className="text-sm font-bold text-slate-900">
              {isParent
                ? teachers.find((t) => t.id === selectedTeacherId)?.name || 'Select a teacher'
                : studentThreads.find((s) => s.studentUid === selectedStudentId)
                  ? `Parent of ${studentThreads.find((s) => s.studentUid === selectedStudentId)?.studentName}`
                  : 'Select a parent conversation'}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/40">
            {filteredMessages.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-12">
                No messages in this thread yet. Start a conversation below.
              </p>
            ) : (
              [...filteredMessages]
                .sort((a, b) => a.createdAt - b.createdAt)
                .map((m) => {
                  const mine =
                    (isParent && m.senderRole === 'parent') ||
                    (!isParent && m.senderRole === 'teacher');
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[80%] rounded-xl px-4 py-2.5 text-sm ${
                          mine
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-slate-200 text-slate-800'
                        }`}
                      >
                        <p
                          className={`text-[11px] font-semibold mb-0.5 ${
                            mine ? 'text-slate-300' : 'text-blue-600'
                          }`}
                        >
                          {m.senderName} ({m.senderRole})
                        </p>
                        <p className="whitespace-pre-wrap">{m.body}</p>
                        <p className="text-[10px] opacity-65 mt-1">
                          {new Date(m.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                  );
                })
            )}
          </div>

          <form
            onSubmit={handleSend}
            className="p-3.5 border-t border-slate-200 bg-white flex items-center gap-2"
          >
            <input
              type="text"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={
                isParent
                  ? 'Write a message to your child’s teacher...'
                  : 'Write a reply to the parent...'
              }
              disabled={sending || (isParent ? !selectedTeacherId : !selectedStudentId)}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={
                sending || !body.trim() || (isParent ? !selectedTeacherId : !selectedStudentId)
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
