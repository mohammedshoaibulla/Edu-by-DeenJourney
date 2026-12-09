import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { AiNoteElement, BoardElement, DiagramElement } from '../../types';

interface VoiceToBoardButtonProps {
  authorUid: string;
  subject?: string;
  onInsertElement: (el: BoardElement) => void;
  compact?: boolean;
}

type VoiceBoardMode = 'bullets' | 'formulas' | 'flowchart';

export const VoiceToBoardButton: React.FC<VoiceToBoardButtonProps> = ({
  authorUid,
  subject = '',
  onInsertElement,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [mode, setMode] = useState<VoiceBoardMode>('bullets');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const recognitionRef = useRef<any>(null);

  const hasSpeechApi =
    typeof window !== 'undefined' &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup errors
      }
    };
  }, []);

  const toggleListening = () => {
    setError('');
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    if (!hasSpeechApi) {
      setError('Live browser microphone dictation is unavailable here. Type or paste what you want to teach below.');
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    let finalAccum = transcript ? `${transcript.trim()} ` : '';
    rec.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalAccum += `${res[0].transcript.trim()} `;
        } else {
          interim += res[0].transcript;
        }
      }
      setTranscript((finalAccum + interim).trim());
    };
    rec.onerror = (ev: any) => {
      setListening(false);
      if (ev?.error !== 'aborted') {
        setError('Microphone permission denied or speech service unavailable. You can still type your explanation below.');
      }
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setError('Could not start microphone.');
    }
  };

  const handlePlaceOnBoard = async () => {
    if (transcript.trim().length < 4) {
      setError('Speak or type at least a short teaching phrase.');
      return;
    }
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        title: string;
        lines: string[];
        nodes: { id: string; label: string }[];
        edges: { from: string; to: string; label?: string }[];
      }>('/api/suite/voice-to-board', {
        method: 'POST',
        body: JSON.stringify({ transcript: transcript.trim(), mode, subject }),
      });

      const now = Date.now();
      if (mode === 'flowchart' && Array.isArray(res.nodes) && res.nodes.length >= 2) {
        const diag: DiagramElement = {
          id: `vdiag_${now}`,
          type: 'diagram',
          authorUid,
          color: '#1D4ED8',
          strokeWidth: 2,
          createdAt: now,
          x: 160,
          y: 120,
          width: 720,
          height: 360,
          title: res.title || 'Concept Flowchart',
          nodes: res.nodes.slice(0, 6).map((n, idx) => ({
            id: n.id || `n${idx + 1}`,
            label: n.label,
            x: 100 + (idx % 3) * 230,
            y: 110 + Math.floor(idx / 3) * 145,
          })),
          edges: (res.edges || []).map((e) => ({
            from: e.from,
            to: e.to,
            label: e.label || '',
          })),
        };
        onInsertElement(diag);
      } else {
        const note: AiNoteElement = {
          id: `vnote_${now}`,
          type: 'ai_note',
          authorUid,
          color: mode === 'formulas' ? '#047857' : '#1D4ED8',
          strokeWidth: 2,
          createdAt: now,
          x: 180,
          y: 130,
          width: 560,
          title: res.title || (mode === 'formulas' ? 'Formulas & Steps' : 'Voice Board Notes'),
          lines: res.lines || [transcript.trim()],
          variant: mode === 'formulas' ? 'math' : 'assistant',
        };
        onInsertElement(note);
      }

      setTranscript('');
      setOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Could not convert speech to whiteboard notes.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
          listening
            ? 'border-rose-500 bg-rose-600 text-white'
            : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300'
        }`}
        title="Voice-to-Whiteboard Teaching Mode"
      >
        <Mic className="h-3.5 w-3.5" />
        {!compact && <span className="hidden lg:inline">Voice-to-Board</span>}
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
              <Mic className="h-3.5 w-3.5 text-indigo-600" /> Voice-to-Whiteboard AI
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="mt-1 text-[11px] text-slate-500">
            Speak naturally while teaching — EDU by DeenJourney converts your voice into clean board notes, equations, or flowcharts.
          </p>

          <div className="mt-3 flex gap-1">
            {(
              [
                { id: 'bullets', label: 'Bullets' },
                { id: 'formulas', label: 'Formulas' },
                { id: 'flowchart', label: 'Flowchart' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`flex-1 rounded-lg py-1.5 text-[11px] font-semibold ${
                  mode === m.id
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="mt-3">
            <button
              type="button"
              onClick={toggleListening}
              className={`flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition ${
                listening
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {listening ? 'Stop Listening' : 'Start Live Dictation'}
            </button>
          </div>

          <textarea
            rows={3}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Your spoken words appear here (or type/edit directly)..."
            className="mt-2.5 w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />

          {error && (
            <p className="mt-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">{error}</p>
          )}

          <button
            type="button"
            onClick={handlePlaceOnBoard}
            disabled={loading || transcript.trim().length < 4}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {loading ? 'Formatting for Board...' : 'Write onto Whiteboard'}
          </button>
        </div>
      )}
    </div>
  );
};
