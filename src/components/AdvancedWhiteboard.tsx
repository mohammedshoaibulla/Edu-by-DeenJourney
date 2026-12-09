import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  CopyPlus,
  Download,
  Eraser,
  ExternalLink,
  FlaskConical,
  Grid,
  Hand,
  Highlighter,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  Pen,
  Pencil,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Ruler,
  Shapes,
  Sparkles,
  Square,
  SquareDot,
  Star,
  StickyNote,
  Trash2,
  Triangle,
  Type as TypeIcon,
  Undo2,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import { isDarkBoardSurface, SmartCanvas, type SmartCanvasHandle } from './SmartCanvas';
import { VoiceToBoardButton } from './edu/VoiceToBoardButton';
import { VirtualScienceLab } from './edu/VirtualScienceLab';
import { apiFetch } from '../lib/api';
import { useEscapeKey } from '../lib/keyboardShortcuts';
import { getAccessToken, googleSignIn } from '../lib/firebase';
import { createGoogleMeetSpace } from '../lib/googleWorkspace';
import { sampleGraphFunction } from '../utils/mathParser';
import { computeShapeMeasurements } from '../utils/shapeRecognition';
import type {
  AiAnalysisResult,
  BoardElement,
  BoardPage,
  BoardSurface,
  DrawingTool,
  GeometryToolState,
  LaserTrailPoint,
} from '../types';

interface AdvancedWhiteboardProps {
  initialMeetUri?: string;
  onMeetCreated?: (uri: string) => void;
  onExit?: () => void;
}

const STROKE_COLORS = [
  '#0F172A',
  '#FFFFFF',
  '#1D4ED8',
  '#047857',
  '#DC2626',
  '#D97706',
  '#7C3AED',
  '#0891B2',
];

const STICKY_COLORS = ['#FEF3C7', '#DCFCE7', '#DBEAFE', '#FCE7F3', '#EDE9FE'];

const MATH_SYMBOLS = [
  'π',
  '√',
  '²',
  '³',
  '±',
  '×',
  '÷',
  '≈',
  '≠',
  '≤',
  '≥',
  '°',
  '∫',
  '∑',
  'θ',
  'Δ',
  '∞',
  '→',
];

const SURFACES: { id: BoardSurface; label: string }[] = [
  { id: 'whiteboard', label: 'Whiteboard' },
  { id: 'blackboard-green', label: 'Green Chalkboard' },
  { id: 'blackboard-slate', label: 'Slate Blackboard' },
  { id: 'blueboard', label: 'Blueboard' },
  { id: 'graph', label: 'Grid Paper' },
  { id: 'coordinate', label: 'Coordinate Plane' },
  { id: 'ruled', label: 'Ruled Paper' },
  { id: 'dots', label: 'Dotted Paper' },
  { id: 'custom', label: 'Custom Color' },
];

const INITIAL_PAGES: BoardPage[] = [
  {
    id: 'page-1',
    title: 'Page 1',
    elements: [
      {
        id: 'adv_txt_1',
        type: 'text',
        authorUid: 'local',
        color: '#0F172A',
        strokeWidth: 2,
        x: 90,
        y: 95,
        text: 'Solve:  2x² - 7x + 3 = 0',
        fontSize: 36,
        createdAt: 1,
      },
      {
        id: 'adv_circ_1',
        type: 'circle',
        authorUid: 'local',
        color: '#1D4ED8',
        strokeWidth: 3,
        cx: 1210,
        cy: 390,
        r: 150,
        showMeasurements: true,
        createdAt: 2,
      },
    ],
  },
];

