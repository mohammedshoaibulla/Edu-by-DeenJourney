import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  CheckCircle2,
  History,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Search,
  SkipBack,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useEscapeKey } from '../../lib/keyboardShortcuts';
import { SmartCanvas } from '../SmartCanvas';
import type { BoardElement, BoardPage, BoardSurface } from '../../types';

interface TimelineEvent {
  id: string;
  index: number;
  actorUid: string;
  actorName: string;
  eventType: string;
  pageIndex: number;
  label: string;
  payload: any;
  createdAt: number;
  offsetSeconds: number;
}

interface TimeMachineModalProps {
  classroomId: string;
  classroomTitle: string;
  initialSurface: BoardSurface;
  initialCustomBgColor: string;
  currentUid: string;
  isInstructor: boolean;
  onRestoreBoard: (pages: BoardPage[], surface: BoardSurface, customBgColor: string) => void;
  onClose: () => void;
}

function formatOffset(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const TimeMachineModal: React.FC<TimeMachineModalProps> = ({
  classroomId,
  classroomTitle,
  initialSurface,
  initialCustomBgColor,
  currentUid,
  isInstructor,
  onRestoreBoard,
  onClose,
}) => {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  useEscapeKey(true, onClose);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [bookmarkLabel, setBookmarkLabel] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [savingBookmark, setSavingBookmark] = useState(false);

  const emptyCursors = useMemo(() => new Map(), []);

  const loadTimeline = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ events: TimelineEvent[] }>(
        `/api/edu/classrooms/${encodeURIComponent(classroomId)}/timeline`
      );
      const list = res.events || [];
      setEvents(list);
      setStepIndex(list.length > 0 ? list.length - 1 : 0);
    } catch (e: any) {
      setError(e?.message || 'Could not load Time Machine history.');
    } finally {
      setLoading(false);
    }
  }, [classroomId]);

  useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  // Playback interval
  useEffect(() => {
    if (!playing || events.length === 0) return;
    if (stepIndex >= events.length - 1) {
      setPlaying(false);
      return;
    }
    const intervalMs = Math.max(120, Math.round(700 / speed));
    const t = setInterval(() => {
      setStepIndex((cur) => {
        if (cur >= events.length - 1) {
          setPlaying(false);
          return cur;
        }
        return cur + 1;
      });
    }, intervalMs);
    return () => clearInterval(t);
  }, [playing, speed, events.length, stepIndex]);

  // Deterministically reconstruct pages & surface up to stepIndex
  const reconstructed = useMemo(() => {
    const pagesMap = new Map<number, BoardElement[]>();
    pagesMap.set(0, []);
    let surface: BoardSurface = initialSurface;
    let customBgColor = initialCustomBgColor || '#FFFFFF';
    let activePage = 0;

    const limit = Math.min(stepIndex, events.length - 1);
    for (let i = 0; i <= limit; i++) {
      const ev = events[i];
      if (!ev) continue;
      const pIdx = Number(ev.pageIndex || 0);
      if (!pagesMap.has(pIdx)) pagesMap.set(pIdx, []);
      const list = pagesMap.get(pIdx)!;

      if (ev.eventType === 'element:add' && ev.payload?.element?.id) {
        activePage = pIdx;
        if (!list.some((el) => el.id === ev.payload.element.id)) {
          list.push(ev.payload.element);
        }
      } else if (ev.eventType === 'element:update' && ev.payload?.element?.id) {
        activePage = pIdx;
        const idx = list.findIndex((el) => el.id === ev.payload.element.id);
        if (idx === -1) list.push(ev.payload.element);
        else list[idx] = ev.payload.element;
      } else if (ev.eventType === 'element:delete' && ev.payload?.elementId) {
        activePage = pIdx;
        pagesMap.set(
          pIdx,
          list.filter((el) => el.id !== ev.payload.elementId)
        );
      } else if (ev.eventType === 'board:clear') {
        activePage = pIdx;
        pagesMap.set(pIdx, []);
      } else if (ev.eventType === 'board:surface') {
        if (ev.payload?.surface) surface = ev.payload.surface as BoardSurface;
        if (ev.payload?.customBgColor) customBgColor = String(ev.payload.customBgColor);
      }
    }

    const maxPage = Math.max(0, ...Array.from(pagesMap.keys()));
    const pages: BoardPage[] = [];
    for (let i = 0; i <= maxPage; i++) {
      pages.push({
        id: `page-${i + 1}`,
        title: `Page ${i + 1}`,
        elements: pagesMap.get(i) || [],
      });
    }

    return {
      pages,
      activePageIndex: activePage,
      activeElements: pages[activePage]?.elements || [],
      surface,
      customBgColor,
    };
  }, [events, stepIndex, initialSurface, initialCustomBgColor]);

  const filteredMoments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (ev) =>
        ev.label.toLowerCase().includes(q) ||
        ev.actorName.toLowerCase().includes(q) ||
        ev.eventType.toLowerCase().includes(q)
    );
  }, [events, searchQuery]);

  const handleAddBookmark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookmarkLabel.trim()) return;
    setSavingBookmark(true);
    setError(null);
    try {
      await apiFetch(`/api/edu/classrooms/${encodeURIComponent(classroomId)}/timeline/bookmark`, {
        method: 'POST',
        body: JSON.stringify({
          label: bookmarkLabel.trim(),
          pageIndex: reconstructed.activePageIndex,
        }),
      });
      setBookmarkLabel('');
      setNotice('Lesson moment bookmarked on timeline.');
      await loadTimeline();
    } catch (err: any) {
      setError(err?.message || 'Could not add bookmark.');
    } finally {
      setSavingBookmark(false);
    }
  };

  const handleRestore = async () => {
    if (!isInstructor || events.length === 0) return;
    setRestoring(true);
    setError(null);
    try {
      await apiFetch(`/api/edu/classrooms/${encodeURIComponent(classroomId)}/timeline/restore`, {
        method: 'POST',
        body: JSON.stringify({
          pages: reconstructed.pages,
          surface: reconstructed.surface,
          customBgColor: reconstructed.customBgColor,
          activePageIndex: reconstructed.activePageIndex,
        }),
      });
      onRestoreBoard(reconstructed.pages, reconstructed.surface, reconstructed.customBgColor);
      setNotice('Board restored to selected Time Machine moment and synced to all participants.');
    } catch (err: any) {
      setError(err?.message || 'Could not restore board state.');
    } finally {
      setRestoring(false);
    }
  };

  const currentEvent = events[stepIndex] || null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Time Machine Whiteboard — {classroomTitle}
              </h2>
              <p className="text-xs text-slate-500">
                Replay every stroke, shape, text edit, and erasure step-by-step or jump to key lesson moments.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="mx-5 mt-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Body */}
        {loading ? (
          <div className="flex-1 flex items-center justify-center py-20 text-slate-500 gap-2 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" /> Loading recorded lesson timeline...
          </div>
        ) : events.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-20 px-6 text-center space-y-2">
            <History className="w-9 h-9 text-slate-300" />
            <p className="text-sm font-semibold text-slate-800">No board events recorded yet</p>
            <p className="text-xs text-slate-500 max-w-md">
              Start drawing, writing text, adding shapes, or solving equations on the classroom whiteboard. Every stroke and action is automatically recorded for step-by-step replay.
            </p>
          </div>
        ) : (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 min-h-0 overflow-hidden">
            {/* Canvas Replay Area */}
            <div className="lg:col-span-3 flex flex-col bg-slate-100 p-4 gap-3 min-h-0">
              <div className="flex-1 relative rounded-xl overflow-hidden border border-slate-300 bg-white min-h-[320px]">
                <SmartCanvas
                  elements={reconstructed.activeElements}
                  surface={reconstructed.surface}
                  customBgColor={reconstructed.customBgColor}
                  activeTool="select"
                  color="#0F172A"
                  strokeWidth={3}
                  smartShapeEnabled={false}
                  canDraw={false}
                  currentUid={currentUid}
                  remoteCursors={emptyCursors}
                  laserTrails={[]}
                  onAddElement={() => {}}
                  onUpdateElement={() => {}}
                  onDeleteElement={() => {}}
                />
                {currentEvent && (
                  <div className="absolute bottom-3 left-3 bg-slate-900/85 text-white px-3 py-1.5 rounded-lg text-xs font-medium backdrop-blur-xs">
                    [{formatOffset(currentEvent.offsetSeconds)}] {currentEvent.actorName}:{' '}
                    {currentEvent.label}
                  </div>
                )}
              </div>

              {/* Scrubber & Playback Controls */}
              <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, events.length - 1)}
                  value={stepIndex}
                  onChange={(e) => {
                    setPlaying(false);
                    setStepIndex(Number(e.target.value));
                  }}
                  className="w-full accent-blue-600 cursor-pointer"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setPlaying(false);
                        setStepIndex(0);
                      }}
                      className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
                      title="Jump to start"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        if (stepIndex >= events.length - 1) setStepIndex(0);
                        setPlaying((p) => !p);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                    >
                      {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {playing ? 'Pause' : 'Replay Lesson'}
                    </button>

                    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                      {[0.5, 1, 2, 4].map((sp) => (
                        <button
                          key={sp}
                          onClick={() => setSpeed(sp)}
                          className={`px-2 py-1 rounded font-semibold ${
                            speed === sp ? 'bg-slate-900 text-white' : 'text-slate-600'
                          }`}
                        >
                          {sp}×
                        </button>
                      ))}
                    </div>

                    <span className="text-xs font-mono text-slate-600 ml-1">
                      Step {stepIndex + 1} / {events.length}
                    </span>
                  </div>

                  {isInstructor && (
                    <button
                      onClick={handleRestore}
                      disabled={restoring}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                    >
                      {restoring ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                      Restore Board to This Moment
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Right Sidebar: Search Moments & Add Bookmark */}
            <div className="border-l border-slate-200 bg-white flex flex-col min-h-0">
              <div className="p-3.5 border-b border-slate-200 space-y-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search moments, text, shapes..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                {isInstructor && (
                  <form onSubmit={handleAddBookmark} className="flex gap-1.5">
                    <input
                      type="text"
                      value={bookmarkLabel}
                      onChange={(e) => setBookmarkLabel(e.target.value)}
                      placeholder="Bookmark moment..."
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={savingBookmark || !bookmarkLabel.trim()}
                      className="p-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                      title="Add timeline bookmark"
                    >
                      <BookmarkPlus className="w-4 h-4" />
                    </button>
                  </form>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
                {filteredMoments.map((ev) => {
                  const isActive = ev.index === stepIndex;
                  const isBookmark = ev.eventType === 'bookmark';
                  return (
                    <button
                      key={ev.id}
                      onClick={() => {
                        setPlaying(false);
                        setStepIndex(ev.index);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                        isActive
                          ? 'bg-blue-600 text-white border-blue-600'
                          : isBookmark
                            ? 'bg-amber-50 border-amber-200 text-amber-950 hover:bg-amber-100'
                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate">{ev.label}</span>
                        <span
                          className={`font-mono text-[10px] shrink-0 ${
                            isActive ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          {formatOffset(ev.offsetSeconds)}
                        </span>
                      </div>
                      <p
                        className={`text-[10px] mt-0.5 truncate ${
                          isActive ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        {ev.actorName} · Page {ev.pageIndex + 1}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
