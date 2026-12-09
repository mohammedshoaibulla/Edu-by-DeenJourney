import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  ScanLine,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import { apiFetch, fileToBase64 } from '../../lib/api';

interface GradedQuestion {
  questionNo: string;
  studentAnswer: string;
  expectedAnswer: string;
  maxMarks: number;
  suggestedMarks: number;
  reason: string;
}

interface GradedSheetRecord {
  id: string;
  studentUid: string | null;
  studentName: string;
  examTitle: string;
  subject: string;
  sheetType: 'handwritten' | 'omr';
  totalMarks: number;
  awardedMarks: number;
  extractedAnswers: GradedQuestion[];
  feedback: string;
  status: 'draft' | 'published';
  createdAt: number;
}

export const AnswerSheetGraderPanel: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [students, setStudents] = useState<{ uid: string; name: string; email: string }[]>([]);
  const [sheets, setSheets] = useState<GradedSheetRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  // Grader workspace state
  const [studentUid, setStudentUid] = useState('');
  const [studentName, setStudentName] = useState('');
  const [examTitle, setExamTitle] = useState('Unit Test 1');
  const [subject, setSubject] = useState('Mathematics');
  const [sheetType, setSheetType] = useState<'handwritten' | 'omr'>('handwritten');
  const [totalMarks, setTotalMarks] = useState(50);
  const [answerKey, setAnswerKey] = useState('');
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [previewMime, setPreviewMime] = useState('image/jpeg');

  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Editable AI evaluation output
  const [questions, setQuestions] = useState<GradedQuestion[]>([]);
  const [overallFeedback, setOverallFeedback] = useState('');

  const loadData = useCallback(async () => {
    setLoadingList(true);
    try {
      const [dirRes, sheetsRes] = await Promise.all([
        apiFetch<{ students: { uid: string; name: string; email: string }[] }>('/api/suite/directory'),
        apiFetch<{ sheets: GradedSheetRecord[] }>('/api/suite/graded-sheets'),
      ]);
      setStudents(dirRes.students || []);
      setSheets(sheetsRes.sheets || []);
    } catch (err: any) {
      setError(err?.message || 'Could not load graded sheets.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Please upload an image under 10 MB.');
      return;
    }
    setError('');
    const dataUrl = await fileToBase64(file);
    setPreviewDataUrl(dataUrl);
    setPreviewMime(file.type || 'image/jpeg');
  };

  const handleAnalyzeSheet = async () => {
    if (!previewDataUrl) {
      setError('Upload a photo or scan of the student answer sheet first.');
      return;
    }
    setAnalyzing(true);
    setError('');
    try {
      const res = await apiFetch<{
        detectedStudentName: string;
        overallFeedback: string;
        questions: GradedQuestion[];
      }>('/api/suite/graded-sheets/analyze', {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: previewDataUrl,
          mimeType: previewMime,
          sheetType,
          examTitle,
          subject,
          totalMarks,
          answerKey,
        }),
      });
      if (res.detectedStudentName && !studentName) {
        setStudentName(res.detectedStudentName);
      }
      setQuestions(res.questions || []);
      setOverallFeedback(res.overallFeedback || '');
    } catch (err: any) {
      setError(err?.message || 'AI answer sheet grading failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const awardedTotal = Math.round(
    questions.reduce((sum, q) => sum + (Number(q.suggestedMarks) || 0), 0) * 10
  ) / 10;

  const handleSaveSheet = async (publish: boolean) => {
    if (!studentName.trim()) {
      setError('Please select or enter the student name before saving.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiFetch('/api/suite/graded-sheets', {
        method: 'POST',
        body: JSON.stringify({
          studentUid: studentUid || undefined,
          studentName: studentName.trim(),
          examTitle: examTitle.trim(),
          subject: subject.trim(),
          sheetType,
          totalMarks,
          awardedMarks: awardedTotal,
          extractedAnswers: questions,
          feedback: overallFeedback,
          publish,
        }),
      });
      setToast(
        publish
          ? `Approved & published ${awardedTotal}/${totalMarks} to ${studentName}'s Report Card!`
          : `Saved draft evaluation for ${studentName}.`
      );
      setTimeout(() => setToast(''), 4000);
      setQuestions([]);
      setPreviewDataUrl('');
      setOverallFeedback('');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not save graded sheet.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublishExisting = async (id: string) => {
    try {
      await apiFetch(`/api/suite/graded-sheets/${id}/publish`, { method: 'PATCH' });
      setToast('Sheet published to student & Parent Connect!');
      setTimeout(() => setToast(''), 3500);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to publish sheet.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
          <ScanLine className="h-4 w-4" />
          AI Handwritten Answer Sheet &amp; OMR Grader
        </div>
        <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
          Scan Student Test Sheets, Review AI Partial Marks &amp; Publish
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Upload a clear photo of handwritten answers or OMR bubbles. Gemini suggests step-by-step marks, and you always have full final edit control before publishing.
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

      {/* Grader Input Workspace */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Student Account</label>
              <select
                value={studentUid}
                onChange={(e) => {
                  setStudentUid(e.target.value);
                  const st = students.find((s) => s.uid === e.target.value);
                  if (st) setStudentName(st.name);
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">-- Select student --</option>
                {students.map((s) => (
                  <option key={s.uid} value={s.uid}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Student Name *</label>
              <input
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Auto-detected or typed"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Exam / Test Title</label>
              <input
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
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
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Sheet Mode</label>
              <div className="mt-1 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setSheetType('handwritten')}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${
                    sheetType === 'handwritten' ? 'bg-blue-600 text-white' : 'border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Handwritten
                </button>
                <button
                  type="button"
                  onClick={() => setSheetType('omr')}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${
                    sheetType === 'omr' ? 'bg-blue-600 text-white' : 'border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  OMR / MCQ
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Total Marks</label>
              <input
                type="number"
                min={1}
                max={500}
                value={totalMarks}
                onChange={(e) => setTotalMarks(Number(e.target.value) || 50)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Answer Key / Marking Rubric (Optional — improves accuracy)
            </label>
            <textarea
              rows={3}
              value={answerKey}
              onChange={(e) => setAnswerKey(e.target.value)}
              placeholder="e.g., Q1: x = 5 (5 marks), Q2: F = ma, 20N (5 marks), or OMR: 1-A, 2-C, 3-B..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          {/* Upload Sheet Photo */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <div
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center transition hover:border-blue-500 dark:border-slate-700 dark:bg-slate-800/50"
            >
              {previewDataUrl ? (
                <img
                  src={previewDataUrl}
                  alt="Uploaded answer sheet preview"
                  className="mx-auto max-h-56 rounded-lg object-contain shadow-xs"
                />
              ) : (
                <div className="space-y-1.5">
                  <Upload className="mx-auto h-7 w-7 text-blue-600" />
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Click to Upload Handwritten / OMR Answer Sheet Photo
                  </p>
                  <p className="text-[11px] text-slate-500">PNG, JPG, or WEBP up to 10 MB</p>
                </div>
              )}
            </div>
          </div>

          <button
            onClick={handleAnalyzeSheet}
            disabled={analyzing || !previewDataUrl}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {analyzing ? 'Reading Handwriting & Grading Answers...' : 'Analyze Answer Sheet with AI'}
          </button>
        </div>

        {/* Right: Teacher Review & Override Panel */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
              <ClipboardCheck className="h-4 w-4 text-emerald-600" />
              Teacher Review &amp; Marks Approval
            </h3>
            {questions.length > 0 && (
              <span className="rounded-lg bg-blue-50 px-3 py-1 font-mono text-sm font-extrabold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                {awardedTotal} / {totalMarks}
              </span>
            )}
          </div>

          {questions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-14 text-center text-xs text-slate-500 dark:border-slate-800">
              Upload a sheet and click &quot;Analyze Answer Sheet with AI&quot; to see extracted answers and editable marks here.
            </div>
          ) : (
            <>
              <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
                {questions.map((q, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{q.questionNo}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-500">Marks:</span>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          max={q.maxMarks || totalMarks}
                          value={q.suggestedMarks}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            setQuestions((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, suggestedMarks: val } : item))
                            );
                          }}
                          className="w-16 rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-xs font-bold dark:border-slate-600 dark:bg-slate-900"
                        />
                        <span className="font-mono text-slate-500">/ {q.maxMarks}</span>
                      </div>
                    </div>
                    <p className="mt-1.5 text-slate-700 dark:text-slate-300">
                      <strong>Student wrote:</strong> {q.studentAnswer}
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      <strong>Marking note:</strong> {q.reason}
                    </p>
                  </div>
                ))}
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Teacher Overall Feedback</label>
                <textarea
                  rows={2}
                  value={overallFeedback}
                  onChange={(e) => setOverallFeedback(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => handleSaveSheet(false)}
                  disabled={saving}
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Save Draft
                </button>
                <button
                  onClick={() => handleSaveSheet(true)}
                  disabled={saving}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Approve &amp; Publish
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Previously Graded Sheets */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 font-semibold text-slate-900 dark:text-white">Recently Graded Sheets</h3>
        {loadingList ? (
          <p className="text-xs text-slate-500">Loading graded sheets...</p>
        ) : sheets.length === 0 ? (
          <p className="text-xs text-slate-500">No answer sheets graded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sheets.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">
                    {s.studentName} — {s.examTitle} ({s.subject})
                  </p>
                  <p className="text-slate-500">{s.feedback || 'Evaluated via EDU by DeenJourney AI Sheet Grader'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-extrabold text-blue-700 dark:text-blue-400">
                    {s.awardedMarks}/{s.totalMarks}
                  </span>
                  {s.status === 'published' ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Published
                    </span>
                  ) : (
                    <button
                      onClick={() => handlePublishExisting(s.id)}
                      className="rounded-md bg-blue-600 px-2.5 py-1 font-semibold text-white hover:bg-blue-700"
                    >
                      Publish Now
                    </button>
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
