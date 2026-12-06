import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileCheck2,
  FileText,
  GraduationCap,
  KeyRound,
  Loader2,
  Printer,
  Send,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { AuthUser, Classroom } from '../../types';

const QUESTION_TYPE_OPTIONS = [
  'MCQ',
  'Fill in the Blanks',
  'True/False',
  'Short Answer',
  'Long Answer',
  'Mathematical Problem',
];

function downloadTextDocument(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const WorksheetNotesExamsHub: React.FC<{
  user: AuthUser;
  classrooms: Classroom[];
  defaultTab?: 'worksheets' | 'notes' | 'exams';
}> = ({ user, classrooms, defaultTab }) => {
  const isTeacher = user.role === 'teacher' || user.role === 'institute' || user.role === 'founder';
  const [tab, setTab] = useState<'worksheets' | 'notes' | 'exams'>(
    defaultTab || (isTeacher ? 'worksheets' : 'notes')
  );

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // ---------------- WORKSHEETS STATE ----------------
  const [worksheets, setWorksheets] = useState<any[]>([]);
  const [loadingWks, setLoadingWks] = useState(false);
  const [wksClassroomId, setWksClassroomId] = useState(classrooms[0]?.id || '');
  const [wksSubject, setWksSubject] = useState(classrooms[0]?.subject || 'Mathematics');
  const [wksClassLevel, setWksClassLevel] = useState('Grade 10');
  const [wksChapter, setWksChapter] = useState('');
  const [wksTopic, setWksTopic] = useState('');
  const [wksDifficulty, setWksDifficulty] = useState('Medium');
  const [wksCount, setWksCount] = useState(8);
  const [wksMarks, setWksMarks] = useState(40);
  const [wksTypes, setWksTypes] = useState<string[]>(['MCQ', 'Short Answer', 'Mathematical Problem']);
  const [wksDifferentiated, setWksDifferentiated] = useState(true);
  const [generatingWks, setGeneratingWks] = useState(false);
  const [showAnswerKeyIds, setShowAnswerKeyIds] = useState<Record<string, boolean>>({});
  const [assignVariant, setAssignVariant] = useState<Record<string, string>>({});
  const [assignClassroom, setAssignClassroom] = useState<Record<string, string>>({});

  // ---------------- NOTES STATE ----------------
  const [notes, setNotes] = useState<any[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [notesClassroomId, setNotesClassroomId] = useState(classrooms[0]?.id || '');
  const [notesTranscript, setNotesTranscript] = useState('');
  const [recordingConsent, setRecordingConsent] = useState(false);
  const [generatingNotes, setGeneratingNotes] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editNoteTitle, setEditNoteTitle] = useState('');
  const [editNoteSummary, setEditNoteSummary] = useState('');
  const [editNoteRevision, setEditNoteRevision] = useState('');

  // ---------------- EXAMS STATE ----------------
  const [exams, setExams] = useState<any[]>([]);
  const [loadingExams, setLoadingExams] = useState(false);
  const [examClassroomId, setExamClassroomId] = useState(classrooms[0]?.id || '');
  const [examTitle, setExamTitle] = useState('');
  const [examSubject, setExamSubject] = useState(classrooms[0]?.subject || 'Mathematics');
  const [examChapters, setExamChapters] = useState('');
  const [examDuration, setExamDuration] = useState(45);
  const [examDifficulty, setExamDifficulty] = useState('Medium');
  const [examObjCount, setExamObjCount] = useState(4);
  const [examSubjCount, setExamSubjCount] = useState(2);
  const [examTotalMarks, setExamTotalMarks] = useState(40);
  const [generatingExam, setGeneratingExam] = useState(false);
  const [examVersionView, setExamVersionView] = useState<Record<string, 'A' | 'B'>>({});
  const [activeExam, setActiveExam] = useState<any | null>(null);
  const [activePaperVersion, setActivePaperVersion] = useState<'A' | 'B'>('A');
  const [examAnswers, setExamAnswers] = useState<Record<string, string>>({});
  const [examSecsLeft, setExamSecsLeft] = useState(0);
  const [submittingExam, setSubmittingExam] = useState(false);
  const [evaluatingSubId, setEvaluatingSubId] = useState<string | null>(null);
  const [gradeEdits, setGradeEdits] = useState<Record<string, { score: number; feedback: string }>>({});

  useEffect(() => {
    if (classrooms.length > 0) {
      if (!wksClassroomId) setWksClassroomId(classrooms[0].id);
      if (!notesClassroomId) setNotesClassroomId(classrooms[0].id);
      if (!examClassroomId) setExamClassroomId(classrooms[0].id);
    }
  }, [classrooms, wksClassroomId, notesClassroomId, examClassroomId]);

  const loadWorksheets = useCallback(async () => {
    if (!isTeacher) return;
    setLoadingWks(true);
    try {
      const res = await apiFetch<{ worksheets: any[] }>('/api/edu/worksheets');
      setWorksheets(res.worksheets || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load worksheets.');
    } finally {
      setLoadingWks(false);
    }
  }, [isTeacher]);

  const loadNotes = useCallback(async () => {
    setLoadingNotes(true);
    try {
      const res = await apiFetch<{ notes: any[] }>('/api/edu/notes');
      setNotes(res.notes || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load lesson notes.');
    } finally {
      setLoadingNotes(false);
    }
  }, []);

  const loadExams = useCallback(async () => {
    setLoadingExams(true);
    try {
      const res = await apiFetch<{ exams: any[] }>('/api/edu/exams');
      setExams(res.exams || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load examinations.');
    } finally {
      setLoadingExams(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'worksheets') loadWorksheets();
    else if (tab === 'notes') loadNotes();
    else if (tab === 'exams') loadExams();
  }, [tab, loadWorksheets, loadNotes, loadExams]);

  useEffect(() => {
    if (!activeExam || examSecsLeft <= 0) return;
    const t = setInterval(() => setExamSecsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [activeExam, examSecsLeft]);

  // -------- Handlers: Worksheets --------
  const handleGenerateWorksheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wksTopic.trim() && !wksChapter.trim()) return;
    setGeneratingWks(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/edu/worksheets/generate', {
        method: 'POST',
        body: JSON.stringify({
          classroomId: wksClassroomId || null,
          subject: wksSubject,
          classLevel: wksClassLevel,
          chapter: wksChapter,
          topic: wksTopic,
          difficulty: wksDifficulty,
          questionCount: wksCount,
          questionTypes: wksTypes,
          totalMarks: wksMarks,
          generateDifferentiated: wksDifferentiated,
        }),
      });
      setNotice('AI worksheet generated with separate answer key and differentiated practice sets.');
      await loadWorksheets();
    } catch (err: any) {
      setError(err?.message || 'Worksheet generation failed.');
    } finally {
      setGeneratingWks(false);
    }
  };

  const handleAssignWorksheet = async (w: any) => {
    const targetCls = assignClassroom[w.id] || w.classroomId || classrooms[0]?.id;
    if (!targetCls) {
      setError('Select a classroom to assign this worksheet.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/edu/worksheets/${encodeURIComponent(w.id)}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          classroomId: targetCls,
          variant: assignVariant[w.id] || 'standard',
          dueDays: 3,
        }),
      });
      setNotice('Worksheet assigned directly as classroom homework and students notified.');
      await loadWorksheets();
    } catch (err: any) {
      setError(err?.message || 'Could not assign worksheet.');
    }
  };

  const exportWorksheet = (w: any, includeKey: boolean) => {
    const lines = [
      `${w.title}`,
      `${w.subject} | ${w.classLevel} | Chapter: ${w.chapter || '-'} | Topic: ${w.topic || '-'}`,
      `Difficulty: ${w.difficulty} | Total Marks: ${w.totalMarks}`,
      '='.repeat(64),
      '',
      ...(w.questions || []).map(
        (q: any) =>
          `Q${q.num}. [${q.type} · ${q.marks} Marks] ${q.prompt}${
            q.options?.length ? `\n   Options: ${q.options.join('  |  ')}` : ''
          }\n`
      ),
    ];
    if (includeKey && w.answerKey?.length) {
      lines.push('', '='.repeat(64), 'ANSWER KEY & EXPLANATIONS', '');
      for (const a of w.answerKey) {
        lines.push(`Q${a.num}: ${a.answer}\n   Explanation: ${a.explanation}\n`);
      }
    }
    downloadTextDocument(`${w.title.replace(/[^a-z0-9]+/gi, '_')}.txt`, lines.join('\n'));
  };

  // -------- Handlers: Class-to-Notes --------
  const handleGenerateNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notesClassroomId) return;
    setGeneratingNotes(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/edu/notes/generate', {
        method: 'POST',
        body: JSON.stringify({
          classroomId: notesClassroomId,
          transcript: notesTranscript,
          recordingConsent,
        }),
      });
      setNotesTranscript('');
      setNotice('Draft lesson notes created from real classroom evidence. Review & edit before publishing.');
      await loadNotes();
    } catch (err: any) {
      setError(err?.message || 'Could not convert class to notes.');
    } finally {
      setGeneratingNotes(false);
    }
  };

  const handleSaveNote = async (id: string, status: 'draft' | 'published') => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/edu/notes/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editNoteTitle,
          summary: editNoteSummary,
          revisionNotes: editNoteRevision,
          status,
        }),
      });
      setEditingNoteId(null);
      setNotice(
        status === 'published'
          ? 'Lesson notes published to enrolled students.'
          : 'Draft lesson notes saved.'
      );
      await loadNotes();
    } catch (err: any) {
      setError(err?.message || 'Failed to save lesson notes.');
    }
  };

  const handleSaveNoteOffline = (n: any) => {
    try {
      const key = 'deskboard_offline_notes_v1';
      const existing = JSON.parse(localStorage.getItem(key) || '[]');
      const filtered = existing.filter((x: any) => x.id !== n.id);
      filtered.unshift({ ...n, cachedAt: Date.now() });
      localStorage.setItem(key, JSON.stringify(filtered.slice(0, 30)));
      setNotice(`Saved "${n.title}" for offline reading in Offline Classroom Mode.`);
    } catch {
      setError('Could not save notes locally.');
    }
  };

  // -------- Handlers: Exams --------
  const handleGenerateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examClassroomId || !examChapters.trim()) return;
    setGeneratingExam(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/edu/exams/generate', {
        method: 'POST',
        body: JSON.stringify({
          classroomId: examClassroomId,
          title: examTitle.trim() || undefined,
          subject: examSubject,
          chapters: examChapters.trim(),
          durationMinutes: examDuration,
          difficulty: examDifficulty,
          objectiveCount: examObjCount,
          subjectiveCount: examSubjCount,
          totalMarks: examTotalMarks,
        }),
      });
      setExamTitle('');
      setExamChapters('');
      setNotice('Generated Examination Paper (Version A & Version B) with Answer Key as draft.');
      await loadExams();
    } catch (err: any) {
      setError(err?.message || 'Exam generation failed.');
    } finally {
      setGeneratingExam(false);
    }
  };

  const handleExamStatus = async (examId: string, status: 'draft' | 'published' | 'closed') => {
    try {
      await apiFetch(`/api/edu/exams/${encodeURIComponent(examId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setNotice(`Exam status updated to ${status}.`);
      await loadExams();
    } catch (err: any) {
      setError(err?.message || 'Could not update exam status.');
    }
  };

  const startStudentExam = (exam: any) => {
    const ver: 'A' | 'B' =
      exam.versionB?.length > 0 && Math.random() > 0.5 ? 'B' : 'A';
    setActiveExam(exam);
    setActivePaperVersion(ver);
    setExamAnswers({});
    setExamSecsLeft(Number(exam.durationMinutes || 30) * 60);
  };

  const handleSubmitExam = async () => {
    if (!activeExam) return;
    setSubmittingExam(true);
    setError(null);
    try {
      const res = await apiFetch<{ objectiveScore: number; totalMarks: number }>(
        `/api/edu/exams/${encodeURIComponent(activeExam.id)}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({
            paperVersion: activePaperVersion,
            answers: examAnswers,
          }),
        }
      );
      setNotice(
        `Exam submitted! Auto-graded objective score: ${res.objectiveScore}. Subjective answers await teacher review.`
      );
      setActiveExam(null);
      await loadExams();
    } catch (err: any) {
      setError(err?.message || 'Could not submit exam.');
    } finally {
      setSubmittingExam(false);
    }
  };

  const handleAiEvaluateSubmission = async (subId: string) => {
    setEvaluatingSubId(subId);
    setError(null);
    try {
      const res = await apiFetch<{
        suggestedSubjectiveScore: number;
        overallFeedback: string;
      }>(`/api/edu/exams/submissions/${encodeURIComponent(subId)}/ai-evaluate`, {
        method: 'POST',
      });
      setGradeEdits((prev) => ({
        ...prev,
        [subId]: { score: res.suggestedSubjectiveScore, feedback: res.overallFeedback },
      }));
      setNotice('AI drafted subjective evaluation. Review/adjust marks before publishing to the student.');
      await loadExams();
    } catch (err: any) {
      setError(err?.message || 'AI evaluation failed.');
    } finally {
      setEvaluatingSubId(null);
    }
  };

  const handleFinalizeSubmission = async (sub: any) => {
    const edit = gradeEdits[sub.id] || {
      score: sub.subjectiveScore,
      feedback: sub.teacherFeedback || '',
    };
    setError(null);
    try {
      await apiFetch(`/api/edu/exams/submissions/${encodeURIComponent(sub.id)}/finalize`, {
        method: 'PATCH',
        body: JSON.stringify({
          subjectiveScore: edit.score,
          teacherFeedback: edit.feedback,
        }),
      });
      setNotice(`Final grade published for ${sub.studentName}.`);
      await loadExams();
    } catch (err: any) {
      setError(err?.message || 'Could not publish final grade.');
    }
  };

  // Active Student Exam Runner
  if (activeExam) {
    const qs = activePaperVersion === 'B' && activeExam.versionB?.length ? activeExam.versionB : activeExam.questions;
    const mins = Math.floor(examSecsLeft / 60);
    const secs = String(examSecsLeft % 60).padStart(2, '0');
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {activeExam.title} (Paper Version {activePaperVersion})
            </h2>
            <p className="text-xs text-slate-500">
              {activeExam.subject} · Chapters: {activeExam.chapters} · Total Marks: {activeExam.totalMarks}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-mono font-bold">
              <Clock className="w-4 h-4 text-blue-400" />
              {mins}:{secs}
            </span>
            <button
              onClick={() => setActiveExam(null)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {qs.map((q: any, idx: number) => (
            <div key={q.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  Q{idx + 1}. {q.prompt}
                </p>
                <span className="text-xs font-bold text-slate-600 shrink-0">
                  {q.marks} mark{q.marks === 1 ? '' : 's'}
                </span>
              </div>
              {q.kind === 'objective' && Array.isArray(q.options) && q.options.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map((opt: string) => {
                    const selected = examAnswers[q.id] === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setExamAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                        className={`text-left px-3 py-2 rounded-lg border text-sm ${
                          selected
                            ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                            : 'bg-white text-slate-800 border-slate-200 hover:border-blue-400'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <textarea
                  rows={4}
                  value={examAnswers[q.id] || ''}
                  onChange={(e) => setExamAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Write your detailed step-by-step answer here..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                />
              )}
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            onClick={handleSubmitExam}
            disabled={submittingExam}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
          >
            {submittingExam ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            Submit Exam Paper
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {isTeacher ? 'AI Worksheets, Class-to-Notes & Examinations' : 'Published Study Notes & Examinations'}
          </h2>
          <p className="text-sm text-slate-500">
            {isTeacher
              ? 'Generate differentiated worksheets, convert real sessions into structured notes, and run multi-version AI exams.'
              : 'Read teacher-published revision notes, cache them offline, and complete timed examinations.'}
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          {isTeacher && (
            <button
              onClick={() => setTab('worksheets')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${
                tab === 'worksheets' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" /> Worksheets
            </button>
          )}
          <button
            onClick={() => setTab('notes')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${
              tab === 'notes' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" /> Lesson Notes
          </button>
          <button
            onClick={() => setTab('exams')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${
              tab === 'exams' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" /> Exams
          </button>
        </div>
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

      {/* ==================== TAB 1: WORKSHEET GENERATOR ==================== */}
      {tab === 'worksheets' && isTeacher && (
        <div className="space-y-6">
          <form
            onSubmit={handleGenerateWorksheet}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              AI Personalized Worksheet Generator
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Classroom (Optional)</label>
                <select
                  value={wksClassroomId}
                  onChange={(e) => {
                    setWksClassroomId(e.target.value);
                    const c = classrooms.find((x) => x.id === e.target.value);
                    if (c) setWksSubject(c.subject);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">General Library</option>
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Subject</label>
                <input
                  type="text"
                  value={wksSubject}
                  onChange={(e) => setWksSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Class / Grade</label>
                <input
                  type="text"
                  value={wksClassLevel}
                  onChange={(e) => setWksClassLevel(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Chapter</label>
                <input
                  type="text"
                  value={wksChapter}
                  onChange={(e) => setWksChapter(e.target.value)}
                  placeholder="e.g., Chapter 4: Quadratic Equations"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Topic</label>
                <input
                  type="text"
                  value={wksTopic}
                  onChange={(e) => setWksTopic(e.target.value)}
                  placeholder="e.g., Factoring & Discriminant"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  required
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Difficulty</label>
                  <select
                    value={wksDifficulty}
                    onChange={(e) => setWksDifficulty(e.target.value)}
                    className="w-full px-2 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option>Easy</option>
                    <option>Medium</option>
                    <option>Advanced</option>
                    <option>Mixed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Questions</label>
                  <input
                    type="number"
                    min={3}
                    max={20}
                    value={wksCount}
                    onChange={(e) => setWksCount(Number(e.target.value))}
                    className="w-full px-2 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Marks</label>
                  <input
                    type="number"
                    min={5}
                    max={200}
                    value={wksMarks}
                    onChange={(e) => setWksMarks(Number(e.target.value))}
                    className="w-full px-2 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-600">Question Types</p>
              <div className="flex flex-wrap gap-2">
                {QUESTION_TYPE_OPTIONS.map((qt) => {
                  const active = wksTypes.includes(qt);
                  return (
                    <button
                      key={qt}
                      type="button"
                      onClick={() =>
                        setWksTypes((prev) =>
                          active ? prev.filter((x) => x !== qt) : [...prev, qt]
                        )
                      }
                      className={`px-3 py-1 rounded-lg border text-xs font-semibold ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {qt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={wksDifferentiated}
                  onChange={(e) => setWksDifferentiated(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                Also generate Easy &amp; Advanced differentiated practice editions
              </label>
              <button
                type="submit"
                disabled={generatingWks || (!wksTopic.trim() && !wksChapter.trim())}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {generatingWks ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Generating Worksheet...
                  </>
                ) : (
                  <>
                    <FileText className="w-4 h-4" /> Generate Worksheet
                  </>
                )}
              </button>
            </div>
          </form>

          {loadingWks ? (
            <div className="flex items-center justify-center py-10 text-slate-500 gap-2 text-sm">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Loading worksheets...
            </div>
          ) : worksheets.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              No worksheets generated yet.
            </div>
          ) : (
            <div className="space-y-4">
              {worksheets.map((w) => {
                const showKey = Boolean(showAnswerKeyIds[w.id]);
                return (
                  <div key={w.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                      <div>
                        <h4 className="text-base font-bold text-slate-900">{w.title}</h4>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {w.subject} · {w.classLevel} · {w.difficulty} · {w.totalMarks} Marks ·{' '}
                          {(w.questions || []).length} Questions
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() =>
                            setShowAnswerKeyIds((prev) => ({ ...prev, [w.id]: !prev[w.id] }))
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          {showKey ? 'Hide Answer Key' : 'Answer Key'}
                        </button>
                        <button
                          onClick={() => exportWorksheet(w, showKey)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="w-3.5 h-3.5" /> Export Sheet
                        </button>
                        <button
                          onClick={() => window.print()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="w-3.5 h-3.5" /> Print / PDF
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {(w.questions || []).map((q: any) => (
                        <div key={q.num} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-medium text-slate-900">
                              <span className="font-bold">Q{q.num}.</span> {q.prompt}
                            </p>
                            <span className="text-xs font-semibold text-slate-500 shrink-0">
                              {q.type} · {q.marks}m
                            </span>
                          </div>
                          {Array.isArray(q.options) && q.options.length > 0 && (
                            <p className="text-xs text-slate-600 mt-1.5">
                              Options: {q.options.join('  |  ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>

                    {showKey && (
                      <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                        <p className="text-xs font-bold text-emerald-900 uppercase tracking-wider">
                          Separate Answer Key &amp; Explanations
                        </p>
                        {(w.answerKey || []).map((ak: any) => (
                          <div key={ak.num} className="text-xs text-emerald-950">
                            <span className="font-bold">Q{ak.num}:</span> {ak.answer} —{' '}
                            <span className="text-emerald-800">{ak.explanation}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Differentiated Bonus Sets */}
                    {(w.versions?.easyPractice?.length > 0 || w.versions?.advancedChallenge?.length > 0) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="p-3 rounded-lg bg-blue-50/60 border border-blue-200">
                          <p className="text-xs font-bold text-blue-900 mb-1.5">
                            Easy Practice Edition
                          </p>
                          <ul className="space-y-1 text-xs text-blue-950">
                            {(w.versions.easyPractice || []).map((q: string, i: number) => (
                              <li key={i}>• {q}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="p-3 rounded-lg bg-indigo-50/60 border border-indigo-200">
                          <p className="text-xs font-bold text-indigo-900 mb-1.5">
                            Advanced Challenge Edition
                          </p>
                          <ul className="space-y-1 text-xs text-indigo-950">
                            {(w.versions.advancedChallenge || []).map((q: string, i: number) => (
                              <li key={i}>• {q}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}

                    {/* Direct Classroom Assignment Bar */}
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      <select
                        value={assignClassroom[w.id] || w.classroomId || classrooms[0]?.id || ''}
                        onChange={(e) =>
                          setAssignClassroom((prev) => ({ ...prev, [w.id]: e.target.value }))
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        {classrooms.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                      <select
                        value={assignVariant[w.id] || 'standard'}
                        onChange={(e) =>
                          setAssignVariant((prev) => ({ ...prev, [w.id]: e.target.value }))
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value="standard">Standard Edition</option>
                        <option value="easy">Easy Practice Edition</option>
                        <option value="advanced">Advanced Challenge Edition</option>
                      </select>
                      <button
                        onClick={() => handleAssignWorksheet(w)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                      >
                        <Send className="w-3.5 h-3.5" /> Assign to Classroom Homework
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: CLASS-TO-NOTES CONVERTER ==================== */}
      {tab === 'notes' && (
        <div className="space-y-6">
          {isTeacher && (
            <form
              onSubmit={handleGenerateNotes}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600" />
                Class-to-Notes Converter
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Classroom</label>
                  <select
                    value={notesClassroomId}
                    onChange={(e) => setNotesClassroomId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    required
                  >
                    <option value="">Select classroom...</option>
                    {classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.subject})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Optional Session Transcript or Spoken Explanation Notes
                  </label>
                  <textarea
                    rows={2}
                    value={notesTranscript}
                    onChange={(e) => setNotesTranscript(e.target.value)}
                    placeholder="Paste lecture transcript or extra key points (board text & timeline timestamps are imported automatically)..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recordingConsent}
                    onChange={(e) => setRecordingConsent(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                    required
                  />
                  I confirm appropriate classroom recording &amp; note-conversion permissions were obtained.
                </label>
                <button
                  type="submit"
                  disabled={generatingNotes || !notesClassroomId || !recordingConsent}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {generatingNotes ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Converting Class to Notes...
                    </>
                  ) : (
                    <>
                      <BookOpen className="w-4 h-4" /> Convert Session to Notes
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {loadingNotes ? (
            <div className="flex items-center justify-center py-10 text-slate-500 gap-2 text-sm">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Loading lesson notes...
            </div>
          ) : notes.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              {isTeacher
                ? 'No lesson notes converted yet.'
                : 'No published lesson notes from your teachers yet.'}
            </div>
          ) : (
            <div className="space-y-4">
              {notes.map((n) => {
                const isEditing = editingNoteId === n.id;
                return (
                  <div key={n.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-base font-bold text-slate-900">{n.title}</h4>
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-semibold ${
                              n.status === 'published'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {n.status === 'published' ? 'Published' : 'Draft'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {n.classTitle} · {n.subject} · Updated {new Date(n.updatedAt).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => handleSaveNoteOffline(n)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="w-3.5 h-3.5" /> Save Offline
                        </button>
                        {isTeacher && !isEditing && (
                          <button
                            onClick={() => {
                              setEditingNoteId(n.id);
                              setEditNoteTitle(n.title);
                              setEditNoteSummary(n.summary);
                              setEditNoteRevision(n.revisionNotes || '');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                          >
                            Edit / Publish
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">Title</label>
                          <input
                            type="text"
                            value={editNoteTitle}
                            onChange={(e) => setEditNoteTitle(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">Summary</label>
                          <textarea
                            rows={3}
                            value={editNoteSummary}
                            onChange={(e) => setEditNoteSummary(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            Revision Notes
                          </label>
                          <textarea
                            rows={3}
                            value={editNoteRevision}
                            onChange={(e) => setEditNoteRevision(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => setEditingNoteId(null)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => handleSaveNote(n.id, 'draft')}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                          >
                            Save Draft
                          </button>
                          <button
                            onClick={() => handleSaveNote(n.id, 'published')}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                          >
                            Publish to Students
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm text-slate-700 leading-relaxed">{n.summary}</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                            <h5 className="text-xs font-bold text-slate-800 uppercase mb-2">
                              Important Points
                            </h5>
                            <ul className="space-y-1 text-xs text-slate-700">
                              {(n.importantPoints || []).map((pt: string, i: number) => (
                                <li key={i}>• {pt}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                            <h5 className="text-xs font-bold text-slate-800 uppercase mb-2">
                              Key Definitions
                            </h5>
                            <ul className="space-y-1.5 text-xs text-slate-700">
                              {(n.definitions || []).map((def: any, i: number) => (
                                <li key={i}>
                                  <span className="font-bold text-slate-900">{def.term}:</span>{' '}
                                  {def.definition}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                            <h5 className="text-xs font-bold text-slate-800 uppercase mb-2">
                              Examples &amp; Q&amp;A
                            </h5>
                            <ul className="space-y-1.5 text-xs text-slate-700">
                              {(n.examples || []).map((ex: string, i: number) => (
                                <li key={`ex-${i}`}>• {ex}</li>
                              ))}
                              {(n.qa || []).map((item: any, i: number) => (
                                <li key={`qa-${i}`} className="pt-1">
                                  <span className="font-semibold text-slate-900">Q: {item.q}</span>
                                  <br />
                                  <span>A: {item.a}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                            <h5 className="text-xs font-bold text-slate-800 uppercase">
                              Timestamps &amp; Self-Check Quiz
                            </h5>
                            <div className="flex flex-wrap gap-1.5">
                              {(n.timestamps || []).map((ts: any, i: number) => (
                                <span
                                  key={i}
                                  className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-medium"
                                >
                                  {ts.timeLabel} · {ts.topic}
                                </span>
                              ))}
                            </div>
                            <ul className="space-y-1 text-xs text-slate-700 pt-1">
                              {(n.quiz || []).map((qz: any, i: number) => (
                                <li key={i}>
                                  <span className="font-semibold">Check {i + 1}:</span> {qz.question}{' '}
                                  <span className="text-slate-500">(Ans: {qz.answer})</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                        {n.revisionNotes && (
                          <div className="p-3.5 rounded-lg bg-blue-50/60 border border-blue-200 text-xs text-blue-950">
                            <span className="font-bold uppercase tracking-wider block mb-1">
                              Quick Revision Sheet
                            </span>
                            {n.revisionNotes}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: AI EXAMINATION SYSTEM ==================== */}
      {tab === 'exams' && (
        <div className="space-y-6">
          {isTeacher && (
            <form
              onSubmit={handleGenerateExam}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-blue-600" />
                Generate Multi-Version Examination Paper (Version A &amp; B)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Classroom</label>
                  <select
                    value={examClassroomId}
                    onChange={(e) => {
                      setExamClassroomId(e.target.value);
                      const c = classrooms.find((x) => x.id === e.target.value);
                      if (c) setExamSubject(c.subject);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    required
                  >
                    <option value="">Select classroom...</option>
                    {classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Chapters / Syllabus</label>
                  <input
                    type="text"
                    value={examChapters}
                    onChange={(e) => setExamChapters(e.target.value)}
                    placeholder="e.g., Chapters 1-3: Linear & Quadratic Systems"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Exam Title (Optional)</label>
                  <input
                    type="text"
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    placeholder="Mid-Term Assessment"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Duration (min)</label>
                  <input
                    type="number"
                    min={10}
                    max={240}
                    value={examDuration}
                    onChange={(e) => setExamDuration(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Difficulty</label>
                  <select
                    value={examDifficulty}
                    onChange={(e) => setExamDifficulty(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option>Easy</option>
                    <option>Medium</option>
                    <option>Advanced</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Objective MCQs</label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={examObjCount}
                    onChange={(e) => setExamObjCount(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Subjective Qs</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={examSubjCount}
                    onChange={(e) => setExamSubjCount(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Total Marks</label>
                  <input
                    type="number"
                    min={10}
                    max={200}
                    value={examTotalMarks}
                    onChange={(e) => setExamTotalMarks(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={generatingExam || !examClassroomId || !examChapters.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {generatingExam ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Generating Version A &amp; B...
                    </>
                  ) : (
                    <>
                      <FileCheck2 className="w-4 h-4" /> Generate Exam Paper
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {loadingExams ? (
            <div className="flex items-center justify-center py-10 text-slate-500 gap-2 text-sm">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Loading examinations...
            </div>
          ) : exams.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              No examinations available yet.
            </div>
          ) : (
            <div className="space-y-4">
              {exams.map((ex) => {
                const ver = examVersionView[ex.id] || 'A';
                const previewQs = ver === 'B' && ex.versionB?.length ? ex.versionB : ex.questions;
                return (
                  <div key={ex.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-base font-bold text-slate-900">{ex.title}</h4>
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-semibold ${
                              ex.status === 'published'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : ex.status === 'closed'
                                  ? 'bg-slate-100 text-slate-600 border border-slate-200'
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {ex.status.toUpperCase()}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {ex.classTitle} · {ex.subject} · {ex.chapters} · {ex.durationMinutes} min ·{' '}
                          {ex.totalMarks} Marks
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isTeacher ? (
                          <>
                            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                              {(['A', 'B'] as const).map((v) => (
                                <button
                                  key={v}
                                  onClick={() => setExamVersionView((prev) => ({ ...prev, [ex.id]: v }))}
                                  className={`px-2.5 py-1 rounded text-xs font-semibold ${
                                    ver === v ? 'bg-slate-900 text-white' : 'text-slate-600'
                                  }`}
                                >
                                  Version {v}
                                </button>
                              ))}
                            </div>
                            {ex.status !== 'published' && (
                              <button
                                onClick={() => handleExamStatus(ex.id, 'published')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                              >
                                Publish Exam
                              </button>
                            )}
                            {ex.status === 'published' && (
                              <button
                                onClick={() => handleExamStatus(ex.id, 'closed')}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                Close Exam
                              </button>
                            )}
                          </>
                        ) : ex.status === 'published' && !ex.mySubmission ? (
                          <button
                            onClick={() => startStudentExam(ex)}
                            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                          >
                            Start Timed Exam
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {/* Student Result Card */}
                    {ex.mySubmission && (
                      <div className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950 space-y-1">
                        <p className="font-bold">
                          Paper {ex.mySubmission.paperVersion} Submitted · Status:{' '}
                          {ex.mySubmission.status === 'published' ? 'Final Grade Published' : 'Awaiting Teacher Review'}
                        </p>
                        <p>
                          Objective Score: {ex.mySubmission.objectiveScore} · Subjective Score:{' '}
                          {ex.mySubmission.subjectiveScore} · Total: {ex.mySubmission.totalScore}/
                          {ex.totalMarks}
                        </p>
                        {ex.mySubmission.teacherFeedback && (
                          <p className="pt-1 text-blue-900">
                            Teacher Feedback: {ex.mySubmission.teacherFeedback}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Teacher Preview of Paper & Submissions */}
                    {isTeacher && (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                            Paper Version {ver} Preview ({previewQs.length} Questions)
                          </p>
                          {previewQs.map((q: any, idx: number) => (
                            <div key={q.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                              <span className="font-bold text-slate-900">
                                Q{idx + 1} [{q.kind} · {q.marks}m]:
                              </span>{' '}
                              {q.prompt}
                              {q.correctAnswer && (
                                <span className="block text-emerald-700 mt-1">
                                  Key: {q.correctAnswer}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>

                        {ex.submissions?.length > 0 && (
                          <div className="border-t border-slate-200 pt-4 space-y-3">
                            <p className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                              Student Submissions ({ex.submissions.length}) — Teacher Always Approves Final Grades
                            </p>
                            {ex.submissions.map((sub: any) => {
                              const edit = gradeEdits[sub.id] || {
                                score: sub.subjectiveScore,
                                feedback: sub.teacherFeedback || '',
                              };
                              return (
                                <div
                                  key={sub.id}
                                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <p className="text-sm font-bold text-slate-900">
                                        {sub.studentName} (Paper {sub.paperVersion})
                                      </p>
                                      <p className="text-xs text-slate-500">
                                        Auto Objective: {sub.objectiveScore} · Subjective: {sub.subjectiveScore} · Total:{' '}
                                        {sub.totalScore}/{ex.totalMarks} · Status: {sub.status}
                                      </p>
                                    </div>
                                    <button
                                      onClick={() => handleAiEvaluateSubmission(sub.id)}
                                      disabled={evaluatingSubId === sub.id}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                                    >
                                      {evaluatingSubId === sub.id ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <Sparkles className="w-3.5 h-3.5" />
                                      )}
                                      AI Assist Subjective Grading
                                    </button>
                                  </div>

                                  {sub.aiEvaluation?.length > 0 && (
                                    <div className="p-3 rounded-lg bg-white border border-blue-200 space-y-1.5 text-xs">
                                      <p className="font-bold text-blue-800">
                                        AI Draft Evaluation (Editable Before Publish):
                                      </p>
                                      {sub.aiEvaluation.map((ev: any) => (
                                        <p key={ev.questionId} className="text-slate-700">
                                          • <span className="font-semibold">{ev.questionId}:</span>{' '}
                                          {ev.suggestedMarks}/{ev.maxMarks} — {ev.feedback}
                                        </p>
                                      ))}
                                    </div>
                                  )}

                                  <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                        Final Subjective Marks
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        max={ex.totalMarks}
                                        value={edit.score}
                                        onChange={(e) =>
                                          setGradeEdits((prev) => ({
                                            ...prev,
                                            [sub.id]: { ...edit, score: Number(e.target.value) },
                                          }))
                                        }
                                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                                      />
                                    </div>
                                    <div className="md:col-span-2">
                                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                        Teacher Feedback
                                      </label>
                                      <input
                                        type="text"
                                        value={edit.feedback}
                                        onChange={(e) =>
                                          setGradeEdits((prev) => ({
                                            ...prev,
                                            [sub.id]: { ...edit, feedback: e.target.value },
                                          }))
                                        }
                                        placeholder="Final teacher comment for student & parent..."
                                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                                      />
                                    </div>
                                    <button
                                      onClick={() => handleFinalizeSubmission(sub)}
                                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                                    >
                                      Approve &amp; Publish Result
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
