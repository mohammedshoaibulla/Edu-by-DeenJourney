import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bot,
  Box,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Compass,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  FilePlus2,
  FileText,
  Grid,
  Hand,
  HelpCircle,
  Highlighter,
  Image as ImageIcon,
  Languages,
  Layers,
  Lightbulb,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  Pen,
  Pencil,
  Plus,
  Presentation,
  Printer,
  Redo2,
  RotateCcw,
  Ruler,
  Send,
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
  Upload,
  Video,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { isDarkBoardSurface, SmartCanvas, type SmartCanvasHandle } from '../SmartCanvas';
import { VoiceToBoardButton } from './VoiceToBoardButton';
import { apiFetch, fileToBase64 } from '../../lib/api';
import { getAccessToken, googleSignIn } from '../../lib/firebase';
import { createGoogleMeetSpace } from '../../lib/googleWorkspace';
import { sampleGraphFunction } from '../../utils/mathParser';
import { computeShapeMeasurements } from '../../utils/shapeRecognition';
import {
  createSamplePptDeck,
  loadLocalPptFiles,
  type ParsedPptSlide,
} from '../../utils/pptSlideRenderer';
import type {
  AiAnalysisResult,
  BoardElement,
  BoardPage,
  BoardSurface,
  DrawingTool,
  GeometryToolState,
  LaserTrailPoint,
  Point,
} from '../../types';

interface PptExplainerStudioProps {
  onBack?: () => void;
  userUid?: string;
}

interface PptAiResponse {
  title: string;
  explanation: string;
  keyPoints: string[];
  teachingTips: string[];
  questions: { question: string; answer: string }[];
  language: string;
}

const STROKE_COLORS = [
  '#0F172A',
  '#DC2626',
  '#1D4ED8',
  '#047857',
  '#D97706',
  '#7C3AED',
  '#0891B2',
  '#FFFFFF',
];

const STICKY_COLORS = ['#FEF08A', '#BFDBFE', '#BBF7D0', '#FECDD3', '#E9D5FF'];

const MATH_SYMBOLS = [
  'π', '√', '²', '³', '±', '×', '÷', '≈', '≠', '≤', '≥', '°', '∫', '∑', 'θ', 'Δ', '∞', '→',
];

const LANGUAGES = [
  'English',
  'Hindi',
  'Urdu',
  'Spanish',
  'French',
  'Arabic',
  'Tamil',
  'Bengali',
];

const SURFACES: { id: BoardSurface; label: string; preview: string }[] = [
  { id: 'whiteboard', label: 'Whiteboard', preview: 'bg-white border-slate-300' },
  { id: 'blackboard-green', label: 'Green Chalkboard', preview: 'bg-[#1D3228] border-[#14251d]' },
  { id: 'blackboard-slate', label: 'Slate Blackboard', preview: 'bg-[#1E232A] border-slate-700' },
  { id: 'blueboard', label: 'Blueboard', preview: 'bg-[#163156] border-blue-900' },
  { id: 'graph', label: 'Grid Paper', preview: 'bg-blue-50 border-blue-200' },
  { id: 'coordinate', label: 'Coordinate Plane', preview: 'bg-sky-50 border-sky-200' },
  { id: 'ruled', label: 'Ruled Paper', preview: 'bg-amber-50 border-amber-200' },
  { id: 'dots', label: 'Dotted Paper', preview: 'bg-slate-50 border-slate-300' },
  { id: 'custom', label: 'Custom Color', preview: 'bg-gradient-to-br from-rose-200 to-blue-200 border-slate-300' },
];

