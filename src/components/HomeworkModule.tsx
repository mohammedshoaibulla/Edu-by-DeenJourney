import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, fileToBase64 } from '../lib/api';
import { useEscapeKey } from '../lib/keyboardShortcuts';
import type {
  AuthUser,
  Classroom,
  HomeworkAssignment,
  HomeworkSubmission,
} from '../types';

import { matchesSearchQuery } from './edu/DashboardSearchBar';
import { EmptyStateIllustration } from './edu/EmptyStateIllustration';

interface HomeworkModuleProps {
  user: AuthUser;
  classrooms: Classroom[];
  students?: { id: string; name: string; email: string }[];
  searchQuery?: string;
}

export const HomeworkModule: React.FC<HomeworkModuleProps> = ({
  user,
  classrooms,
  students = [],
  searchQuery = '',
}) => {
  const isStaff = user.role !== 'student';
  const [homeworkList, setHomeworkList] = useState<HomeworkAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Teacher create modal state
  const [showCreate, setShowCreate] = useState(false);
  const [classroomId, setClassroomId] = useState(classrooms[0]?.id || '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [questionsText, setQuestionsText] = useState('');
  const [dueDateStr, setDueDateStr] = useState(() => {
    const d = new Date(Date.now() + 3 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [maxMarks, setMaxMarks] = useState(50);
  const [assignedStudentUid, setAssignedStudentUid] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Teacher submissions drawer state
  const [activeHomework, setActiveHomework] = useState<HomeworkAssignment | null>(null);
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>([]);
  const [gradingState, setGradingState] = useState<
    Record<string, { marks: string; feedback: string }>
  >({});

  // Student submit modal state
  const [submitTarget, setSubmitTarget] = useState<HomeworkAssignment | null>(null);
  const [studentAnswer, setStudentAnswer] = useState('');
  const [studentFileUrl, setStudentFileUrl] = useState('');
  const [studentFileName, setStudentFileName] = useState('');

  useEscapeKey(showCreate, () => setShowCreate(false));
  useEscapeKey(Boolean(activeHomework), () => setActiveHomework(null));
  useEscapeKey(Boolean(submitTarget), () => setSubmitTarget(null));

  const loadHomework = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{ homework: HomeworkAssignment[] }>('/api/homework');
      setHomeworkList(data.homework || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load homework.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHomework();
  }, []);

  useEffect(() => {
    if (!classroomId && classrooms[0]?.id) {
      setClassroomId(classrooms[0].id);
    }
  }, [classrooms, classroomId]);

  const handleFileUpload = async (
    file: File,
    onDone: (url: string, name: string) => void
  ) => {
    setUploading(true);
    setError('');
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await apiFetch<{ url: string; safeName: string }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, dataBase64 }),
      });
      onDone(res.url, res.safeName);
    } catch (err: any) {
      setError(err?.message || 'File upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classroomId || !title.trim()) return;
    setSaving(true);
    setError('');
    try {
      const questions = questionsText
        .split('\n')
        .map((q) => q.trim())
        .filter(Boolean);
      await apiFetch('/api/homework', {
        method: 'POST',
        body: JSON.stringify({
          classroomId,
          title: title.trim(),
          description: description.trim(),
          questions,
          dueDate: new Date(`${dueDateStr}T23:59:00`).getTime(),
          maxMarks,
          attachmentUrl,
          attachmentName,
          assignedStudentUid: assignedStudentUid || null,
          source: 'manual',
          status: 'published',
        }),
      });
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setQuestionsText('');
      setAttachmentUrl('');
      setAttachmentName('');
      setAssignedStudentUid('');
      setNotice('Homework published and students notified.');
      await loadHomework();
    } catch (err: any) {
      setError(err?.message || 'Failed to assign homework.');
    } finally {
      setSaving(false);
    }
  };

  const openSubmissions = async (hw: HomeworkAssignment) => {
    setActiveHomework(hw);
    setSubmissions([]);
    try {
      const data = await apiFetch<{ submissions: HomeworkSubmission[] }>(
        `/api/homework/${hw.id}/submissions`
      );
      setSubmissions(data.submissions || []);
      const initial: Record<string, { marks: string; feedback: string }> = {};
      (data.submissions || []).forEach((s) => {
        initial[s.id] = {
          marks: s.marks !== null ? String(s.marks) : '',
          feedback: s.feedback || '',
        };
      });
      setGradingState(initial);
    } catch (err: any) {
      setError(err?.message || 'Could not load submissions.');
    }
  };

  const handleGradeSubmission = async (subId: string) => {
    const entry = gradingState[subId];
    if (!entry) return;
    try {
      await apiFetch(`/api/homework/submissions/${subId}/grade`, {
        method: 'PATCH',
        body: JSON.stringify({
          marks: Number(entry.marks || 0),
          feedback: entry.feedback || '',
        }),
      });
      setNotice('Grade saved and student notified.');
      if (activeHomework) await openSubmissions(activeHomework);
    } catch (err: any) {
      setError(err?.message || 'Grading failed.');
    }
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitTarget) return;
    setSaving(true);
    setError('');
    try {
      await apiFetch(`/api/homework/${submitTarget.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          answerText: studentAnswer.trim(),
          attachmentUrl: studentFileUrl,
          attachmentName: studentFileName,
        }),
      });
      setSubmitTarget(null);
      setStudentAnswer('');
      setStudentFileUrl('');
      setStudentFileName('');
      setNotice('Homework submitted successfully.');
      await loadHomework();
    } catch (err: any) {
      setError(err?.message || 'Failed to submit homework.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Homework & Assignments
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {isStaff
              ? 'Assign manual or AI-generated homework, review student submissions, and publish marks.'
              : 'View assigned exercises, upload completed work, and check teacher marks & feedback.'}
          </p>
        </div>
        {isStaff && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            disabled={classrooms.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Plus className="h-4 w-4" />
            Assign Homework
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading assignments...</p>
      ) : homeworkList.length === 0 ? (
        <EmptyStateIllustration
          variant="homework"
          title="No homework assignments yet"
          description={
            isStaff
              ? 'Create a structured manual assignment with due dates and grading marks, or generate AI homework straight from a live Smart Whiteboard.'
              : 'When your teachers publish assignments for your enrolled classrooms, they will appear here with due dates, uploads, and graded feedback.'
          }
          actionLabel={isStaff ? 'Create First Assignment' : undefined}
          onAction={isStaff ? () => setShowCreate(true) : undefined}
        />
      ) : (() => {
        const visibleHomework = homeworkList.filter((hw) =>
          matchesSearchQuery(
            searchQuery,
            hw.title,
            hw.description,
            hw.classTitle,
            hw.teacherName,
            hw.status,
            hw.mySubmission?.status || 'pending'
          )
        );
        if (visibleHomework.length === 0) {
          return (
            <EmptyStateIllustration
              variant="search"
              compact
              title={`No homework tasks match "${searchQuery.trim()}"`}
              description={`Adjust or clear the dashboard search bar above to view all ${homeworkList.length} assignments.`}
            />
          );
        }
        return (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleHomework.map((hw) => {
            const sub = hw.mySubmission;
            return (
              <div
                key={hw.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {hw.classTitle || 'Classroom'}
                        </span>
                        <span>·</span>
                        <span>Due {new Date(hw.dueDate).toLocaleDateString()}</span>
                        {hw.source === 'ai_generated' && (
                          <span className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400">
                            <Sparkles className="h-3 w-3" /> AI Drafted
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                        {hw.title}
                      </h3>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-medium text-slate-600 dark:text-slate-400">
                      {hw.maxMarks} pts
                    </span>
                  </div>

                  {hw.description && (
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                      {hw.description}
                    </p>
                  )}

                  {hw.questions.length > 0 && (
                    <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs text-slate-700 dark:text-slate-300">
                      {hw.questions.slice(0, 5).map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ol>
                  )}

                  {hw.attachmentUrl && (
                    <a
                      href={hw.attachmentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                      {hw.attachmentName || 'Download attachment'}
                    </a>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                  {isStaff ? (
                    <>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {hw.submissionCount || 0} submission(s)
                      </span>
                      <button
                        type="button"
                        onClick={() => openSubmissions(hw)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        Review & Grade
                      </button>
                    </>
                  ) : (
                    <>
                      {sub ? (
                        <div className="text-xs">
                          {sub.status === 'graded' ? (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Graded: {sub.marks}/{hw.maxMarks}
                              {sub.feedback ? ` — ${sub.feedback}` : ''}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Submitted
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-amber-700 dark:text-amber-400">
                          Not submitted yet
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSubmitTarget(hw);
                          setStudentAnswer(sub?.answerText || '');
                          setStudentFileUrl(sub?.attachmentUrl || '');
                          setStudentFileName(sub?.attachmentName || '');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {sub ? 'Update Work' : 'Submit Work'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        );
      })()}

      {/* Create Homework Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Assign New Homework
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateHomework} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Classroom
                  </label>
                  <select
                    value={classroomId}
                    onChange={(e) => setClassroomId(e.target.value)}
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
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Assign To
                  </label>
                  <select
                    value={assignedStudentUid}
                    onChange={(e) => setAssignedStudentUid(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">Entire Classroom</option>
                    {students.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.email})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Assignment Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Quadratic Equations — Practice Set 4"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Instructions
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Show all intermediate steps clearly."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Questions (one per line)
                </label>
                <textarea
                  rows={4}
                  value={questionsText}
                  onChange={(e) => setQuestionsText(e.target.value)}
                  placeholder={'Solve x² - 5x + 6 = 0\nFind the vertex of y = 2x² - 8x + 3'}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={dueDateStr}
                    onChange={(e) => setDueDateStr(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Maximum Marks
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={maxMarks}
                    onChange={(e) => setMaxMarks(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Worksheet Attachment (Optional — PDF, Image, DOC)
                </label>
                <div className="mt-1 flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? 'Uploading...' : 'Attach File'}
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          handleFileUpload(f, (url, name) => {
                            setAttachmentUrl(url);
                            setAttachmentName(name);
                          });
                        }
                      }}
                    />
                  </label>
                  {attachmentName && (
                    <span className="truncate text-xs text-emerald-700 dark:text-emerald-400">
                      {attachmentName}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
                >
                  {saving ? 'Publishing...' : 'Publish Homework'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Teacher Review & Grading Modal */}
      {activeHomework && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Submissions — {activeHomework.title}
                </h3>
                <p className="text-xs text-slate-500">Max Marks: {activeHomework.maxMarks}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveHomework(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {submissions.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No student submissions received yet.
                </p>
              ) : (
                submissions.map((sub) => {
                  const grade = gradingState[sub.id] || { marks: '', feedback: '' };
                  return (
                    <div
                      key={sub.id}
                      className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {sub.studentName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {sub.studentEmail} · Submitted{' '}
                            {new Date(sub.submittedAt).toLocaleString()}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-medium ${
                            sub.status === 'graded'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {sub.status === 'graded'
                            ? `Graded (${sub.marks}/${activeHomework.maxMarks})`
                            : 'Pending Review'}
                        </span>
                      </div>

                      {sub.answerText && (
                        <div className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {sub.answerText}
                        </div>
                      )}

                      {sub.attachmentUrl && (
                        <a
                          href={sub.attachmentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {sub.attachmentName || 'View submitted file'}
                        </a>
                      )}

                      <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-12 dark:border-slate-800">
                        <input
                          type="number"
                          min={0}
                          max={activeHomework.maxMarks}
                          placeholder="Marks"
                          value={grade.marks}
                          onChange={(e) =>
                            setGradingState((prev) => ({
                              ...prev,
                              [sub.id]: { ...grade, marks: e.target.value },
                            }))
                          }
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          placeholder="Feedback for student"
                          value={grade.feedback}
                          onChange={(e) =>
                            setGradingState((prev) => ({
                              ...prev,
                              [sub.id]: { ...grade, feedback: e.target.value },
                            }))
                          }
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs sm:col-span-6 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => handleGradeSubmission(sub.id)}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 sm:col-span-3 dark:bg-blue-600"
                        >
                          Save Grade
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Student Submit Modal */}
      {submitTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Submit: {submitTarget.title}
              </h3>
              <button
                type="button"
                onClick={() => setSubmitTarget(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {submitTarget.questions.length > 0 && (
              <ol className="mt-3 list-decimal space-y-1 rounded-lg bg-slate-50 p-3 pl-7 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {submitTarget.questions.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ol>
            )}

            <form onSubmit={handleStudentSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Written Answers
                </label>
                <textarea
                  rows={5}
                  value={studentAnswer}
                  onChange={(e) => setStudentAnswer(e.target.value)}
                  placeholder="Type your solution or notes here..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Upload Handwritten Photo / PDF (Optional)
                </label>
                <div className="mt-1 flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? 'Uploading...' : 'Choose File'}
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          handleFileUpload(f, (url, name) => {
                            setStudentFileUrl(url);
                            setStudentFileName(name);
                          });
                        }
                      }}
                    />
                  </label>
                  {studentFileName && (
                    <span className="truncate text-xs text-emerald-700 dark:text-emerald-400">
                      {studentFileName}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSubmitTarget(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
                >
                  {saving ? 'Submitting...' : 'Submit Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