export const AdvancedWhiteboard: React.FC<AdvancedWhiteboardProps> = ({
  initialMeetUri = '',
  onMeetCreated,
  onExit,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<SmartCanvasHandle>(null);

  const [pages, setPages] = useState<BoardPage[]>(INITIAL_PAGES);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [showScienceLab, setShowScienceLab] = useState(false);
  const [surface, setSurface] = useState<BoardSurface>('whiteboard');
  const [customBgColor, setCustomBgColor] = useState('#FFFFFF');

  // Pro drawing controls
  const [activeTool, setActiveTool] = useState<DrawingTool>('pen');
  const [color, setColor] = useState('#0F172A');
  const [fillColor, setFillColor] = useState('transparent');
  const [stickyNoteColor, setStickyNoteColor] = useState('#FEF3C7');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [opacity, setOpacity] = useState(1);
  const [smartShapeEnabled, setSmartShapeEnabled] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [laserTrails, setLaserTrails] = useState<LaserTrailPoint[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<BoardElement[][]>([]);
  const [redoStack, setRedoStack] = useState<BoardElement[][]>([]);

  // Floating drawers
  const [showShapesMenu, setShowShapesMenu] = useState(false);
  const [showMathDrawer, setShowMathDrawer] = useState(false);
  const [showBoardMenu, setShowBoardMenu] = useState(false);

  useEscapeKey(showBoardMenu, () => setShowBoardMenu(false));
  useEscapeKey(showShapesMenu, () => setShowShapesMenu(false));
  useEscapeKey(showMathDrawer, () => setShowMathDrawer(false));
  useEscapeKey(showScienceLab, () => setShowScienceLab(false));

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Draggable on-canvas geometry instruments
  const [geometryTools, setGeometryTools] = useState<GeometryToolState>({
    ruler: { active: false, x: 400, y: 420, angle: 0 },
    protractor: { active: false, x: 760, y: 520 },
    compass: { active: false, cx: 800, cy: 460, radius: 140 },
    setSquare: { active: false, x: 520, y: 540, angle: 0 },
  });

  // Graph plotter
  const [graphExpr, setGraphExpr] = useState('y = 0.25*x^2 - 2');
  const [graphError, setGraphError] = useState('');

  // Auto-shape undo toast
  const [snapToast, setSnapToast] = useState<{
    label: string;
    snappedId: string;
    original: BoardElement;
  } | null>(null);

  // AI Math Solver panel
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [solving, setSolving] = useState(false);
  const [analysis, setAnalysis] = useState<AiAnalysisResult | null>(null);
  const [aiError, setAiError] = useState('');

  // Direct Google Meet quick-launch from whiteboard
  const [meetUri, setMeetUri] = useState(initialMeetUri);
  const [creatingMeet, setCreatingMeet] = useState(false);
  const [meetCopied, setMeetCopied] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (initialMeetUri) setMeetUri(initialMeetUri);
  }, [initialMeetUri]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  }, []);

  const currentPage = pages[activePageIndex] || pages[0];
  const elements = currentPage?.elements || [];

  const selectedElement = useMemo(
    () => elements.find((el) => el.id === selectedId) || null,
    [elements, selectedId]
  );

  const selectedMeasurements = useMemo(
    () => (selectedElement ? computeShapeMeasurements(selectedElement) : null),
    [selectedElement]
  );

  // Fade laser points
  useEffect(() => {
    const id = window.setInterval(() => {
      setLaserTrails((prev) => prev.filter((p) => Date.now() - p.createdAt < 1200));
    }, 280);
    return () => window.clearInterval(id);
  }, []);

  // Element handlers
  const handleAddElement = useCallback(
    (el: BoardElement, snapInfo?: { label: string; originalFreehand: BoardElement }) => {
      setUndoStack((prev) => [...prev.slice(-30), elements]);
      setRedoStack([]);
      setPages((prev) =>
        prev.map((pg, idx) =>
          idx === activePageIndex ? { ...pg, elements: [...pg.elements, el] } : pg
        )
      );
      if (snapInfo) {
        setSnapToast({
          label: snapInfo.label,
          snappedId: el.id,
          original: snapInfo.originalFreehand,
        });
      }
    },
    [activePageIndex, elements]
  );

  const handleUpdateElement = useCallback(
    (el: BoardElement) => {
      setPages((prev) =>
        prev.map((pg, idx) =>
          idx === activePageIndex
            ? { ...pg, elements: pg.elements.map((x) => (x.id === el.id ? el : x)) }
            : pg
        )
      );
    },
    [activePageIndex]
  );

  const handleDeleteElement = useCallback(
    (id: string) => {
      setUndoStack((prev) => [...prev.slice(-30), elements]);
      setRedoStack([]);
      setPages((prev) =>
        prev.map((pg, idx) =>
          idx === activePageIndex
            ? { ...pg, elements: pg.elements.filter((x) => x.id !== id) }
            : pg
        )
      );
      if (selectedId === id) setSelectedId(null);
    },
    [activePageIndex, elements, selectedId]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedElement) return;
    const copyId = `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    let cloned: BoardElement;
    if ('x' in selectedElement && 'y' in selectedElement) {
      cloned = { ...selectedElement, id: copyId, x: selectedElement.x + 28, y: selectedElement.y + 28 };
    } else if ('cx' in selectedElement && 'cy' in selectedElement) {
      cloned = { ...selectedElement, id: copyId, cx: selectedElement.cx + 28, cy: selectedElement.cy + 28 };
    } else if (selectedElement.type === 'triangle') {
      cloned = {
        ...selectedElement,
        id: copyId,
        p1: { x: selectedElement.p1.x + 28, y: selectedElement.p1.y + 28 },
        p2: { x: selectedElement.p2.x + 28, y: selectedElement.p2.y + 28 },
        p3: { x: selectedElement.p3.x + 28, y: selectedElement.p3.y + 28 },
      };
    } else if (selectedElement.type === 'line' || selectedElement.type === 'arrow') {
      cloned = {
        ...selectedElement,
        id: copyId,
        x1: selectedElement.x1 + 28,
        y1: selectedElement.y1 + 28,
        x2: selectedElement.x2 + 28,
        y2: selectedElement.y2 + 28,
      };
    } else {
      cloned = { ...selectedElement, id: copyId };
    }
    handleAddElement(cloned);
    setSelectedId(copyId);
    showToast('Element duplicated.');
  }, [selectedElement, handleAddElement, showToast]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, elements]);
    setUndoStack((u) => u.slice(0, -1));
    setPages((prev) =>
      prev.map((pg, idx) => (idx === activePageIndex ? { ...pg, elements: prevSnapshot } : pg))
    );
  }, [undoStack, elements, activePageIndex]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const nextSnapshot = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, elements]);
    setRedoStack((r) => r.slice(0, -1));
    setPages((prev) =>
      prev.map((pg, idx) => (idx === activePageIndex ? { ...pg, elements: nextSnapshot } : pg))
    );
  }, [redoStack, elements, activePageIndex]);

  // Pro keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && selectedElement) {
        e.preventDefault();
        handleDuplicateSelected();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'v') setActiveTool('select');
        else if (k === 'h') setActiveTool('pan');
        else if (k === 'p') setActiveTool('pen');
        else if (k === 'e') setActiveTool('eraser');
        else if (k === 't') setActiveTool('text');
        else if (k === 'l') setActiveTool('laser');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleDuplicateSelected, selectedElement]);

  const handleSurfaceChange = (nextSurface: BoardSurface, nextCustom = customBgColor) => {
    setSurface(nextSurface);
    setCustomBgColor(nextCustom);
    const darkBg = isDarkBoardSurface(nextSurface, nextCustom);
    if (darkBg && color === '#0F172A') setColor('#FFFFFF');
    if (!darkBg && color === '#FFFFFF') setColor('#0F172A');
  };

  const handleInsertLocalImage = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      handleAddElement({
        id: `img_${Date.now()}`,
        type: 'image',
        authorUid: 'local',
        color,
        strokeWidth: 2,
        x: 240,
        y: 150,
        width: 440,
        height: 300,
        src: String(reader.result || ''),
        createdAt: Date.now(),
      });
      setActiveTool('select');
      showToast('Image inserted onto whiteboard.');
    };
    reader.readAsDataURL(file);
  };

  const handlePlotEquation = () => {
    setGraphError('');
    try {
      const samples = sampleGraphFunction(graphExpr, -10, 10, 220);
      if (samples.filter((s) => Number.isFinite(s.y)).length < 5) {
        setGraphError('Equation could not be evaluated over [-10, 10].');
        return;
      }
      handleAddElement({
        id: `grp_${Date.now()}`,
        type: 'graph_plot',
        authorUid: 'local',
        color: '#1D4ED8',
        strokeWidth: 3,
        x: 200,
        y: 140,
        width: 520,
        height: 380,
        expression: graphExpr,
        xMin: -10,
        xMax: 10,
        yMin: -10,
        yMax: 10,
        samples,
        createdAt: Date.now(),
      });
      showToast(`Plotted ${graphExpr}`);
    } catch (err: any) {
      setGraphError(err?.message || 'Invalid equation syntax.');
    }
  };

  const handleInsert3D = (kind: 'cube' | 'cylinder' | 'cone' | 'sphere' | 'pyramid') => {
    handleAddElement({
      id: `s3d_${Date.now()}`,
      type: 'shape_3d',
      shapeKind: kind,
      authorUid: 'local',
      color,
      strokeWidth: 3,
      x: 680 + Math.round(Math.random() * 100),
      y: 340 + Math.round(Math.random() * 80),
      size: 150,
      createdAt: Date.now(),
    });
    setActiveTool('select');
  };

  const handleCompassStamp = () => {
    const c = geometryTools.compass;
    handleAddElement({
      id: `cmp_${Date.now()}`,
      type: 'circle',
      authorUid: 'local',
      color,
      fill: fillColor,
      strokeWidth,
      cx: c.cx,
      cy: c.cy,
      r: c.radius,
      showMeasurements: true,
      createdAt: Date.now(),
    });
    showToast('Compass circle stamped onto board.');
  };

  const handleInsertSymbol = (sym: string) => {
    handleAddElement({
      id: `sym_${Date.now()}`,
      type: 'text',
      authorUid: 'local',
      color,
      strokeWidth: 2,
      x: 240 + Math.round(Math.random() * 200),
      y: 260 + Math.round(Math.random() * 140),
      text: sym,
      fontSize: 40,
      createdAt: Date.now(),
    });
  };

  const handleSolveProblem = async () => {
    const img = canvasRef.current?.exportPngDataUrl();
    if (!img) return;
    setAiPanelOpen(true);
    setSolving(true);
    setAiError('');
    try {
      const typedTexts = elements
        .filter((el) => el.type === 'text' || el.type === 'sticky')
        .map((el: any) => el.text);
      const res = await apiFetch<{ analysis: AiAnalysisResult }>('/api/ai/demo-solve', {
        method: 'POST',
        body: JSON.stringify({ imageBase64: img, typedTexts, subject: 'Mathematics' }),
      });
      setAnalysis(res.analysis);
    } catch (err: any) {
      setAiError(err?.message || 'Unable to reach AI Math Solver right now.');
    } finally {
      setSolving(false);
    }
  };

  const handleStartGoogleMeet = async () => {
    setCreatingMeet(true);
    try {
      let token = getAccessToken();
      if (!token) {
        const res = await googleSignIn();
        token = res.accessToken;
      }
      const space = await createGoogleMeetSpace(token);
      setMeetUri(space.meetingUri);
      onMeetCreated?.(space.meetingUri);
      showToast('Live Google Meet created! Click Join Google Meet to open.');
    } catch (err: any) {
      showToast(err?.message || 'Could not create Google Meet space.');
    } finally {
      setCreatingMeet(false);
    }
  };

  const downloadImage = (format: 'png' | 'jpg') => {
    const url =
      format === 'png'
        ? canvasRef.current?.exportPngDataUrl()
        : canvasRef.current?.exportJpgDataUrl();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `edu-by-deenjourney-page-${activePageIndex + 1}.${format}`;
    a.click();
    setShowBoardMenu(false);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && stageRef.current) {
      stageRef.current.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const handleExitBoard = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
    onExit?.();
  };

  return (
    <div
      ref={stageRef}
      className={`flex flex-col overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100 ${
        isFullscreen ? 'h-screen w-screen' : 'h-[calc(100vh-6.75rem)] sm:h-[calc(100vh-4rem)]'
      }`}
    >
      {/* Top Advanced Whiteboard Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 no-print dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          {onExit && (
            <button
              type="button"
              onClick={handleExitBoard}
              title="Exit Board"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Exit</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSolveProblem}
            disabled={solving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
          >
            <Calculator className="h-3.5 w-3.5" />
            {solving ? 'SOLVING...' : 'SOLVE PROBLEM'}
          </button>

          <VoiceToBoardButton
            authorUid="whiteboard_user"
            onInsertElement={(el) => {
              handleAddElement(el);
              showToast('Voice notes added to whiteboard!');
            }}
          />

          <button
            type="button"
            onClick={() => setShowScienceLab(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
            title="Open Interactive Virtual Science Lab"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Science Lab</span>
          </button>

          {/* Board Surfaces & Export Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowBoardMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Layers className="h-3.5 w-3.5" />
              Surface & Export
            </button>
            {showBoardMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowBoardMenu(false)}
                  aria-hidden="true"
                />
                <div className="absolute left-0 z-50 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Board Surface
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowBoardMenu(false)}
                      aria-label="Close surface menu"
                      title="Close"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {SURFACES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          handleSurfaceChange(s.id);
                          if (s.id !== 'custom') setShowBoardMenu(false);
                        }}
                        className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-medium ${
                          surface === s.id
                            ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                            : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  {surface === 'custom' && (
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span>Custom Background</span>
                      <input
                        type="color"
                        value={customBgColor}
                        onChange={(e) => handleSurfaceChange('custom', e.target.value)}
                      />
                    </div>
                  )}
                  <div className="my-2.5 border-t border-slate-100 dark:border-slate-800" />
                  <p className="text-xs font-semibold text-slate-500">Export Board</p>
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => downloadImage('png')}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-slate-200 py-1.5 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Download className="h-3 w-3" /> PNG
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadImage('jpg')}
                      className="flex-1 rounded-md border border-slate-200 py-1.5 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      JPG
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowBoardMenu(false);
                        window.print();
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-slate-200 py-1.5 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Printer className="h-3 w-3" /> PDF
                    </button>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    {onExit ? (
                      <button
                        type="button"
                        onClick={() => {
                          setShowBoardMenu(false);
                          handleExitBoard();
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                      >
                        <ArrowLeft className="h-3 w-3" /> Exit Board
                      </button>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      onClick={() => setShowBoardMenu(false)}
                      className="rounded-md bg-slate-900 px-3 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                    >
                      Done
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Snap to Grid & Auto-Shape Toggles */}
          <button
            type="button"
            onClick={() => setSnapToGrid((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
              snapToGrid
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
            }`}
            title="Toggle Magnetic Grid Snap"
          >
            <Grid className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Grid Snap</span>
          </button>

          <label className="hidden cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 sm:inline-flex dark:border-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={smartShapeEnabled}
              onChange={(e) => setSmartShapeEnabled(e.target.checked)}
            />
            AI Smart Shapes
          </label>
        </div>

        {/* Right: Direct Google Meet Online Class Launch + Fullscreen + AI Panel */}
        <div className="flex items-center gap-1.5">
          {meetUri ? (
            <div className="flex items-center gap-1">
              <a
                href={meetUri}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Video className="h-3.5 w-3.5" />
                Join Google Meet
                <ExternalLink className="h-3 w-3" />
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(meetUri).catch(() => {});
                  setMeetCopied(true);
                  setTimeout(() => setMeetCopied(false), 1800);
                }}
                title="Copy Google Meet link"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              >
                {meetCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleStartGoogleMeet}
              disabled={creatingMeet}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Video className="h-3.5 w-3.5" />
              {creatingMeet ? 'Creating Meet...' : 'Start Google Meet'}
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-medium ${
              isFullscreen
                ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                : 'w-8 border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" />
                <span>Exit Fullscreen</span>
              </>
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setAiPanelOpen((v) => !v)}
            title="Toggle AI Math Panel"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            {aiPanelOpen ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Style, Color, Thickness, Opacity, Fill & Multi-Page Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs no-print dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            {STROKE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`h-5 w-5 rounded-full border ${
                  color === c ? 'ring-2 ring-blue-600 ring-offset-1' : 'border-slate-300'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              title="Custom Ink Color"
              className="h-5 w-6 cursor-pointer rounded border border-slate-300"
            />
          </div>

          <span className="h-4 w-px bg-slate-300 dark:bg-slate-700" />

          <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            Size ({strokeWidth}px)
            <input
              type="range"
              min={1}
              max={20}
              value={strokeWidth}
              onChange={(e) => setStrokeWidth(Number(e.target.value))}
              className="w-16"
            />
          </label>

          <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            Opacity
            <input
              type="range"
              min={20}
              max={100}
              value={Math.round(opacity * 100)}
              onChange={(e) => setOpacity(Number(e.target.value) / 100)}
              className="w-14"
            />
          </label>

          <label className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400">
            Fill
            <input
              type="color"
              value={fillColor === 'transparent' ? '#dbeafe' : fillColor}
              onChange={(e) => setFillColor(e.target.value)}
              className="h-5 w-6 cursor-pointer rounded border border-slate-300"
            />
            {fillColor !== 'transparent' && (
              <button
                type="button"
                onClick={() => setFillColor('transparent')}
                className="text-[10px] text-slate-500 hover:underline"
              >
                none
              </button>
            )}
          </label>

          {activeTool === 'sticky' && (
            <div className="flex items-center gap-1 border-l border-slate-300 pl-2 dark:border-slate-700">
              <span className="text-[11px] text-slate-500">Note:</span>
              {STICKY_COLORS.map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setStickyNoteColor(sc)}
                  className={`h-4 w-4 rounded border ${
                    stickyNoteColor === sc ? 'ring-2 ring-blue-600' : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: sc }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Multi-Page Switcher */}
        <div className="flex items-center gap-1">
          {pages.map((pg, idx) => (
            <button
              key={pg.id}
              type="button"
              onClick={() => {
                setActivePageIndex(idx);
                setSelectedId(null);
              }}
              className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                idx === activePageIndex
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              Page {idx + 1}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              const nextIdx = pages.length;
              setPages((prev) => [
                ...prev,
                { id: `page-${Date.now()}`, title: `Page ${nextIdx + 1}`, elements: [] },
              ]);
              setActivePageIndex(nextIdx);
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
            title="Add Board Page"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Studio Area */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* Left Vertical Pro Tool Dock */}
        <div className="flex w-14 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-slate-200 bg-white py-2 no-print dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              { id: 'select', icon: MousePointer2, label: 'Select / Resize / Move (V)' },
              { id: 'pan', icon: Hand, label: 'Pan Board (H or Space+Drag)' },
              { id: 'lasso', icon: SquareDot, label: 'Lasso Select' },
              { id: 'pen', icon: Pen, label: 'Smooth Pen (P)' },
              { id: 'pencil', icon: Pencil, label: 'Graphite Pencil' },
              { id: 'marker', icon: Wand2, label: 'Bold Marker' },
              { id: 'chalk', icon: Sparkles, label: 'Textured Chalk' },
              { id: 'highlighter', icon: Highlighter, label: 'Highlighter' },
              { id: 'text', icon: TypeIcon, label: 'Text & Equations (T)' },
              { id: 'sticky', icon: StickyNote, label: 'Sticky Note' },
              { id: 'laser', icon: Sparkles, label: 'Laser Pointer (L)' },
              { id: 'eraser', icon: Eraser, label: 'Smart Eraser (E)' },
            ] as { id: DrawingTool; icon: React.FC<{ className?: string }>; label: string }[]
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTool(t.id)}
                title={t.label}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
                  activeTool === t.id
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setShowShapesMenu((v) => !v);
              setShowMathDrawer(false);
            }}
            title="2D Geometric Shapes"
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
              showShapesMenu
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Shapes className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowMathDrawer((v) => !v);
              setShowShapesMenu(false);
            }}
            title="Math Instruments (Draggable Ruler, Protractor, Compass, Set Square, Graph Plotter, 3D Solids)"
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
              showMathDrawer
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Ruler className="h-4 w-4" />
          </button>

          <label
            title="Insert Image onto Board"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ImageIcon className="h-4 w-4" />
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleInsertLocalImage(e.target.files?.[0])}
            />
          </label>

          <div className="my-1 h-px w-8 bg-slate-200 dark:bg-slate-700" />

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Undo (Ctrl+Z)"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo (Ctrl+Y)"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setUndoStack((prev) => [...prev.slice(-30), elements]);
              setPages((prev) =>
                prev.map((pg, idx) => (idx === activePageIndex ? { ...pg, elements: [] } : pg))
              );
              setSelectedId(null);
            }}
            title="Clear Current Page"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        {/* 2D Shapes Popover */}
        {showShapesMenu && (
          <div className="absolute top-3 left-16 z-40 w-64 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl no-print dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">2D Geometric Shapes</span>
              <button type="button" onClick={() => setShowShapesMenu(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'circle', label: 'Circle', icon: Circle },
                  { id: 'square', label: 'Square', icon: Square },
                  { id: 'rect', label: 'Rect', icon: Square },
                  { id: 'triangle', label: 'Triangle', icon: Triangle },
                  { id: 'polygon', label: 'Hexagon', icon: Shapes },
                  { id: 'star', label: 'Star', icon: Star },
                  { id: 'line', label: 'Line', icon: Minus },
                  { id: 'curve', label: 'Curve', icon: Minus },
                  { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
                ] as { id: DrawingTool; label: string; icon: React.FC<{ className?: string }> }[]
              ).map((sh) => {
                const SIcon = sh.icon;
                return (
                  <button
                    key={sh.id}
                    type="button"
                    onClick={() => {
                      setActiveTool(sh.id);
                      setShowShapesMenu(false);
                    }}
                    className={`flex flex-col items-center gap-1 rounded-lg border py-2 text-[11px] font-medium ${
                      activeTool === sh.id
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <SIcon className="h-3.5 w-3.5" />
                    {sh.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Math Instruments, Equation Plotter, 3D Solids & Symbols Drawer */}
        {showMathDrawer && (
          <div className="absolute top-3 left-16 z-40 max-h-[80vh] w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl no-print dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Mathematics & Geometry Lab</span>
              <button type="button" onClick={() => setShowMathDrawer(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Tip: Select the Pointer tool (V) or hold Shift to drag any active instrument directly on the board.
            </p>

            <div className="mt-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { key: 'ruler', label: 'Ruler' },
                    { key: 'protractor', label: 'Protractor' },
                    { key: 'compass', label: 'Compass' },
                    { key: 'setSquare', label: 'Set Square' },
                  ] as const
                ).map((inst) => (
                  <button
                    key={inst.key}
                    type="button"
                    onClick={() =>
                      setGeometryTools((prev) => ({
                        ...prev,
                        [inst.key]: { ...prev[inst.key], active: !prev[inst.key].active },
                      }))
                    }
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                      geometryTools[inst.key].active
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {inst.label}
                  </button>
                ))}
              </div>

              {geometryTools.ruler.active && (
                <div className="rounded-lg bg-slate-50 p-2 text-xs dark:bg-slate-800">
                  <label className="flex justify-between">
                    <span>Ruler Angle</span>
                    <span className="font-mono">{geometryTools.ruler.angle}°</span>
                  </label>
                  <input
                    type="range"
                    min={-90}
                    max={90}
                    value={geometryTools.ruler.angle}
                    onChange={(e) =>
                      setGeometryTools((prev) => ({
                        ...prev,
                        ruler: { ...prev.ruler, angle: Number(e.target.value) },
                      }))
                    }
                    className="mt-1 w-full"
                  />
                </div>
              )}

              {geometryTools.compass.active && (
                <div className="rounded-lg bg-slate-50 p-2 text-xs dark:bg-slate-800">
                  <label className="flex justify-between">
                    <span>Compass Radius</span>
                    <span className="font-mono">
                      {(geometryTools.compass.radius / 32).toFixed(1)} u
                    </span>
                  </label>
                  <input
                    type="range"
                    min={40}
                    max={300}
                    value={geometryTools.compass.radius}
                    onChange={(e) =>
                      setGeometryTools((prev) => ({
                        ...prev,
                        compass: { ...prev.compass, radius: Number(e.target.value) },
                      }))
                    }
                    className="mt-1 w-full"
                  />
                  <button
                    type="button"
                    onClick={handleCompassStamp}
                    className="mt-1.5 w-full rounded-md bg-slate-900 py-1 text-[11px] font-medium text-white dark:bg-blue-600"
                  >
                    Stamp Circle with Compass
                  </button>
                </div>
              )}
            </div>

            {/* Equation Graph Plotter */}
            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Equation Graph Plotter
              </p>
              <div className="mt-2 flex gap-1.5">
                <input
                  type="text"
                  value={graphExpr}
                  onChange={(e) => setGraphExpr(e.target.value)}
                  placeholder="y = sin(x) * 3"
                  className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={handlePlotEquation}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Plot
                </button>
              </div>
              {graphError && <p className="mt-1 text-[11px] text-rose-600">{graphError}</p>}
            </div>

            {/* 3D Solids */}
            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                3D Geometry Solids
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(['cube', 'cylinder', 'cone', 'sphere', 'pyramid'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => handleInsert3D(k)}
                    className="rounded-md border border-slate-200 px-2.5 py-1 text-xs capitalize hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>

            {/* Math Symbols */}
            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Math Symbols Pad
              </p>
              <div className="mt-2 grid grid-cols-6 gap-1">
                {MATH_SYMBOLS.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => handleInsertSymbol(sym)}
                    className="rounded border border-slate-200 py-1 font-mono text-sm hover:bg-blue-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Center High-DPI Interactive Canvas */}
        <div className="relative flex-1 overflow-hidden">
          <SmartCanvas
            ref={canvasRef}
            elements={elements}
            surface={surface}
            customBgColor={customBgColor}
            activeTool={activeTool}
            color={color}
            fillColor={fillColor}
            stickyNoteColor={stickyNoteColor}
            strokeWidth={strokeWidth}
            opacity={opacity}
            smartShapeEnabled={smartShapeEnabled}
            snapToGrid={snapToGrid}
            canDraw={true}
            currentUid="local"
            remoteCursors={new Map()}
            laserTrails={laserTrails}
            geometryTools={geometryTools}
            onGeometryToolsChange={setGeometryTools}
            selectedId={selectedId}
            onSelectElement={setSelectedId}
            onAddElement={handleAddElement}
            onUpdateElement={handleUpdateElement}
            onDeleteElement={handleDeleteElement}
            onLaserPoint={(pt) =>
              setLaserTrails((prev) => [
                ...prev.filter((p) => Date.now() - p.createdAt < 1200),
                {
                  id: `ls_${Date.now()}_${Math.random()}`,
                  authorUid: 'local',
                  color: '#DC2626',
                  x: pt.x,
                  y: pt.y,
                  createdAt: Date.now(),
                },
              ])
            }
          />

          {/* Selected Element Inspector + Measurements + Duplicate */}
          {selectedElement && (
            <div className="absolute top-3 right-3 z-30 w-60 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur no-print dark:border-slate-700 dark:bg-slate-900/95">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">
                  {selectedMeasurements?.shapeName || 'Selected Object'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    title="Duplicate (Ctrl+D)"
                    className="text-slate-600 hover:text-blue-600 dark:text-slate-300"
                  >
                    <CopyPlus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteElement(selectedElement.id)}
                    className="text-[11px] font-medium text-rose-600 hover:underline"
                  >
                    Delete
                  </button>
                </div>
              </div>

              {selectedMeasurements && (
                <div className="mt-2 space-y-1 text-[11px]">
                  {selectedMeasurements.metrics.map((m) => (
                    <div key={m.label} className="flex justify-between">
                      <span className="text-slate-500">{m.label}</span>
                      <span className="font-mono font-medium tabular-nums">{m.value}</span>
                    </div>
                  ))}
                </div>
              )}

              {selectedElement.type === 'circle' && (
                <div className="mt-2.5 border-t border-slate-100 pt-2 text-[11px] dark:border-slate-800">
                  <label className="flex justify-between">
                    <span>Radius</span>
                    <span className="font-mono">{(selectedElement.r / 32).toFixed(1)} u</span>
                  </label>
                  <input
                    type="range"
                    min={24}
                    max={340}
                    value={Math.round(selectedElement.r)}
                    onChange={(e) =>
                      handleUpdateElement({ ...selectedElement, r: Number(e.target.value) })
                    }
                    className="mt-1 w-full"
                  />
                </div>
              )}

              <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] dark:border-slate-800">
                <label className="flex items-center gap-1">
                  Border
                  <input
                    type="color"
                    value={selectedElement.color}
                    onChange={(e) =>
                      handleUpdateElement({ ...selectedElement, color: e.target.value })
                    }
                    className="h-4 w-5"
                  />
                </label>
                <label className="flex items-center gap-1">
                  Fill
                  <input
                    type="color"
                    value={
                      selectedElement.fill && selectedElement.fill !== 'transparent'
                        ? selectedElement.fill
                        : '#dbeafe'
                    }
                    onChange={(e) =>
                      handleUpdateElement({ ...selectedElement, fill: e.target.value })
                    }
                    className="h-4 w-5"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Smart Shape Conversion Toast */}
          {snapToast && (
            <div className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs shadow-lg no-print dark:border-slate-700 dark:bg-slate-900">
              <span>Converted to crisp {snapToast.label}</span>
              <button
                type="button"
                onClick={() => {
                  handleDeleteElement(snapToast.snappedId);
                  handleAddElement(snapToast.original);
                  setSnapToast(null);
                }}
                className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Keep Original
              </button>
              <button type="button" onClick={() => setSnapToast(null)}>
                <X className="h-3.5 w-3.5 text-slate-400" />
              </button>
            </div>
          )}

          {toast && (
            <div className="absolute top-3 left-1/2 z-40 -translate-x-1/2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg no-print">
              {toast}
            </div>
          )}
        </div>

        {/* Right Collapsible AI Math Solver Panel */}
        {aiPanelOpen && (
          <aside className="flex w-80 shrink-0 flex-col border-l border-slate-200 bg-white p-4 sm:w-96 no-print dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400">
                <Calculator className="h-4 w-4" /> AI Mathematics Solver
              </span>
              <button
                type="button"
                onClick={() => setAiPanelOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex-1 overflow-y-auto space-y-3">
              {aiError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {aiError}
                </div>
              )}

              {!analysis && !solving && (
                <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500 dark:border-slate-700">
                  Write or type any equation on the board, then click{' '}
                  <strong className="text-blue-600">SOLVE PROBLEM</strong> above for instant
                  step-by-step solutions you can stamp onto the whiteboard.
                </div>
              )}

              {solving && (
                <p className="py-8 text-center text-xs text-slate-500">
                  Reading board handwriting and computing step-by-step solution...
                </p>
              )}

              {analysis && (
                <>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{analysis.summary}</p>
                  {analysis.equations.map((eq, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950"
                    >
                      <p className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                        {eq.detected}
                      </p>
                      <p className="mt-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        Answer: {eq.answer}
                      </p>
                      <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-slate-600 dark:text-slate-300">
                        {eq.steps.map((s, si) => (
                          <li key={si}>{s}</li>
                        ))}
                      </ol>
                      <button
                        type="button"
                        onClick={() => {
                          handleAddElement({
                            id: `ai_sol_${Date.now()}`,
                            type: 'ai_note',
                            authorUid: 'ai',
                            color: '#1D4ED8',
                            strokeWidth: 2,
                            x: 90,
                            y: 220,
                            width: 560,
                            title: `SOLVED: ${eq.detected} → ${eq.answer}`,
                            lines: eq.steps.slice(0, 7),
                            variant: 'math',
                            createdAt: Date.now(),
                          });
                          showToast('Solution placed onto whiteboard!');
                        }}
                        className="mt-3 w-full rounded-lg bg-slate-900 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
                      >
                        Insert Solution on Board
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setPages(INITIAL_PAGES);
                setActivePageIndex(0);
                setAnalysis(null);
                canvasRef.current?.resetView();
              }}
              className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Sample Board
            </button>
          </aside>
        )}
      </div>

      {showScienceLab && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-950">
            <div className="mb-3 flex justify-end">
              <button
                type="button"
                onClick={() => setShowScienceLab(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <X className="h-4 w-4" /> Close Lab
              </button>
            </div>
            <VirtualScienceLab
              compact
              onInsertSnapshot={(dataUrl) => {
                handleAddElement({
                  id: `lab_img_${Date.now()}`,
                  type: 'image',
                  authorUid: 'local',
                  color: '#0F172A',
                  strokeWidth: 1,
                  createdAt: Date.now(),
                  x: 160,
                  y: 120,
                  width: 620,
                  height: 340,
                  src: dataUrl,
                });
                setShowScienceLab(false);
                showToast('Science Lab snapshot inserted onto whiteboard!');
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