export const PptExplainerStudio: React.FC<PptExplainerStudioProps> = ({
  onBack,
  userUid = 'ppt_user',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<SmartCanvasHandle>(null);
  const pptInputRef = useRef<HTMLInputElement>(null);
  const insertImageInputRef = useRef<HTMLInputElement>(null);

  // Loaded PPT deck state
  const [deckTitle, setDeckTitle] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [slidesMeta, setSlidesMeta] = useState<(ParsedPptSlide | null)[]>([]);
  const [pages, setPages] = useState<BoardPage[]>([]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [dragOver, setDragOver] = useState(false);

  // Complete Whiteboard Tools State (every tool from AdvancedWhiteboard!)
  const [surface, setSurface] = useState<BoardSurface>('whiteboard');
  const [customBgColor, setCustomBgColor] = useState('#FFFFFF');
  const [activeTool, setActiveTool] = useState<DrawingTool>('pen');
  const [color, setColor] = useState('#DC2626');
  const [fillColor, setFillColor] = useState('transparent');
  const [stickyNoteColor, setStickyNoteColor] = useState('#FEF08A');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [opacity, setOpacity] = useState(1);
  const [smartShapeEnabled, setSmartShapeEnabled] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [laserTrails, setLaserTrails] = useState<LaserTrailPoint[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Undo/Redo stacks per active slide
  const [undoStack, setUndoStack] = useState<BoardElement[][]>([]);
  const [redoStack, setRedoStack] = useState<BoardElement[][]>([]);

  // Drawers & Popovers
  const [showShapesMenu, setShowShapesMenu] = useState(false);
  const [showMathDrawer, setShowMathDrawer] = useState(false);
  const [showSurfaceMenu, setShowSurfaceMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showAiPanel, setShowAiPanel] = useState(true);
  const [showSlideRail, setShowSlideRail] = useState(true);

  // Geometry Instruments & Graph Plotter
  const [geometryTools, setGeometryTools] = useState<GeometryToolState>({
    ruler: { active: false, x: 420, y: 420, angle: 0 },
    protractor: { active: false, x: 760, y: 520 },
    compass: { active: false, cx: 800, cy: 460, radius: 140 },
    setSquare: { active: false, x: 540, y: 520, angle: 0 },
  });
  const [graphExpr, setGraphExpr] = useState('y = 0.25*x^2 - 2');
  const [graphError, setGraphError] = useState('');

  // Smart Shape Undo Toast
  const [snapToast, setSnapToast] = useState<{
    label: string;
    snappedId: string;
    originalFreehand: BoardElement;
  } | null>(null);

  // AI PPT Explainer + AI Math Solver State
  const [language, setLanguage] = useState('English');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiResult, setAiResult] = useState<PptAiResponse | null>(null);
  const [customQuestion, setCustomQuestion] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);

  // AI Math Solver on Slide
  const [solvingMath, setSolvingMath] = useState(false);
  const [mathSolution, setMathSolution] = useState<AiAnalysisResult | null>(null);

  // Quick Google Meet launcher
  const [meetUrl, setMeetUrl] = useState('');
  const [creatingMeet, setCreatingMeet] = useState(false);
  const [meetCopied, setMeetCopied] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  const activePage = pages[activePageIndex] || null;
  const activeElements = activePage?.elements || [];
  const activeSlideMeta = slidesMeta[activePageIndex] || null;
  const hasDeckLoaded = pages.length > 0;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? '' : prev)), 3200);
  }, []);

  // Auto-fade laser trails smoothly
  useEffect(() => {
    if (laserTrails.length === 0) return;
    const t = setInterval(() => {
      const now = Date.now();
      setLaserTrails((prev) => prev.filter((p) => now - p.createdAt < 1400));
    }, 90);
    return () => clearInterval(t);
  }, [laserTrails.length]);

  // Stop speech synthesis on unmount or slide change
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Keyboard navigation for slides & undo/redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!hasDeckLoaded) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        goToSlide(activePageIndex + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goToSlide(activePageIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Track fullscreen state
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const closeAllMenus = () => {
    setShowShapesMenu(false);
    setShowMathDrawer(false);
    setShowSurfaceMenu(false);
    setShowExportMenu(false);
  };

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const goToSlide = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= pages.length) return;
    stopSpeaking();
    setActivePageIndex(nextIdx);
    setUndoStack([]);
    setRedoStack([]);
    setSelectedId(null);
    setSnapToast(null);
  };

  // =========================================================================
  // LOCAL STORAGE PPT UPLOAD & SAMPLE LOADER
  // =========================================================================
  const handleFilesSelected = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setUploading(true);
    setUploadError('');
    stopSpeaking();
    try {
      const deck = await loadLocalPptFiles(files, userUid);
      setDeckTitle(deck.title);
      setFileName(deck.fileName);
      setSlidesMeta(deck.slides);
      setPages(deck.pages);
      setActivePageIndex(0);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedId(null);
      setAiResult(null);
      setMathSolution(null);
      setSurface('whiteboard');
      showToast(`Loaded "${deck.title}" (${deck.pages.length} slides)`);
    } catch (err: any) {
      setUploadError(err?.message || 'Could not load this presentation file.');
    } finally {
      setUploading(false);
      if (pptInputRef.current) pptInputRef.current.value = '';
    }
  };

  const handleLoadSampleDeck = async () => {
    setUploading(true);
    setUploadError('');
    stopSpeaking();
    try {
      const deck = await createSamplePptDeck(userUid);
      setDeckTitle(deck.title);
      setFileName(deck.fileName);
      setSlidesMeta(deck.slides);
      setPages(deck.pages);
      setActivePageIndex(0);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedId(null);
      setAiResult(null);
      setMathSolution(null);
      setSurface('whiteboard');
      showToast('Loaded sample presentation deck!');
    } catch (err: any) {
      setUploadError(err?.message || 'Could not load sample deck.');
    } finally {
      setUploading(false);
    }
  };

  // =========================================================================
  // CANVAS ELEMENT MUTATIONS (Preserving PPT Slide Background!)
  // =========================================================================
  const updateActivePageElements = useCallback(
    (updater: (els: BoardElement[]) => BoardElement[], pushUndo = true) => {
      setPages((prev) => {
        const cur = prev[activePageIndex];
        if (!cur) return prev;
        if (pushUndo) {
          setUndoStack((u) => [...u.slice(-30), cur.elements]);
          setRedoStack([]);
        }
        const nextEls = updater(cur.elements);
        return prev.map((p, idx) => (idx === activePageIndex ? { ...p, elements: nextEls } : p));
      });
    },
    [activePageIndex]
  );

  const handleAddElement = useCallback(
    (el: BoardElement, snapInfo?: { label: string; originalFreehand: BoardElement }) => {
      updateActivePageElements((els) => [...els, el]);
      if (snapInfo) {
        setSnapToast({
          label: snapInfo.label,
          snappedId: el.id,
          originalFreehand: snapInfo.originalFreehand,
        });
        setTimeout(() => {
          setSnapToast((cur) => (cur?.snappedId === el.id ? null : cur));
        }, 5500);
      }
    },
    [updateActivePageElements]
  );

  const handleUndoSnap = () => {
    if (!snapToast) return;
    const { snappedId, originalFreehand } = snapToast;
    updateActivePageElements((els) =>
      els.map((e) => (e.id === snappedId ? originalFreehand : e))
    );
    setSnapToast(null);
  };

  const handleUpdateElement = useCallback(
    (el: BoardElement) => {
      // Lock the PPT slide background image in place so teachers never accidentally shift it
      if (el.id.startsWith('ppt_bg_')) return;
      updateActivePageElements((els) => els.map((e) => (e.id === el.id ? el : e)), false);
    },
    [updateActivePageElements]
  );

  const handleDeleteElement = useCallback(
    (elementId: string) => {
      // Eraser / Smart Eraser only erases annotations, never the PPT slide background
      if (elementId.startsWith('ppt_bg_')) return;
      updateActivePageElements((els) => els.filter((e) => e.id !== elementId));
      if (selectedId === elementId) setSelectedId(null);
    },
    [updateActivePageElements, selectedId]
  );

  const handleUndo = () => {
    if (undoStack.length === 0 || !activePage) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r.slice(-30), activePage.elements]);
    setPages((prev) =>
      prev.map((p, idx) => (idx === activePageIndex ? { ...p, elements: previous } : p))
    );
  };

  const handleRedo = () => {
    if (redoStack.length === 0 || !activePage) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u.slice(-30), activePage.elements]);
    setPages((prev) =>
      prev.map((p, idx) => (idx === activePageIndex ? { ...p, elements: next } : p))
    );
  };

  const handleClearAnnotations = () => {
    updateActivePageElements((els) => els.filter((e) => e.id.startsWith('ppt_bg_')));
    setSelectedId(null);
    showToast('Cleared annotations (slide preserved).');
  };

  const handleAddBlankBoardAfter = () => {
    const newPage: BoardPage = {
      id: `blank-board-${Date.now()}`,
      title: `Scratchpad ${pages.length + 1}`,
      elements: [],
    };
    const insertAt = activePageIndex + 1;
    setPages((prev) => [...prev.slice(0, insertAt), newPage, ...prev.slice(insertAt)]);
    setSlidesMeta((prev) => [...prev.slice(0, insertAt), null, ...prev.slice(insertAt)]);
    setActivePageIndex(insertAt);
    setUndoStack([]);
    setRedoStack([]);
    showToast('Inserted blank whiteboard page after current slide.');
  };

  const handleLaserPoint = useCallback(
    (pt: Point) => {
      setLaserTrails((prev) => [
        ...prev.slice(-32),
        {
          id: `laser_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          authorUid: userUid,
          color: '#EF4444',
          x: pt.x,
          y: pt.y,
          createdAt: Date.now(),
        },
      ]);
    },
    [userUid]
  );

  // =========================================================================
  // MATH, GEOMETRY, 3D SHAPES, SYMBOLS & IMAGE INSERT TOOLS
  // =========================================================================
  const handleInsertBoardImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToBase64(file);
      handleAddElement({
        id: `img_${Date.now()}`,
        type: 'image',
        authorUid: userUid,
        color,
        strokeWidth: 2,
        createdAt: Date.now(),
        x: 920,
        y: 160,
        width: 480,
        height: 340,
        src: dataUrl,
      });
      setActiveTool('select');
      showToast('Inserted image onto slide — drag to reposition.');
    } catch {
      showToast('Could not read image file.');
    } finally {
      if (insertImageInputRef.current) insertImageInputRef.current.value = '';
    }
  };

  const handlePlotGraph = (e: React.FormEvent) => {
    e.preventDefault();
    setGraphError('');
    try {
      const samples = sampleGraphFunction(graphExpr, -10, 10, 180);
      const validCount = samples.filter((s) => Number.isFinite(s.y)).length;
      if (validCount < 4) {
        setGraphError('Could not evaluate expression. Try e.g. y = x^2 - 3 or sin(x).');
        return;
      }
      handleAddElement({
        id: `graph_${Date.now()}`,
        type: 'graph_plot',
        authorUid: userUid,
        color: '#2563EB',
        strokeWidth: 3,
        createdAt: Date.now(),
        x: 840,
        y: 180,
        width: 580,
        height: 400,
        expression: graphExpr.trim(),
        xMin: -10,
        xMax: 10,
        yMin: -10,
        yMax: 10,
        samples,
      });
      setShowMathDrawer(false);
      setActiveTool('select');
    } catch (err: any) {
      setGraphError(err?.message || 'Invalid mathematical expression.');
    }
  };

  const handleAdd3DShape = (kind: 'cube' | 'cylinder' | 'cone' | 'sphere' | 'pyramid') => {
    handleAddElement({
      id: `3d_${Date.now()}`,
      type: 'shape_3d',
      authorUid: userUid,
      color: color === '#FFFFFF' && !isDarkBoardSurface(surface, customBgColor) ? '#1D4ED8' : color,
      strokeWidth: 3,
      createdAt: Date.now(),
      shapeKind: kind,
      x: 1050,
      y: 340,
      size: 160,
    });
    setShowMathDrawer(false);
    setActiveTool('select');
  };

  const handleInsertMathSymbol = (sym: string) => {
    handleAddElement({
      id: `sym_${Date.now()}`,
      type: 'text',
      authorUid: userUid,
      color: color === '#FFFFFF' && !isDarkBoardSurface(surface, customBgColor) ? '#0F172A' : color,
      strokeWidth: 2,
      createdAt: Date.now(),
      x: 780 + Math.round(Math.random() * 80),
      y: 360 + Math.round(Math.random() * 60),
      text: sym,
      fontSize: 44,
    });
    setActiveTool('select');
  };

  const handleSurfaceChange = (nextSurface: BoardSurface) => {
    setSurface(nextSurface);
    const nextDark = isDarkBoardSurface(nextSurface, customBgColor);
    if (nextDark && color === '#0F172A') setColor('#FFFFFF');
    if (!nextDark && color === '#FFFFFF') setColor('#0F172A');
    setShowSurfaceMenu(false);
  };

  // =========================================================================
  // AI PPT EXPLAINER & AI MATH SOLVER (Multimodal Gemini)
  // =========================================================================
  const buildDeckOutline = () =>
    slidesMeta
      .filter((s): s is ParsedPptSlide => Boolean(s))
      .map((s) => `Slide ${s.slideNumber}: ${s.title}${s.bullets.length ? ' — ' + s.bullets.slice(0, 3).join('; ') : ''}`)
      .join('\n');

  const handleExplainSlide = async (
    action:
      | 'explain_slide'
      | 'speaker_script'
      | 'simple_language'
      | 'examples'
      | 'slide_quiz'
      | 'deck_summary'
      | 'flashcards'
      | 'solve_exercises'
      | 'custom_qa',
    questionText?: string
  ) => {
    if (!activePage) return;
    setAiLoading(true);
    setAiError('');
    setShowAiPanel(true);
    stopSpeaking();

    try {
      const snapshotPng = canvasRef.current?.exportPngDataUrl() || '';
      const typedAnnotations = activeElements
        .filter((e) => e.type === 'text' || e.type === 'sticky')
        .map((e: any) => e.text)
        .filter(Boolean)
        .join('\n');

      const combinedText = [
        activeSlideMeta?.rawText || activePage.title,
        typedAnnotations ? `Teacher Annotations:\n${typedAnnotations}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const res = await apiFetch<PptAiResponse>('/api/ppt/explain', {
        method: 'POST',
        body: JSON.stringify({
          action,
          slideNumber: activePageIndex + 1,
          totalSlides: pages.length,
          slideTitle: activeSlideMeta?.title || activePage.title,
          slideText: combinedText,
          speakerNotes: activeSlideMeta?.speakerNotes || '',
          allSlidesOutline: buildDeckOutline(),
          language,
          customQuestion: questionText || customQuestion,
          imageBase64: snapshotPng,
        }),
      });
      setAiResult(res);
      if (action === 'custom_qa') setCustomQuestion('');
    } catch (err: any) {
      setAiError(err?.message || 'Could not generate AI explanation for this slide.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSolveMathOnSlide = async () => {
    if (!canvasRef.current) return;
    setSolvingMath(true);
    setAiError('');
    setShowAiPanel(true);
    try {
      const imageBase64 = canvasRef.current.exportPngDataUrl();
      const typedTexts = activeElements
        .filter((e) => e.type === 'text' || e.type === 'sticky')
        .map((e: any) => e.text)
        .filter(Boolean);
      if (activeSlideMeta?.rawText) typedTexts.unshift(activeSlideMeta.rawText);

      const solveEndpoint = userUid ? '/api/ai/solve-math' : '/api/ai/demo-solve';
      const res = await apiFetch<{ analysis: AiAnalysisResult }>(solveEndpoint, {
        method: 'POST',
        body: JSON.stringify({
          imageBase64,
          typedTexts,
          subject: 'Mathematics & Science',
        }),
      });
      setMathSolution(res.analysis);
    } catch (err: any) {
      setAiError(err?.message || 'Could not solve math problem on slide.');
    } finally {
      setSolvingMath(false);
    }
  };

  const handleInsertAiNoteToSlide = () => {
    if (!aiResult) return;
    const lines: string[] = [];
    if (aiResult.explanation) {
      lines.push(aiResult.explanation.slice(0, 260) + (aiResult.explanation.length > 260 ? '...' : ''));
    }
    aiResult.keyPoints.slice(0, 4).forEach((kp) => lines.push(`• ${kp}`));
    handleAddElement({
      id: `ai_note_${Date.now()}`,
      type: 'ai_note',
      authorUid: userUid,
      color: '#1D4ED8',
      strokeWidth: 2,
      createdAt: Date.now(),
      x: 960,
      y: 120,
      width: 560,
      title: `AI Note: ${aiResult.title.slice(0, 44)}`,
      lines,
      variant: 'assistant',
    });
    setActiveTool('select');
    showToast('Pinned AI explanation card onto slide!');
  };

  const handleInsertMathToSlide = () => {
    if (!mathSolution) return;
    const eq = mathSolution.equations?.[0];
    const lines = [
      eq?.detected ? `Problem: ${eq.detected}` : mathSolution.summary,
      ...(eq?.steps || []).slice(0, 5),
      eq?.answer ? `Answer: ${eq.answer}` : '',
    ].filter(Boolean);
    handleAddElement({
      id: `ai_math_${Date.now()}`,
      type: 'ai_note',
      authorUid: userUid,
      color: '#047857',
      strokeWidth: 2,
      createdAt: Date.now(),
      x: 920,
      y: 140,
      width: 580,
      title: 'AI Step-by-Step Solution',
      lines,
      variant: 'math',
    });
    setActiveTool('select');
    showToast('Pinned step-by-step math solution onto slide!');
  };

  const handleToggleVoiceReadAloud = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      showToast('Voice narration is not supported in this browser.');
      return;
    }
    if (isSpeaking) {
      stopSpeaking();
      return;
    }
    const textToSpeak = aiResult
      ? `${aiResult.title}. ${aiResult.explanation}. ${aiResult.keyPoints.join('. ')}`
      : activeSlideMeta
        ? `${activeSlideMeta.title}. ${activeSlideMeta.bullets.join('. ')}`
        : '';
    if (!textToSpeak.trim()) {
      showToast('Generate an explanation or open a slide with text first.');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.rate = 1.0;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  // =========================================================================
  // EXPORT & GOOGLE MEET
  // =========================================================================
  const handleExportImage = (format: 'png' | 'jpg') => {
    if (!canvasRef.current) return;
    const url =
      format === 'png'
        ? canvasRef.current.exportPngDataUrl()
        : canvasRef.current.exportJpgDataUrl();
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(deckTitle || 'ppt-slide').replace(/[^a-z0-9_-]/gi, '_')}_slide_${activePageIndex + 1}.${format}`;
    a.click();
    setShowExportMenu(false);
  };

  const handlePrintPdf = () => {
    setShowExportMenu(false);
    window.print();
  };

  const handleToggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleCreateMeet = async () => {
    setCreatingMeet(true);
    try {
      let token = getAccessToken();
      if (!token) {
        const res = await googleSignIn();
        token = res.accessToken;
      }
      const space = await createGoogleMeetSpace(token);
      setMeetUrl(space.meetingUri);
      showToast('Live Google Meet created!');
    } catch (err: any) {
      showToast(err?.message || 'Could not create Google Meet link.');
    } finally {
      setCreatingMeet(false);
    }
  };

  const selectedElement = useMemo(
    () => activeElements.find((e) => e.id === selectedId && !e.id.startsWith('ppt_bg_')) || null,
    [activeElements, selectedId]
  );
  const selectedMeasurements = useMemo(
    () => (selectedElement ? computeShapeMeasurements(selectedElement) : null),
    [selectedElement]
  );

  // =========================================================================
  // UPLOAD LANDING STATE (When no PPT loaded yet)
  // =========================================================================
  if (!hasDeckLoaded) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <input
          ref={pptInputRef}
          type="file"
          multiple
          accept=".pdf,.pptx,.ppt,.png,.jpg,.jpeg,.webp,.txt,.md"
          onChange={(e) => handleFilesSelected(e.target.files)}
          className="hidden"
        />

        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
              <Presentation className="h-4 w-4" />
              Explain PPT &amp; PDF Studio
            </div>
            <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              Upload &amp; Explain Any PPT or PDF Textbook Live
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Upload PowerPoint slides or PDF textbook chapters from local storage and teach page-by-page with AI explanations, chapter flashcards, exercise solver, and every whiteboard &amp; geometry tool.
            </p>
          </div>
          {onBack && (
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          )}
        </div>

        {/* Upload Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFilesSelected(e.dataTransfer.files);
          }}
          className={`rounded-2xl border-2 border-dashed p-8 text-center transition sm:p-12 ${
            dragOver
              ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
              : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'
          }`}
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
            {uploading ? (
              <Loader2 className="h-7 w-7 animate-spin" />
            ) : (
              <Upload className="h-7 w-7" />
            )}
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-slate-900 dark:text-white">
            {uploading ? 'Rendering slides & pages from your file...' : 'Upload PPT or PDF from Local Storage'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-slate-600 dark:text-slate-400">
            Drag &amp; drop a <strong className="text-slate-800 dark:text-slate-200">.pdf</strong> textbook chapter, <strong className="text-slate-800 dark:text-slate-200">.pptx / .ppt</strong> presentation, multiple images (<strong className="text-slate-800 dark:text-slate-200">.png / .jpg / .webp</strong>), or a <strong className="text-slate-800 dark:text-slate-200">.txt / .md</strong> outline.
          </p>

          {uploadError && (
            <div className="mx-auto mt-4 max-w-lg rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
              {uploadError}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => pptInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              Choose PPT / PDF from Device
            </button>
            <button
              onClick={handleLoadSampleDeck}
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Try Sample Math PPT
            </button>
          </div>
        </div>

        {/* Feature Capabilities Summary */}
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <Pen className="h-4 w-4" />
            </div>
            <h3 className="mt-3 font-semibold text-slate-900 dark:text-white">Every Whiteboard Tool</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Pen, Pencil, Marker, Chalk, Highlighter, Laser Pointer, Smart Shapes, Sticky Notes, Text, Eraser, Undo/Redo &amp; 9 Board Surfaces right on top of every slide.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <Compass className="h-4 w-4" />
            </div>
            <h3 className="mt-3 font-semibold text-slate-900 dark:text-white">Full Math &amp; Geometry Kit</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Draggable Ruler, Protractor, Compass, Set Square, Equation Graph Plotter, 3D Solids, Math Symbols &amp; AI Math Solver right over your slides.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <h3 className="mt-3 font-semibold text-slate-900 dark:text-white">AI Slide Explainer &amp; Voice</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Explain any slide in 8 languages, generate teacher scripts, real-world examples, instant quizzes, read aloud, and pin AI cards directly onto the slide.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // FULL EXPLAIN PPT STUDIO (With ALL Whiteboard & AI Tools)
  // =========================================================================
  return (
    <div
      ref={containerRef}
      className="flex h-[calc(100vh-4rem)] min-h-[640px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-100 text-slate-900 shadow-sm dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
    >
      {/* Hidden File Inputs */}
      <input
        ref={pptInputRef}
        type="file"
        multiple
        accept=".pdf,.pptx,.ppt,.png,.jpg,.jpeg,.webp,.txt,.md"
        onChange={(e) => handleFilesSelected(e.target.files)}
        className="hidden"
      />
      <input
        ref={insertImageInputRef}
        type="file"
        accept="image/*"
        onChange={handleInsertBoardImage}
        className="hidden"
      />

      {/* TOP STUDIO HEADER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 items-center gap-2">
          {onBack && (
            <button
              onClick={onBack}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              title="Back"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Presentation className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
              {deckTitle}
            </p>
            <p className="truncate text-[11px] text-slate-500">
              Slide {activePageIndex + 1} / {pages.length} · {fileName}
            </p>
          </div>
        </div>

        {/* Center Slide Navigation Controls */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => goToSlide(activePageIndex - 1)}
            disabled={activePageIndex === 0}
            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Previous Slide (Left Arrow)"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[76px] text-center font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">
            {activePageIndex + 1} / {pages.length}
          </span>
          <button
            onClick={() => goToSlide(activePageIndex + 1)}
            disabled={activePageIndex >= pages.length - 1}
            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Next Slide (Right Arrow)"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            onClick={handleAddBlankBoardAfter}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Insert a blank whiteboard page after this slide"
          >
            <FilePlus2 className="h-3.5 w-3.5 text-blue-600" />
            <span className="hidden sm:inline">Blank Page</span>
          </button>
        </div>

        {/* Right Actions: Upload New PPT, Solve Math, Explain Slide, Meet, Export, Fullscreen */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => pptInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Upload another PPT or PDF from device"
          >
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            <span className="hidden md:inline">Upload PPT/PDF</span>
          </button>

          <VoiceToBoardButton
            authorUid={userUid}
            subject={deckTitle}
            onInsertElement={(el) => {
              handleAddElement(el);
              showToast('Voice notes added to slide!');
            }}
            compact
          />

          <button
            onClick={handleSolveMathOnSlide}
            disabled={solvingMath}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            title="Recognize & Solve Math on this Slide"
          >
            {solvingMath ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Calculator className="h-3.5 w-3.5" />}
            <span className="hidden lg:inline">SOLVE PROBLEM</span>
          </button>

          <button
            onClick={() => handleExplainSlide('explain_slide')}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Explain Slide
          </button>

          {/* Google Meet Quick Button */}
          {meetUrl ? (
            <div className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/50 dark:text-emerald-300">
              <a
                href={meetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:underline"
              >
                <Video className="h-3.5 w-3.5" />
                Meet
                <ExternalLink className="h-3 w-3" />
              </a>
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(meetUrl).catch(() => {});
                  setMeetCopied(true);
                  setTimeout(() => setMeetCopied(false), 1800);
                }}
                className="ml-1 rounded p-0.5 hover:bg-emerald-200/60"
                title="Copy Google Meet link"
              >
                {meetCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              </button>
            </div>
          ) : (
            <button
              onClick={handleCreateMeet}
              disabled={creatingMeet}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
              title="Start a live Google Meet for this PPT session"
            >
              {creatingMeet ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Video className="h-3.5 w-3.5" />}
              <span className="hidden xl:inline">Meet</span>
            </button>
          )}

          {/* Export Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                const next = !showExportMenu;
                closeAllMenus();
                setShowExportMenu(next);
              }}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              title="Export Annotated Slide"
            >
              <Download className="h-4 w-4" />
            </button>
            {showExportMenu && (
              <div className="absolute right-0 top-10 z-40 w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                <button
                  onClick={() => handleExportImage('png')}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5 text-blue-600" />
                  Save Slide as PNG
                </button>
                <button
                  onClick={() => handleExportImage('jpg')}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-600" />
                  Save Slide as JPG
                </button>
                <button
                  onClick={handlePrintPdf}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Printer className="h-3.5 w-3.5 text-slate-600" />
                  Print / Save PDF
                </button>
              </div>
            )}
          </div>

          <button
            onClick={() => setShowAiPanel((s) => !s)}
            className={`rounded-lg border px-2 py-1.5 text-xs font-semibold ${
              showAiPanel
                ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
            title="Toggle AI Explainer Panel"
          >
            <Bot className="h-4 w-4" />
          </button>

          <button
            onClick={handleToggleFullscreen}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* COMPLETE WHITEBOARD TOOLBAR (EVERY TOOL INCLUDED!) */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900/80">
        {/* Slide Rail Toggle */}
        <button
          onClick={() => setShowSlideRail((s) => !s)}
          className={`rounded-lg px-2 py-1.5 text-xs font-medium ${
            showSlideRail
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
              : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
          }`}
          title="Toggle Slide List"
        >
          Slides
        </button>

        <div className="mx-0.5 h-5 w-px bg-slate-300 dark:bg-slate-700" />

        {/* Navigation & Selection Tools */}
        {(
          [
            { id: 'select', icon: MousePointer2, label: 'Select & Move' },
            { id: 'lasso', icon: SquareDot, label: 'Lasso Select' },
            { id: 'pan', icon: Hand, label: 'Pan Board' },
          ] as { id: DrawingTool; icon: any; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => {
              closeAllMenus();
              setActiveTool(t.id);
            }}
            title={t.label}
            className={`rounded-lg p-1.5 transition ${
              activeTool === t.id
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <t.icon className="h-4 w-4" />
          </button>
        ))}

        <div className="mx-0.5 h-5 w-px bg-slate-300 dark:bg-slate-700" />

        {/* Writing, Highlighting, Laser & Erasing Tools */}
        {(
          [
            { id: 'pen', icon: Pen, label: 'Smooth Pen' },
            { id: 'pencil', icon: Pencil, label: 'Pencil' },
            { id: 'marker', icon: Wand2, label: 'Chisel Marker' },
            { id: 'chalk', icon: Sparkles, label: 'Chalk' },
            { id: 'highlighter', icon: Highlighter, label: 'Highlighter' },
            { id: 'laser', icon: Circle, label: 'Laser Pointer' },
            { id: 'eraser', icon: Eraser, label: 'Eraser (Annotations Only)' },
            { id: 'smart-eraser', icon: Trash2, label: 'Smart Stroke Eraser' },
          ] as { id: DrawingTool; icon: any; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => {
              closeAllMenus();
              setActiveTool(t.id);
              if (t.id === 'highlighter') {
                setStrokeWidth((w) => Math.max(w, 16));
                setOpacity(0.45);
              } else if (t.id === 'pen' || t.id === 'pencil') {
                setOpacity(1);
                if (strokeWidth > 12) setStrokeWidth(4);
              }
            }}
            title={t.label}
            className={`rounded-lg p-1.5 transition ${
              activeTool === t.id
                ? t.id === 'laser'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <t.icon className={`h-4 w-4 ${t.id === 'laser' && activeTool !== 'laser' ? 'text-rose-500' : ''}`} />
          </button>
        ))}

        <div className="mx-0.5 h-5 w-px bg-slate-300 dark:bg-slate-700" />

        {/* Text, Sticky Notes & Insert Image */}
        <button
          onClick={() => {
            closeAllMenus();
            setActiveTool('text');
          }}
          title="Add Text Box"
          className={`rounded-lg p-1.5 transition ${
            activeTool === 'text'
              ? 'bg-blue-600 text-white'
              : 'text-slate-700 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <TypeIcon className="h-4 w-4" />
        </button>

        <button
          onClick={() => {
            closeAllMenus();
            setActiveTool('sticky');
          }}
          title="Add Sticky Note"
          className={`rounded-lg p-1.5 transition ${
            activeTool === 'sticky'
              ? 'bg-amber-500 text-white'
              : 'text-slate-700 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <StickyNote className="h-4 w-4" />
        </button>

        <button
          onClick={() => insertImageInputRef.current?.click()}
          title="Insert Image onto Slide"
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <ImageIcon className="h-4 w-4" />
        </button>

        {/* Shapes & Smart Shape Recognition Popover */}
        <div className="relative">
          <button
            onClick={() => {
              const next = !showShapesMenu;
              closeAllMenus();
              setShowShapesMenu(next);
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold ${
              showShapesMenu ||
              ['circle', 'square', 'rect', 'triangle', 'polygon', 'star', 'line', 'curve', 'arrow'].includes(activeTool)
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
            title="Shapes & Smart Auto-Shape"
          >
            <Shapes className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Shapes</span>
          </button>

          {showShapesMenu && (
            <div className="absolute left-0 top-10 z-40 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  2D Shapes
                </span>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={smartShapeEnabled}
                    onChange={(e) => setSmartShapeEnabled(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Auto-Snap
                </label>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'circle', label: 'Circle', icon: Circle },
                    { id: 'square', label: 'Square', icon: Square },
                    { id: 'rect', label: 'Rect', icon: Square },
                    { id: 'triangle', label: 'Triangle', icon: Triangle },
                    { id: 'polygon', label: 'Polygon', icon: Shapes },
                    { id: 'star', label: 'Star', icon: Star },
                    { id: 'line', label: 'Line', icon: Minus },
                    { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
                    { id: 'curve', label: 'Curve', icon: Wand2 },
                  ] as { id: DrawingTool; label: string; icon: any }[]
                ).map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setActiveTool(s.id);
                      setShowShapesMenu(false);
                    }}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium ${
                      activeTool === s.id
                        ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                    }`}
                  >
                    <s.icon className="h-3.5 w-3.5" />
                    {s.label}
                  </button>
                ))}
              </div>
              <div className="mt-3 border-t border-slate-200 pt-2.5 dark:border-slate-800">
                <span className="text-[11px] font-semibold text-slate-500">Shape Fill Color</span>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <button
                    onClick={() => setFillColor('transparent')}
                    className={`rounded border px-2 py-0.5 text-[11px] ${
                      fillColor === 'transparent'
                        ? 'border-blue-600 bg-blue-50 font-semibold text-blue-700'
                        : 'border-slate-300 text-slate-600'
                    }`}
                  >
                    None
                  </button>
                  {['rgba(37,99,235,0.18)', 'rgba(16,185,129,0.18)', 'rgba(245,158,11,0.22)', 'rgba(239,68,68,0.18)'].map(
                    (fc) => (
                      <button
                        key={fc}
                        onClick={() => setFillColor(fc)}
                        style={{ backgroundColor: fc }}
                        className={`h-5 w-5 rounded border ${
                          fillColor === fc ? 'ring-2 ring-blue-600' : 'border-slate-300'
                        }`}
                      />
                    )
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Full Math & Geometry Kit Drawer */}
        <div className="relative">
          <button
            onClick={() => {
              const next = !showMathDrawer;
              closeAllMenus();
              setShowMathDrawer(next);
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold ${
              showMathDrawer ||
              geometryTools.ruler.active ||
              geometryTools.protractor.active ||
              geometryTools.compass.active ||
              geometryTools.setSquare.active
                ? 'bg-indigo-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
            title="Ruler, Protractor, Compass, Set Square, Graphs, 3D Shapes & Math Symbols"
          >
            <Ruler className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Math &amp; Geometry</span>
          </button>

          {showMathDrawer && (
            <div className="absolute left-0 top-10 z-40 w-80 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Geometry Instruments
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {(
                  [
                    { key: 'ruler', label: 'Ruler' },
                    { key: 'protractor', label: 'Protractor' },
                    { key: 'compass', label: 'Compass' },
                    { key: 'setSquare', label: 'Set Square' },
                  ] as const
                ).map((g) => {
                  const active = geometryTools[g.key].active;
                  return (
                    <button
                      key={g.key}
                      onClick={() =>
                        setGeometryTools((prev) => ({
                          ...prev,
                          [g.key]: { ...prev[g.key], active: !prev[g.key].active },
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {g.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Equation Graph Plotter
                </p>
                <form onSubmit={handlePlotGraph} className="mt-1.5 flex gap-1.5">
                  <input
                    value={graphExpr}
                    onChange={(e) => setGraphExpr(e.target.value)}
                    placeholder="e.g. y = sin(x) or x^2 - 4"
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Plot
                  </button>
                </form>
                {graphError && <p className="mt-1 text-[11px] text-rose-600">{graphError}</p>}
              </div>

              <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  3D Geometric Solids
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(['cube', 'cylinder', 'cone', 'sphere', 'pyramid'] as const).map((k) => (
                    <button
                      key={k}
                      onClick={() => handleAdd3DShape(k)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium capitalize hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Box className="h-3 w-3 text-indigo-500" />
                      {k}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Quick Math Symbols
                </p>
                <div className="mt-1.5 grid grid-cols-6 gap-1">
                  {MATH_SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      onClick={() => handleInsertMathSymbol(sym)}
                      className="rounded border border-slate-200 py-1 font-mono text-sm font-semibold hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Board Surface Selector (for Blank Scratchpad Pages or Custom Backdrop) */}
        <div className="relative">
          <button
            onClick={() => {
              const next = !showSurfaceMenu;
              closeAllMenus();
              setShowSurfaceMenu(next);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Board Surfaces (Whiteboard, Chalkboard, Grid, Coordinate Plane)"
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Board</span>
          </button>
          {showSurfaceMenu && (
            <div className="absolute left-0 top-10 z-40 w-56 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Board Surface
              </p>
              <div className="space-y-1">
                {SURFACES.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => handleSurfaceChange(s.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium ${
                      surface === s.id
                        ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className={`h-3.5 w-3.5 rounded border ${s.preview}`} />
                    {s.label}
                  </button>
                ))}
              </div>
              {surface === 'custom' && (
                <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 dark:border-slate-800">
                  <span className="text-xs text-slate-600 dark:text-slate-300">Custom Color</span>
                  <input
                    type="color"
                    value={customBgColor}
                    onChange={(e) => setCustomBgColor(e.target.value)}
                    className="h-6 w-10 cursor-pointer rounded border border-slate-300"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mx-0.5 h-5 w-px bg-slate-300 dark:bg-slate-700" />

        {/* Color Swatches + Custom Color Picker */}
        <div className="flex items-center gap-1">
          {STROKE_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              style={{ backgroundColor: c }}
              title={`Color ${c}`}
              className={`h-5 w-5 rounded-full border transition ${
                color === c ? 'scale-110 ring-2 ring-blue-600 ring-offset-1' : 'border-slate-300'
              }`}
            />
          ))}
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            title="Custom Ink Color"
            className="h-5 w-5 cursor-pointer rounded border border-slate-300 bg-transparent"
          />
        </div>

        {/* Sticky Note Color Picker (when sticky active) */}
        {activeTool === 'sticky' && (
          <div className="flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5">
            <span className="text-[10px] font-semibold text-amber-800">Note:</span>
            {STICKY_COLORS.map((sc) => (
              <button
                key={sc}
                onClick={() => setStickyNoteColor(sc)}
                style={{ backgroundColor: sc }}
                className={`h-4 w-4 rounded border ${
                  stickyNoteColor === sc ? 'ring-2 ring-amber-600' : 'border-slate-300'
                }`}
              />
            ))}
          </div>
        )}

        {/* Stroke Width & Opacity */}
        <div className="flex items-center gap-1.5 pl-1">
          <span className="text-[11px] font-medium text-slate-500">Size</span>
          <input
            type="range"
            min={1}
            max={28}
            value={strokeWidth}
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
            className="w-16 accent-blue-600"
          />
          <span className="w-5 text-center font-mono text-[11px] text-slate-600 dark:text-slate-300">
            {strokeWidth}
          </span>
        </div>

        <button
          onClick={() => setSnapToGrid((v) => !v)}
          title="Snap to Grid"
          className={`rounded-lg p-1.5 ${
            snapToGrid
              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
              : 'text-slate-600 hover:bg-slate-200/80 dark:text-slate-400 dark:hover:bg-slate-800'
          }`}
        >
          <Grid className="h-4 w-4" />
        </button>

        <div className="mx-0.5 h-5 w-px bg-slate-300 dark:bg-slate-700" />

        {/* Undo / Redo / Clear Ink */}
        <button
          onClick={handleUndo}
          disabled={undoStack.length === 0}
          title="Undo (Ctrl+Z)"
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200/80 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          onClick={handleRedo}
          disabled={redoStack.length === 0}
          title="Redo (Ctrl+Shift+Z)"
          className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200/80 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Redo2 className="h-4 w-4" />
        </button>
        <button
          onClick={handleClearAnnotations}
          title="Clear Ink & Annotations (Keeps Slide Intact)"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:bg-slate-800 dark:text-rose-400"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Clear Ink</span>
        </button>
      </div>

      {/* MAIN WORKSPACE: LEFT SLIDE FILMSTRIP + CENTER SMARTCANVAS + RIGHT AI EXPLAINER */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Slide Filmstrip */}
        {showSlideRail && (
          <aside className="hidden w-48 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:flex">
            <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-slate-800">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Slides ({pages.length})
              </span>
              <button
                onClick={handleAddBlankBoardAfter}
                className="rounded p-1 text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-800"
                title="Add blank whiteboard page"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
              {pages.map((p, idx) => {
                const bgImg = p.elements.find((e) => e.id.startsWith('ppt_bg_') && e.type === 'image') as
                  | { src?: string }
                  | undefined;
                const annotationCount = p.elements.filter((e) => !e.id.startsWith('ppt_bg_')).length;
                const isActive = idx === activePageIndex;
                return (
                  <button
                    key={p.id}
                    onClick={() => goToSlide(idx)}
                    className={`group w-full overflow-hidden rounded-lg border text-left transition ${
                      isActive
                        ? 'border-blue-600 ring-2 ring-blue-500/25'
                        : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    <div className="relative aspect-[16/10] w-full bg-slate-50 dark:bg-slate-800">
                      {bgImg?.src ? (
                        <img
                          src={bgImg.src}
                          alt={p.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[11px] font-medium text-slate-400">
                          Blank Board
                        </div>
                      )}
                      <span className="absolute left-1.5 top-1 rounded bg-slate-900/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                        {idx + 1}
                      </span>
                      {annotationCount > 0 && (
                        <span className="absolute bottom-1 right-1 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          {annotationCount} ink
                        </span>
                      )}
                    </div>
                    <p className="truncate bg-white px-2 py-1 text-[11px] font-medium text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                      {p.title}
                    </p>
                  </button>
                );
              })}
            </div>
          </aside>
        )}

        {/* Center Interactive Slide Whiteboard Canvas */}
        <div className="relative flex min-w-0 flex-1 flex-col bg-slate-200/70 dark:bg-slate-950">
          <div className="relative flex-1 overflow-hidden">
            <SmartCanvas
              ref={canvasRef}
              elements={activeElements}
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
              currentUid={userUid}
              remoteCursors={new Map()}
              laserTrails={laserTrails}
              geometryTools={geometryTools}
              onGeometryToolsChange={setGeometryTools}
              selectedId={selectedId}
              onSelectElement={(id) =>
                setSelectedId(id && id.startsWith('ppt_bg_') ? null : id)
              }
              onAddElement={handleAddElement}
              onUpdateElement={handleUpdateElement}
              onDeleteElement={handleDeleteElement}
              onLaserPoint={handleLaserPoint}
            />

            {/* Floating Live Shape Measurement Badge */}
            {selectedMeasurements && (
              <div className="pointer-events-none absolute left-4 top-3 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-white/95 px-3 py-1.5 font-mono text-xs font-semibold text-blue-700 shadow-sm dark:border-blue-900 dark:bg-slate-900/95 dark:text-blue-300">
                <span>{selectedMeasurements.shapeName}</span>
                {selectedMeasurements.metrics.map((m, idx) => (
                  <span key={idx} className="text-slate-600 dark:text-slate-300">
                    {m.label}: {m.value}
                  </span>
                ))}
              </div>
            )}

            {/* Floating Smart-Shape Undo Snap Toast */}
            {snapToast && (
              <div className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
                <span>Smart Shape: {snapToast.label}</span>
                <button
                  onClick={handleUndoSnap}
                  className="rounded-md bg-white/15 px-2.5 py-1 font-semibold text-blue-200 hover:bg-white/25"
                >
                  Keep Hand-Drawn
                </button>
              </div>
            )}

            {/* Status Toast */}
            {toastMsg && (
              <div className="absolute right-4 top-3 z-30 rounded-lg bg-slate-900/90 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
                {toastMsg}
              </div>
            )}
          </div>
        </div>

        {/* Right Collapsible AI PPT Explainer Panel */}
        {showAiPanel && (
          <aside className="flex w-full max-w-[340px] shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  AI PPT Explainer
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={handleToggleVoiceReadAloud}
                  title={isSpeaking ? 'Stop Voice Narration' : 'Read Aloud'}
                  className={`rounded-lg p-1.5 ${
                    isSpeaking
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {isSpeaking ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
                <button
                  onClick={() => setShowAiPanel(false)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
              {/* Language Selector */}
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <Languages className="h-3.5 w-3.5" />
                  Language
                </span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>

              {/* One-Click AI Explanation Actions */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => handleExplainSlide('explain_slide')}
                  disabled={aiLoading}
                  className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-2 text-left text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  Explain Slide
                </button>
                <button
                  onClick={() => handleExplainSlide('speaker_script')}
                  disabled={aiLoading}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                  Teacher Script
                </button>
                <button
                  onClick={() => handleExplainSlide('simple_language')}
                  disabled={aiLoading}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  Explain Simply
                </button>
                <button
                  onClick={() => handleExplainSlide('examples')}
                  disabled={aiLoading}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  Real Examples
                </button>
                <button
                  onClick={() => handleExplainSlide('slide_quiz')}
                  disabled={aiLoading}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <HelpCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                  Slide Quiz
                </button>
                <button
                  onClick={() => handleExplainSlide('deck_summary')}
                  disabled={aiLoading}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Presentation className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                  Chapter Summary
                </button>
                <button
                  onClick={() => handleExplainSlide('flashcards')}
                  disabled={aiLoading}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Layers className="h-3.5 w-3.5 shrink-0 text-violet-600" />
                  Flashcards
                </button>
                <button
                  onClick={() => handleExplainSlide('solve_exercises')}
                  disabled={aiLoading}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Calculator className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                  Solve Exercises
                </button>
              </div>

              {/* Ask Any Question About This Slide (Sees Teacher Drawings Too!) */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!customQuestion.trim()) return;
                  handleExplainSlide('custom_qa', customQuestion);
                }}
                className="flex gap-1.5"
              >
                <input
                  value={customQuestion}
                  onChange={(e) => setCustomQuestion(e.target.value)}
                  placeholder="Ask AI about this slide or drawing..."
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={aiLoading || !customQuestion.trim()}
                  className="rounded-lg bg-slate-900 px-2.5 py-2 text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-blue-600"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>

              {/* Original PowerPoint Speaker Notes */}
              {activeSlideMeta?.speakerNotes && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/50 dark:bg-amber-950/30">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    PPT Speaker Notes
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-amber-950 dark:text-amber-100">
                    {activeSlideMeta.speakerNotes}
                  </p>
                </div>
              )}

              {/* Loading Indicator */}
              {(aiLoading || solvingMath) && (
                <div className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-xs font-medium text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  <span>
                    {solvingMath
                      ? 'Reading equations & solving step-by-step...'
                      : `Analyzing Slide ${activePageIndex + 1} & your annotations in ${language}...`}
                  </span>
                </div>
              )}

              {/* AI Error */}
              {aiError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                  {aiError}
                </div>
              )}

              {/* AI Math Solver Output (if triggered) */}
              {mathSolution && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      AI Math Solver
                    </span>
                    <button
                      onClick={handleInsertMathToSlide}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      <ArrowRight className="h-3 w-3" />
                      Pin to Slide
                    </button>
                  </div>
                  {mathSolution.summary && (
                    <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-200">
                      {mathSolution.summary}
                    </p>
                  )}
                  {mathSolution.equations?.map((eq, eIdx) => (
                    <div
                      key={eIdx}
                      className="mt-2 rounded-lg border border-emerald-200/80 bg-white/80 p-2.5 dark:border-emerald-900/40 dark:bg-slate-900/70"
                    >
                      <p className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                        {eq.detected}
                      </p>
                      {eq.steps && eq.steps.length > 0 && (
                        <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-200">
                          {eq.steps.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ol>
                      )}
                      {eq.answer && (
                        <p className="mt-2 rounded bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          Answer: {eq.answer}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* AI Slide Explanation Output */}
              {aiResult && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-800/60">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {aiResult.title}
                    </h4>
                    <button
                      onClick={handleInsertAiNoteToSlide}
                      className="shrink-0 inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                      title="Pin this explanation onto the slide canvas"
                    >
                      <Plus className="h-3 w-3" />
                      On Slide
                    </button>
                  </div>

                  {aiResult.explanation && (
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                      {aiResult.explanation}
                    </p>
                  )}

                  {aiResult.keyPoints.length > 0 && (
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Key Takeaways
                      </p>
                      <ul className="mt-1 space-y-1">
                        {aiResult.keyPoints.map((kp, i) => (
                          <li
                            key={i}
                            className="flex gap-1.5 text-xs text-slate-700 dark:text-slate-200"
                          >
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                            <span>{kp}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {aiResult.teachingTips.length > 0 && (
                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-2.5 dark:border-indigo-900/50 dark:bg-indigo-950/30">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                        Teaching Tips
                      </p>
                      <ul className="mt-1 space-y-1 text-xs text-indigo-950 dark:text-indigo-100">
                        {aiResult.teachingTips.map((tip, i) => (
                          <li key={i}>• {tip}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {aiResult.questions.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Quick Check Questions
                      </p>
                      {aiResult.questions.map((qa, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        >
                          <p className="font-semibold text-slate-900 dark:text-white">
                            Q{i + 1}. {qa.question}
                          </p>
                          <p className="mt-1 text-emerald-700 dark:text-emerald-400">
                            Ans: {qa.answer}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!aiResult && !mathSolution && !aiLoading && !solvingMath && (
                <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
                  Circle, highlight, or draw on Slide {activePageIndex + 1}, then click{' '}
                  <strong className="text-slate-700 dark:text-slate-200">Explain Slide</strong> or{' '}
                  <strong className="text-slate-700 dark:text-slate-200">SOLVE PROBLEM</strong> — AI reads both the PowerPoint content and your live annotations.
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
