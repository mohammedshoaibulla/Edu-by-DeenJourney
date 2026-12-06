import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Globe,
  Lightbulb,
  Loader2,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { Classroom } from '../../types';

interface TutorMessage {
  id: string;
  role: 'student' | 'tutor';
  mode: string;
  language: string;
  content: string;
  classroomId?: string | null;
  createdAt: number;
}

const TUTOR_MODES = [
  { id: 'explain_simply', label: 'Explain simply' },
  { id: 'examples', label: 'Explain with examples' },
  { id: 'step_by_step', label: 'Teach me step by step' },
  { id: 'quiz', label: 'Give me a quiz' },
  { id: 'test_me', label: 'Test my knowledge' },
  { id: 'explain_mistake', label: 'Explain my mistake' },
];

const LANGUAGES = ['English', 'Hindi', 'Urdu', 'Spanish', 'French', 'Arabic', 'Tamil', 'Bengali'];

export const PersonalTutorPanel: React.FC<{ classrooms: Classroom[] }> = ({ classrooms }) => {
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [input, setInput] = useState('');
  const [mode, setMode] = useState('explain_simply');
  const [language, setLanguage] = useState('English');
  const [hintFirst, setHintFirst] = useState(true);
  const [classroomId, setClassroomId] = useState(classrooms[0]?.id || '');

  const bottomRef = useRef<HTMLDivElement>(null);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await apiFetch<{ messages: TutorMessage[] }>('/api/edu/tutor/history');
      setMessages(res.messages || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load Personal AI Tutor history.');
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const sendMessage = async (customText?: string, customMode?: string) => {
    const textToSend = (customText ?? input).trim();
    if (!textToSend || sending) return;
    setSending(true);
    setError(null);
    if (!customText) setInput('');
    try {
      const res = await apiFetch<{ studentMessage: TutorMessage; tutorMessage: TutorMessage }>(
        '/api/edu/tutor/chat',
        {
          method: 'POST',
          body: JSON.stringify({
            message: textToSend,
            mode: customMode || mode,
            language,
            hintFirst,
            classroomId: classroomId || null,
          }),
        }
      );
      setMessages((prev) => [...prev, res.studentMessage, res.tutorMessage]);
    } catch (e: any) {
      setError(e?.message || 'Personal AI Tutor could not respond right now.');
    } finally {
      setSending(false);
    }
  };

  const handleClearHistory = async () => {
    try {
      await apiFetch('/api/edu/tutor/history', { method: 'DELETE' });
      setMessages([]);
    } catch (e: any) {
      setError(e?.message || 'Failed to clear history.');
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col h-[720px]">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Bot className="w-5 h-5 text-blue-600" />
            Personal AI Tutor
          </h2>
          <p className="text-xs text-slate-500">
            Grounded strictly in your enrolled classrooms, published lesson notes, and your own homework feedback.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={classroomId}
            onChange={(e) => setClassroomId(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700"
          >
            <option value="">All My Classrooms</option>
            {classrooms.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.subject})
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white">
            <Globe className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="text-xs font-medium text-slate-700 bg-transparent focus:outline-none"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setHintFirst((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
              hintFirst
                ? 'bg-amber-50 text-amber-800 border-amber-300'
                : 'bg-white text-slate-600 border-slate-300'
            }`}
            title="Give hints before revealing final answers"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            Hints First: {hintFirst ? 'ON' : 'OFF'}
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50"
              title="Clear my tutor history"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Mode Selector Strip */}
      <div className="px-5 py-2.5 border-b border-slate-100 flex flex-wrap items-center gap-1.5 bg-white">
        {TUTOR_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
              mode === m.id
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/40">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loadingHistory ? (
          <div className="flex items-center justify-center py-12 text-slate-500 gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Loading your study session...
          </div>
        ) : messages.length === 0 ? (
          <div className="max-w-xl mx-auto text-center py-10 space-y-4">
            <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center mx-auto">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Your Personal Study Coach</h3>
              <p className="text-xs text-slate-500 mt-1">
                Ask about any topic from your classes, review homework mistakes, or practice with hints in {language}.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
              {[
                { label: 'Review my recent homework mistake', mode: 'explain_mistake' },
                { label: 'Explain today’s lesson in simple words', mode: 'explain_simply' },
                { label: 'Give me a 4-question practice quiz', mode: 'quiz' },
                { label: 'Test my knowledge on my weak topic', mode: 'test_me' },
              ].map((starter) => (
                <button
                  key={starter.label}
                  onClick={() => {
                    setMode(starter.mode);
                    sendMessage(starter.label, starter.mode);
                  }}
                  className="p-3 rounded-xl bg-white border border-slate-200 hover:border-blue-400 text-xs font-medium text-slate-700 flex items-center gap-2 transition-colors"
                >
                  <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>{starter.label}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'student' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[82%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                  m.role === 'student'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-800 shadow-xs'
                }`}
              >
                <div className="flex items-center justify-between gap-3 mb-1">
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-wide ${
                      m.role === 'student' ? 'text-slate-300' : 'text-blue-600'
                    }`}
                  >
                    {m.role === 'student' ? 'You' : `AI Tutor (${m.language})`}
                  </span>
                  <span
                    className={`text-[10px] ${
                      m.role === 'student' ? 'text-slate-400' : 'text-slate-400'
                    }`}
                  >
                    {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                {m.content}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Thinking through a helpful explanation...
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="p-3.5 border-t border-slate-200 bg-white flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question, paste a problem, or ask for a step-by-step hint..."
          className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-blue-500"
          disabled={sending}
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
        >
          <Send className="w-4 h-4" /> Send
        </button>
      </form>
    </div>
  );
};
