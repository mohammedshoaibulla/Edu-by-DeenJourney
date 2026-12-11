import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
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
  FlaskConical,
  FolderOpen,
  Grid,
  Hand,
  Highlighter,
  History,
  Image as ImageIcon,
  Layers,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Minus,
  Monitor,
  MousePointer2,
  Paperclip,
  Pen,
  Pencil,
  Plus,
  Presentation,
  Printer,
  Redo2,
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
  Unlock,
  Users,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import {
  isDarkBoardSurface,
  SmartCanvas,
  type SmartCanvasHandle,
} from './SmartCanvas';
import { ConfirmModal } from './ConfirmModal';
import { TimeMachineModal } from './edu/TimeMachineModal';
import { DrawToAnimationModal } from './edu/DrawToAnimationModal';
import { VoiceToBoardButton } from './edu/VoiceToBoardButton';
import { VirtualScienceLab } from './edu/VirtualScienceLab';
import { ClassroomResourcesPanel } from './edu/ClassroomResourcesPanel';
import { apiFetch, downloadCsvFile, fileToBase64, getSessionToken } from '../lib/api';
import { useEscapeKey } from '../lib/keyboardShortcuts';
import { getAccessToken, googleSignIn } from '../lib/firebase';
import { createGoogleMeetSpace, uploadRecordingToDrive } from '../lib/googleWorkspace';
import { sampleGraphFunction } from '../utils/mathParser';
import { computeShapeMeasurements } from '../utils/shapeRecognition';
import { loadBoardOffline, saveBoardOffline } from '../utils/offlineBoardCache';
import { loadLocalPptFiles } from '../utils/pptSlideRenderer';
import type {
  AiAnalysisResult,
  AiAssistantOutput,
  AttendanceRecord,
  AuthUser,
  BoardElement,
  BoardPage,
  BoardSnapshot,
  BoardSurface,
  BoardTemplate,
  ChatMessage,
  Classroom,
  DrawingTool,
  GeometryToolState,
  LaserTrailPoint,
  ParticipantPresence,
  Point,
} from '../types';

interface ClassroomStudioProps {
  classroom: Classroom;
  user: AuthUser;
  onExit: () => void;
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

const MATH_SYMBOLS = ['π', '√', '²', '³', '±', '×', '÷', '≈', '≠', '≤', '≥', '°', '∫', '∑', 'θ', 'Δ', '∞', '→'];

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

export const ClassroomStudio: React.FC<ClassroomStudioProps> = ({
  classroom: initialClassroom,
  user,
  onExit,
}) => {
  const isInstructor = user.role !== 'student';
  const canvasRef = useRef<SmartCanvasHandle>(null);
  const pptUploadInputRef = useRef<HTMLInputElement>(null);
  const [importingPpt, setImportingPpt] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);

  const [classroom, setClassroom] = useState<Classroom>(initialClassroom);
  const [pages, setPages] = useState<BoardPage[]>([{ id: 'page-1', title: 'Page 1', elements: [] }]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [surface, setSurface] = useState<BoardSurface>(initialClassroom.defaultSurface || 'whiteboard');
  const [customBgColor, setCustomBgColor] = useState(initialClassroom.customBgColor || '#FFFFFF');
  const [allowStudentDrawing, setAllowStudentDrawing] = useState(initialClassroom.allowStudentDrawing);
  const [chatRestricted, setChatRestricted] = useState(Boolean(initialClassroom.chatRestricted));

  // Drawing controls
  const [activeTool, setActiveTool] = useState<DrawingTool>('pen');
  const [color, setColor] = useState(
    isDarkBoardSurface(initialClassroom.defaultSurface || 'whiteboard', '#FFFFFF')
      ? '#FFFFFF'
      : '#0F172A'
  );
  const [fillColor, setFillColor] = useState('transparent');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [opacity, setOpacity] = useState(1);
  const [smartShapeEnabled, setSmartShapeEnabled] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Undo / Redo local stacks per session
  const [undoStack, setUndoStack] = useState<BoardElement[][]>([]);
  const [redoStack, setRedoStack] = useState<BoardElement[][]>([]);

  // Geometry overlays & Math tools drawer
  const [showShapesMenu, setShowShapesMenu] = useState(false);
  const [showMathDrawer, setShowMathDrawer] = useState(false);
  const [showBoardMenu, setShowBoardMenu] = useState(false);
  const [showMeetPopover, setShowMeetPopover] = useState(false);
  const [showTimeMachine, setShowTimeMachine] = useState(false);
  const [showDrawToAnim, setShowDrawToAnim] = useState(false);
  const [geometryTools, setGeometryTools] = useState<GeometryToolState>({
    ruler: { active: false, x: 420, y: 420, angle: 0 },
    protractor: { active: false, x: 760, y: 520 },
    compass: { active: false, cx: 800, cy: 460, radius: 140 },
    setSquare: { active: false, x: 540, y: 520, angle: 0 },
  });
  const [graphExpr, setGraphExpr] = useState('y = 0.25*x^2 - 2');
  const [graphError, setGraphError] = useState('');

  // Smart shape undo toast
  const [snapToast, setSnapToast] = useState<{
    label: string;
    snappedId: string;
    original: BoardElement;
  } | null>(null);

  // Real-time presence, chat & attendance
  const [participants, setParticipants] = useState<ParticipantPresence[]>([]);
  const [remoteCursors, setRemoteCursors] = useState<Map<string, ParticipantPresence>>(new Map());
  const [laserTrails, setLaserTrails] = useState<LaserTrailPoint[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatIsQuestion, setChatIsQuestion] = useState(false);
  const [chatFileUrl, setChatFileUrl] = useState('');
  const [chatFileName, setChatFileName] = useState('');
  const [chatFileType, setChatFileType] = useState('');

  // Right Rail Tabs: AI Solver/Assistant, Learning Resources, Chat, Attendance
  const [railOpen, setRailOpen] = useState(true);
  const [railTab, setRailTab] = useState<'ai' | 'resources' | 'chat' | 'attendance'>('ai');
  const [resourceCount, setResourceCount] = useState(0);
  const [resourceRefreshSignal, setResourceRefreshSignal] = useState(0);
  const [aiSubTab, setAiSubTab] = useState<'solver' | 'assistant'>('solver');
  const [showScienceLab, setShowScienceLab] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ resources: { id: string }[] }>(
      `/api/classrooms/${encodeURIComponent(classroom.id)}/resources`
    )
      .then((res) => {
        if (!cancelled) setResourceCount((res.resources || []).length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [classroom.id, resourceRefreshSignal]);

  // AI Math Solver & Follow-ups
  const [aiSolving, setAiSolving] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<AiAnalysisResult | null>(null);
  const [followupLoading, setFollowupLoading] = useState(false);
  const [followupOutput, setFollowupOutput] = useState<AiAssistantOutput | null>(null);
  const [studentAttemptInput, setStudentAttemptInput] = useState('');

  // AI Teaching Assistant
  const [teachSubject, setTeachSubject] = useState(initialClassroom.subject || 'Mathematics');
  const [teachTopic, setTeachTopic] = useState('');
  const [teachLang, setTeachLang] = useState('Hindi');
  const [teachLoading, setTeachLoading] = useState(false);
  const [teachOutput, setTeachOutput] = useState<AiAssistantOutput | null>(null);

  // AI Homework Draft Review Modal
  const [hwDraftLoading, setHwDraftLoading] = useState(false);
  const [hwDraft, setHwDraft] = useState<{
    title: string;
    description: string;
    questions: string[];
    maxMarks: number;
  } | null>(null);
  const [hwSaving, setHwSaving] = useState(false);

  // Snapshots & Templates
  const [snapshots, setSnapshots] = useState<BoardSnapshot[]>([]);
  const [templates, setTemplates] = useState<BoardTemplate[]>([]);

  // Recording & Google Meet
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [savingRecording, setSavingRecording] = useState(false);
  const [meetCreating, setMeetCreating] = useState(false);

  // UI feedback & modals
  const [toast, setToast] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isOfflineSmartBoard = classroom.classMode === 'offline';

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleSmartBoardFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setToast('Fullscreen mode is not available in this browser view.');
      window.setTimeout(() => setToast(''), 3000);
    }
  }, []);

  useEscapeKey(showBoardMenu, () => setShowBoardMenu(false));
  useEscapeKey(showShapesMenu, () => setShowShapesMenu(false));
  useEscapeKey(showMathDrawer, () => setShowMathDrawer(false));
  useEscapeKey(showMeetPopover, () => setShowMeetPopover(false));
  useEscapeKey(showScienceLab, () => setShowScienceLab(false));
  useEscapeKey(Boolean(hwDraft), () => setHwDraft(null));

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3800);
  }, []);

  const currentPage = pages[activePageIndex] || pages[0];
  const elements = currentPage?.elements || [];
  const canDraw = isInstructor || allowStudentDrawing;

  const selectedElement = useMemo(
    () => elements.find((el) => el.id === selectedId) || null,
    [elements, selectedId]
  );

  const selectedMeasurements = useMemo(
    () => (selectedElement ? computeShapeMeasurements(selectedElement) : null),
    [selectedElement]
  );

  const sendWs = useCallback((payload: unknown) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  // Load IndexedDB offline backup initially if server hasn't responded yet
  useEffect(() => {
    loadBoardOffline(initialClassroom.id).then((cached) => {
      if (cached && cached.pages?.length > 0) {
        setPages((cur) =>
          cur.length === 1 && cur[0].elements.length === 0 ? cached.pages : cur
        );
      }
    });
  }, [initialClassroom.id]);

  // Auto-save to IndexedDB whenever board updates
  useEffect(() => {
    const t = window.setTimeout(() => {
      saveBoardOffline(classroom.id, pages, surface, customBgColor);
    }, 800);
    return () => window.clearTimeout(t);
  }, [classroom.id, pages, surface, customBgColor]);

  // WebSocket Real-Time Connection
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws: WebSocket;
    let closedByUs = false;
    let retryTimer: number | undefined;
    let attempt = 0;

    const connect = () => {
      ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        ws.send(
        JSON.stringify({
          type: 'room:join',
          classroomId: initialClassroom.id,
          token: getSessionToken() || '',
          uid: user.id,
          name: user.name,
          email: user.email,
        })
      );
    };

    ws.onmessage = (event) => {
      let msg: any;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      switch (msg.type) {
        case 'room:init':
          if (msg.classroom) setClassroom(msg.classroom);
          if (msg.boardState) {
            setPages(msg.boardState.pages?.length ? msg.boardState.pages : [{ id: 'page-1', title: 'Page 1', elements: [] }]);
            setActivePageIndex(msg.boardState.activePageIndex || 0);
            setSurface(msg.boardState.surface || 'whiteboard');
            setCustomBgColor(msg.boardState.customBgColor || '#FFFFFF');
            setAllowStudentDrawing(Boolean(msg.boardState.allowStudentDrawing));
            setChatRestricted(Boolean(msg.boardState.chatRestricted));
          }
          setParticipants(msg.participants || []);
          setAttendance(msg.attendance || []);
          setMessages(msg.messages || []);
          break;

        case 'element:add':
          setPages((prev) =>
            prev.map((pg, idx) =>
              idx === msg.pageIndex && !pg.elements.some((e) => e.id === msg.element.id)
                ? { ...pg, elements: [...pg.elements, msg.element] }
                : pg
            )
          );
          break;

        case 'element:update':
          setPages((prev) =>
            prev.map((pg, idx) =>
              idx === msg.pageIndex
                ? {
                    ...pg,
                    elements: pg.elements.some((e) => e.id === msg.element.id)
                      ? pg.elements.map((e) => (e.id === msg.element.id ? msg.element : e))
                      : [...pg.elements, msg.element],
                  }
                : pg
            )
          );
          break;

        case 'element:delete':
          setPages((prev) =>
            prev.map((pg, idx) =>
              idx === msg.pageIndex
                ? { ...pg, elements: pg.elements.filter((e) => e.id !== msg.elementId) }
                : pg
            )
          );
          break;

        case 'board:clear':
          setPages((prev) =>
            prev.map((pg, idx) => (idx === msg.pageIndex ? { ...pg, elements: [] } : pg))
          );
          break;

        case 'board:surface':
          if (msg.surface) setSurface(msg.surface);
          if (msg.customBgColor) setCustomBgColor(msg.customBgColor);
          break;

        case 'board:pages_sync':
          if (Array.isArray(msg.pages)) setPages(msg.pages);
          if (typeof msg.activePageIndex === 'number') setActivePageIndex(msg.activePageIndex);
          break;

        case 'board:page_switch':
          if (typeof msg.activePageIndex === 'number') setActivePageIndex(msg.activePageIndex);
          break;

        case 'board:permissions':
          if (msg.allowStudentDrawing !== undefined) {
            setAllowStudentDrawing(Boolean(msg.allowStudentDrawing));
          }
          if (msg.chatRestricted !== undefined) {
            setChatRestricted(Boolean(msg.chatRestricted));
          }
          break;

        case 'classroom:updated':
          if (msg.classroom) setClassroom(msg.classroom);
          break;

        case 'presence:update':
          setParticipants(msg.participants || []);
          setAttendance(msg.attendance || []);
          break;

        case 'cursor:move':
          setRemoteCursors((prev) => {
            const next = new Map(prev);
            next.set(msg.uid, {
              uid: msg.uid,
              name: msg.name,
              email: '',
              role: msg.role || 'student',
              color: msg.color,
              joinedAt: Date.now(),
              cursor: { x: msg.x, y: msg.y },
            });
            return next;
          });
          break;

        case 'laser:point':
          setLaserTrails((prev) => [
            ...prev.filter((p) => Date.now() - p.createdAt < 1200),
            {
              id: msg.id,
              authorUid: msg.authorUid,
              color: msg.color,
              x: msg.x,
              y: msg.y,
              createdAt: msg.createdAt || Date.now(),
            },
          ]);
          break;

        case 'chat:new':
          if (msg.message) setMessages((prev) => [...prev, msg.message]);
          break;

        case 'chat:answered':
          setMessages((prev) =>
            prev.map((m) => (m.id === msg.messageId ? { ...m, isAnswered: true } : m))
          );
          break;

        case 'chat:deleted':
          setMessages((prev) => prev.filter((m) => m.id !== msg.messageId));
          break;

        case 'resources:updated':
          setResourceRefreshSignal((n) => n + 1);
          if (msg.resource?.title) {
            showToast(`New learning resource shared: ${msg.resource.title}`);
          }
          break;

        case 'permission:denied':
          showToast(msg.message || 'Action restricted by teacher.');
          break;
        case 'error':
          // Join refused (not signed in / no access). Do not keep retrying.
          closedByUs = true;
          showToast(msg.message || 'Could not join this classroom.');
          break;
      }
    };

      // Auto-reconnect with backoff so a dropped Wi-Fi connection does not leave the room dead.
      ws.onclose = () => {
        if (closedByUs) return;
        const delay = Math.min(10000, 1000 * 2 ** attempt++);
        retryTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      closedByUs = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      ws?.close();
      wsRef.current = null;
    };
  }, [initialClassroom.id, user.id, user.name, user.email, showToast]);

  // Fade laser trails periodically
  useEffect(() => {
    const id = window.setInterval(() => {
      setLaserTrails((prev) => prev.filter((p) => Date.now() - p.createdAt < 1200));
    }, 300);
    return () => window.clearInterval(id);
  }, []);

  // Recording timer
  useEffect(() => {
    if (!isRecording) return;
    const t = window.setInterval(() => {
      setRecordSeconds(Math.floor((Date.now() - recordStartRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(t);
  }, [isRecording]);

  // Element mutation handlers
  const handleAddElement = (
    el: BoardElement,
    snapInfo?: { label: string; originalFreehand: BoardElement }
  ) => {
    setUndoStack((prev) => [...prev.slice(-24), elements]);
    setRedoStack([]);
    setPages((prev) =>
      prev.map((pg, idx) =>
        idx === activePageIndex ? { ...pg, elements: [...pg.elements, el] } : pg
      )
    );
    sendWs({ type: 'element:add', pageIndex: activePageIndex, element: el });
    if (snapInfo) {
      setSnapToast({
        label: snapInfo.label,
        snappedId: el.id,
        original: snapInfo.originalFreehand,
      });
    }
  };

  const handleUpdateElement = (el: BoardElement) => {
    if (el.id.startsWith('ppt_bg_')) return;
    setPages((prev) =>
      prev.map((pg, idx) =>
        idx === activePageIndex
          ? { ...pg, elements: pg.elements.map((x) => (x.id === el.id ? el : x)) }
          : pg
      )
    );
    sendWs({ type: 'element:update', pageIndex: activePageIndex, element: el });
  };

  const handleDeleteElement = (elementId: string) => {
    if (elementId.startsWith('ppt_bg_')) return;
    setUndoStack((prev) => [...prev.slice(-24), elements]);
    setRedoStack([]);
    setPages((prev) =>
      prev.map((pg, idx) =>
        idx === activePageIndex
          ? { ...pg, elements: pg.elements.filter((x) => x.id !== elementId) }
          : pg
      )
    );
    if (selectedId === elementId) setSelectedId(null);
    sendWs({ type: 'element:delete', pageIndex: activePageIndex, elementId });
  };

  // Import local PowerPoint (.pptx / .ppt / slide images) directly into live classroom pages
  const handleImportPptToLiveBoard = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !isInstructor) return;
    setImportingPpt(true);
    try {
      const deck = await loadLocalPptFiles(Array.from(fileList), user.id);
      const isInitialBlank = pages.length === 1 && pages[0].elements.length === 0;
      const mergedPages = isInitialBlank ? deck.pages : [...pages, ...deck.pages];
      const startIndex = isInitialBlank ? 0 : pages.length;
      setPages(mergedPages);
      setActivePageIndex(startIndex);
      setSurface('whiteboard');
      setUndoStack([]);
      setRedoStack([]);
      sendWs({
        type: 'board:restore',
        pages: mergedPages,
        activePageIndex: startIndex,
        surface: 'whiteboard',
      });
      showToast(`Imported PPT "${deck.title}" (${deck.pages.length} slides) to live board!`);
    } catch (err: any) {
      showToast(err?.message || 'Could not import PPT file.');
    } finally {
      setImportingPpt(false);
      if (pptUploadInputRef.current) pptUploadInputRef.current.value = '';
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0 || !canDraw) return;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, elements]);
    setUndoStack((u) => u.slice(0, -1));
    // Sync diff via clear + add
    sendWs({ type: 'board:clear', pageIndex: activePageIndex });
    prevSnapshot.forEach((el) =>
      sendWs({ type: 'element:add', pageIndex: activePageIndex, element: el })
    );
    setPages((prev) =>
      prev.map((pg, idx) => (idx === activePageIndex ? { ...pg, elements: prevSnapshot } : pg))
    );
  };

  const handleRedo = () => {
    if (redoStack.length === 0 || !canDraw) return;
    const nextSnapshot = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, elements]);
    setRedoStack((r) => r.slice(0, -1));
    sendWs({ type: 'board:clear', pageIndex: activePageIndex });
    nextSnapshot.forEach((el) =>
      sendWs({ type: 'element:add', pageIndex: activePageIndex, element: el })
    );
    setPages((prev) =>
      prev.map((pg, idx) => (idx === activePageIndex ? { ...pg, elements: nextSnapshot } : pg))
    );
  };

  const handleSurfaceChange = (nextSurface: BoardSurface, nextCustom = customBgColor) => {
    setSurface(nextSurface);
    setCustomBgColor(nextCustom);
    const darkBg = isDarkBoardSurface(nextSurface, nextCustom);
    if (darkBg && color === '#0F172A') setColor('#FFFFFF');
    if (!darkBg && color === '#FFFFFF') setColor('#0F172A');
    sendWs({ type: 'board:surface', surface: nextSurface, customBgColor: nextCustom });
  };

  // Image insertion onto whiteboard
  const handleInsertImageFile = async (file: File | undefined) => {
    if (!file || !canDraw) return;
    try {
      const dataBase64 = await fileToBase64(file);
      const uploaded = await apiFetch<{ url: string }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, dataBase64 }),
      });
      handleAddElement({
        id: `img_${Date.now()}`,
        type: 'image',
        authorUid: user.id,
        color,
        strokeWidth: 2,
        x: 240,
        y: 160,
        width: 440,
        height: 300,
        src: uploaded.url,
        createdAt: Date.now(),
      });
      setActiveTool('select');
      showToast('Image inserted on board.');
    } catch (err: any) {
      showToast(err?.message || 'Image upload failed.');
    }
  };

  // Plot mathematical equation onto canvas
  const handlePlotEquation = () => {
    setGraphError('');
    try {
      const samples = sampleGraphFunction(graphExpr, -10, 10, 220);
      const validCount = samples.filter((s) => Number.isFinite(s.y)).length;
      if (validCount < 5) {
        setGraphError('Equation could not be evaluated over [-10, 10].');
        return;
      }
      handleAddElement({
        id: `grp_${Date.now()}`,
        type: 'graph_plot',
        authorUid: user.id,
        color: '#1D4ED8',
        strokeWidth: 3,
        x: 180,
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

  // Insert 3D shape
  const handleInsert3D = (kind: 'cube' | 'cylinder' | 'cone' | 'sphere' | 'pyramid') => {
    handleAddElement({
      id: `s3d_${Date.now()}`,
      type: 'shape_3d',
      shapeKind: kind,
      authorUid: user.id,
      color,
      strokeWidth: 3,
      x: 680 + Math.round(Math.random() * 120),
      y: 340 + Math.round(Math.random() * 80),
      size: 150,
      createdAt: Date.now(),
    });
    setActiveTool('select');
  };

  // Stamp circle from Compass
  const handleCompassStamp = () => {
    const c = geometryTools.compass;
    handleAddElement({
      id: `cmp_${Date.now()}`,
      type: 'circle',
      authorUid: user.id,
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

  // Insert Math Symbol text
  const handleInsertSymbol = (sym: string) => {
    handleAddElement({
      id: `sym_${Date.now()}`,
      type: 'text',
      authorUid: user.id,
      color,
      strokeWidth: 2,
      x: 240 + Math.round(Math.random() * 200),
      y: 260 + Math.round(Math.random() * 160),
      text: sym,
      fontSize: 40,
      createdAt: Date.now(),
    });
  };

  // PROMINENT "SOLVE PROBLEM" — Dedicated Gemini AI Mathematics Solver
  const handleSolveProblem = async () => {
    const img = canvasRef.current?.exportPngDataUrl();
    if (!img) return;
    setRailOpen(true);
    setRailTab('ai');
    setAiSubTab('solver');
    setAiSolving(true);
    setFollowupOutput(null);
    try {
      const typedTexts = elements
        .filter((el) => el.type === 'text' || el.type === 'sticky')
        .map((el: any) => el.text);
      const res = await apiFetch<{ analysis: AiAnalysisResult }>('/api/ai/solve-math', {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: img,
          typedTexts,
          subject: classroom.subject || 'Mathematics',
        }),
      });
      setAiAnalysis(res.analysis);
    } catch (err: any) {
      showToast(err?.message || 'AI Math Solver failed.');
    } finally {
      setAiSolving(false);
    }
  };

  // AI Math Follow-up actions (Simple English, Hindi, Another Method, Similar Qs, Check Answer, Hint, Practice)
  const handleMathFollowup = async (
    action: string,
    equation: string,
    answer: string
  ) => {
    setFollowupLoading(true);
    try {
      const res = await apiFetch<{ output: AiAssistantOutput }>('/api/ai/math-followup', {
        method: 'POST',
        body: JSON.stringify({
          action,
          equation,
          answer,
          studentAttempt: studentAttemptInput,
        }),
      });
      setFollowupOutput(res.output);
    } catch (err: any) {
      showToast(err?.message || 'Follow-up action failed.');
    } finally {
      setFollowupLoading(false);
    }
  };

  // AI Teaching Assistant (Explain, Handwriting->Text, Diagram, Lesson Plan, Quiz, MCQs, Paper, Notes, Summarize, Translate, Examples)
  const handleTeachAssist = async (action: string) => {
    const img = canvasRef.current?.exportPngDataUrl();
    setTeachLoading(true);
    try {
      const typedTexts = elements
        .filter((el) => el.type === 'text' || el.type === 'sticky')
        .map((el: any) => el.text);
      const res = await apiFetch<{ output: AiAssistantOutput }>('/api/ai/teach-assist', {
        method: 'POST',
        body: JSON.stringify({
          action,
          subject: teachSubject,
          topic: teachTopic,
          targetLanguage: teachLang,
          imageBase64: img,
          typedTexts,
        }),
      });
      setTeachOutput(res.output);
    } catch (err: any) {
      showToast(err?.message || 'AI Teaching Assistant error.');
    } finally {
      setTeachLoading(false);
    }
  };

  // Insert AI text or structured vector diagram onto the board
  const insertAiNoteOnBoard = (
    title: string,
    lines: string[],
    variant: 'math' | 'correction' | 'assistant' = 'math'
  ) => {
    handleAddElement({
      id: `ainote_${Date.now()}`,
      type: 'ai_note',
      authorUid: user.id,
      color: '#1D4ED8',
      strokeWidth: 2,
      x: 120,
      y: 120,
      width: 580,
      title,
      lines: lines.slice(0, 10),
      variant,
      createdAt: Date.now(),
    });
    showToast('Inserted onto board.');
  };

  const insertAiDiagramOnBoard = (diagram: NonNullable<AiAssistantOutput['diagram']>) => {
    handleAddElement({
      id: `diag_${Date.now()}`,
      type: 'diagram',
      authorUid: user.id,
      color: '#1D4ED8',
      strokeWidth: 2,
      x: 180,
      y: 140,
      width: 600,
      height: 380,
      title: diagram.title,
      nodes: diagram.nodes,
      edges: diagram.edges,
      createdAt: Date.now(),
    });
    showToast('Educational diagram placed on board.');
  };

  // Automatic AI Homework Generator from Board
  const handleGenerateAiHomework = async () => {
    const img = canvasRef.current?.exportPngDataUrl();
    setHwDraftLoading(true);
    try {
      const typedTexts = elements
        .filter((el) => el.type === 'text' || el.type === 'sticky')
        .map((el: any) => el.text);
      const res = await apiFetch<{
        draft: { title: string; description: string; questions: string[]; maxMarks: number };
      }>('/api/ai/generate-homework', {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: img,
          subject: classroom.subject,
          classTitle: classroom.title,
          typedTexts,
        }),
      });
      setHwDraft(res.draft);
    } catch (err: any) {
      showToast(err?.message || 'Could not draft AI homework.');
    } finally {
      setHwDraftLoading(false);
    }
  };

  const handlePublishAiHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hwDraft) return;
    setHwSaving(true);
    try {
      await apiFetch('/api/homework', {
        method: 'POST',
        body: JSON.stringify({
          classroomId: classroom.id,
          title: hwDraft.title,
          description: hwDraft.description,
          questions: hwDraft.questions.filter(Boolean),
          maxMarks: hwDraft.maxMarks,
          source: 'ai_generated',
          status: 'published',
        }),
      });
      setHwDraft(null);
      showToast('AI Homework approved & published to enrolled students!');
    } catch (err: any) {
      showToast(err?.message || 'Publish failed.');
    } finally {
      setHwSaving(false);
    }
  };

  // Snapshots & Templates
  const loadBoardHistoryAndTemplates = async () => {
    try {
      const [sRes, tRes] = await Promise.all([
        apiFetch<{ snapshots: BoardSnapshot[] }>(`/api/classrooms/${classroom.id}/snapshots`),
        apiFetch<{ templates: BoardTemplate[] }>('/api/board-templates'),
      ]);
      setSnapshots(sRes.snapshots || []);
      setTemplates(tRes.templates || []);
    } catch {
      // ignore
    }
  };

  const handleSaveSnapshot = async () => {
    try {
      await apiFetch(`/api/classrooms/${classroom.id}/snapshots`, {
        method: 'POST',
        body: JSON.stringify({ label: `Checkpoint ${new Date().toLocaleTimeString()}` }),
      });
      showToast('Board snapshot saved.');
      await loadBoardHistoryAndTemplates();
    } catch (err: any) {
      showToast(err?.message || 'Snapshot failed.');
    }
  };

  const handleRestoreSnapshot = async (snapId: string) => {
    try {
      await apiFetch(`/api/classrooms/${classroom.id}/snapshots/${snapId}/restore`, {
        method: 'POST',
      });
      showToast('Board restored from snapshot.');
      setShowBoardMenu(false);
    } catch (err: any) {
      showToast(err?.message || 'Restore failed.');
    }
  };

  const handleSaveTemplate = async () => {
    try {
      await apiFetch('/api/board-templates', {
        method: 'POST',
        body: JSON.stringify({
          name: `${classroom.subject} Template (${new Date().toLocaleDateString()})`,
          surface,
          pages,
        }),
      });
      showToast('Saved as reusable template.');
      await loadBoardHistoryAndTemplates();
    } catch (err: any) {
      showToast(err?.message || 'Could not save template.');
    }
  };

  // Export PNG / JPG / Print PDF
  const downloadBoardImage = (format: 'png' | 'jpg') => {
    const dataUrl =
      format === 'png'
        ? canvasRef.current?.exportPngDataUrl()
        : canvasRef.current?.exportJpgDataUrl();
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${classroom.roomCode}-page-${activePageIndex + 1}.${format}`;
    a.click();
  };

  // Google Meet Space Creator
  const handleCreateMeet = async () => {
    setMeetCreating(true);
    try {
      let token = getAccessToken();
      if (!token) {
        const res = await googleSignIn();
        token = res.accessToken;
      }
      const space = await createGoogleMeetSpace(token);
      const updated = await apiFetch<{ classroom: Classroom }>(`/api/classrooms/${classroom.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ meetUri: space.meetingUri, meetSpaceName: space.name }),
      });
      setClassroom(updated.classroom);
      showToast('Live Google Meet link created and synced to class.');
    } catch (err: any) {
      showToast(err?.message || 'Unable to create Google Meet space.');
    } finally {
      setMeetCreating(false);
    }
  };

  // Board + Mic Session Recorder -> Google Drive or Cloud Archive
  const toggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    const canvasStream = canvasRef.current?.captureVideoStream(24);
    if (!canvasStream) {
      showToast('Canvas capture is unavailable in this browser.');
      return;
    }

    // Record explicit classroom recording consent in privacy audit log
    apiFetch('/api/edu/privacy/recording-consent', {
      method: 'POST',
      body: JSON.stringify({ classroomId: classroom.id }),
    }).catch(() => {});

    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      tracks.push(...mic.getAudioTracks());
    } catch {
      // record whiteboard video even without mic
    }

    const combined = new MediaStream(tracks);
    recordedChunksRef.current = [];
    const recorder = new MediaRecorder(combined, { mimeType: 'video/webm' });
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };

    recorder.onstop = async () => {
      combined.getTracks().forEach((t) => t.stop());
      const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
      const durationSeconds = Math.max(1, Math.floor((Date.now() - recordStartRef.current) / 1000));
      const thumb = canvasRef.current?.exportThumbnailDataUrl() || '';
      const recTitle = `${classroom.title} — ${new Date().toLocaleDateString()}`;

      setSavingRecording(true);
      try {
        let driveFileId = '';
        let webViewLink = '';
        let storageType: 'google_drive' | 'cloud_archive' = 'cloud_archive';

        const token = getAccessToken();
        if (token) {
          try {
            const uploaded = await uploadRecordingToDrive(token, blob, `${classroom.roomCode}-${Date.now()}.webm`);
            driveFileId = uploaded.id;
            webViewLink = uploaded.webViewLink;
            storageType = 'google_drive';
          } catch {
            // fallback to server cloud archive
          }
        }

        const videoBase64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(blob);
        });

        await apiFetch('/api/recordings', {
          method: 'POST',
          body: JSON.stringify({
            classroomId: classroom.id,
            classTitle: classroom.title,
            title: recTitle,
            durationSeconds,
            fileSizeBytes: blob.size,
            driveFileId,
            webViewLink,
            storageType,
            thumbnailDataUrl: thumb,
            videoBase64: blob.size < 16 * 1024 * 1024 ? videoBase64 : '',
          }),
        });
        showToast(
          driveFileId
            ? 'Session saved to Google Drive & Classroom Library!'
            : 'Session archived to EDU by DeenJourney Recordings Library.'
        );
      } catch (err: any) {
        showToast(err?.message || 'Recording save failed.');
      } finally {
        setSavingRecording(false);
      }
    };

    recordStartRef.current = Date.now();
    setRecordSeconds(0);
    recorder.start(1000);
    setIsRecording(true);
  };

  // Live Chat send + file attachment
  const handleChatFileUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await apiFetch<{ url: string; safeName: string }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, dataBase64 }),
      });
      setChatFileUrl(res.url);
      setChatFileName(res.safeName);
      setChatFileType(file.type || 'file');
    } catch (err: any) {
      showToast(err?.message || 'Attachment upload failed.');
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() && !chatFileUrl) return;
    sendWs({
      type: 'chat:send',
      text: chatInput.trim(),
      isQuestion: chatIsQuestion,
      attachmentUrl: chatFileUrl,
      attachmentName: chatFileName,
      attachmentType: chatFileType,
    });
    setChatInput('');
    setChatIsQuestion(false);
    setChatFileUrl('');
    setChatFileName('');
    setChatFileType('');
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Studio Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-4 no-print dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            title="Exit Classroom Studio"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Exit</span>
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold">{classroom.title}</h1>
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(classroom.roomCode).catch(() => {});
                  setCopiedCode(true);
                  window.setTimeout(() => setCopiedCode(false), 1800);
                }}
                className="inline-flex items-center gap-1 font-mono font-semibold text-blue-700 hover:underline dark:text-blue-400"
              >
                {copiedCode ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {classroom.roomCode}
              </button>
              <span>·</span>
              <span>{participants.length} live</span>
            </div>
          </div>
        </div>

        {/* Center: Prominent SOLVE PROBLEM + AI Homework + Board Menu */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSolveProblem}
            disabled={aiSolving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
          >
            <Calculator className="h-3.5 w-3.5" />
            {aiSolving ? 'SOLVING...' : 'SOLVE PROBLEM'}
          </button>

          <button
            type="button"
            onClick={() => setShowTimeMachine(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Time Machine Whiteboard Replay"
          >
            <History className="h-3.5 w-3.5 text-blue-600" />
            <span className="hidden sm:inline">Time Machine</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDrawToAnim(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Draw-to-Animation AI (Preserves original drawing)"
          >
            <Wand2 className="h-3.5 w-3.5 text-blue-600" />
            <span className="hidden md:inline">Animate</span>
          </button>

          {isInstructor && (
            <>
              <VoiceToBoardButton
                authorUid={user.id}
                subject={classroom.subject}
                onInsertElement={(el) => handleAddElement(el)}
              />
              <button
                type="button"
                onClick={() => setShowScienceLab(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                title="Interactive Virtual Science Lab"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Science Lab</span>
              </button>
              <input
                ref={pptUploadInputRef}
                type="file"
                multiple
                accept=".pdf,.pptx,.ppt,.png,.jpg,.jpeg,.webp,.txt,.md"
                onChange={(e) => handleImportPptToLiveBoard(e.target.files)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => pptUploadInputRef.current?.click()}
                disabled={importingPpt}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
                title="Upload PPT or PDF from device & explain live on whiteboard"
              >
                <Presentation className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {importingPpt ? 'Loading...' : 'Explain PPT/PDF'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleGenerateAiHomework}
                disabled={hwDraftLoading}
                className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 md:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <BookOpen className="h-3.5 w-3.5" />
                {hwDraftLoading ? 'Drafting HW...' : 'AI Homework'}
              </button>
            </>
          )}

          {/* Board History, Templates, Export */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !showBoardMenu;
                setShowBoardMenu(next);
                if (next) loadBoardHistoryAndTemplates();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Layers className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Board</span>
            </button>

            {showBoardMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowBoardMenu(false)}
                  aria-hidden="true"
                />
                <div className="absolute right-0 z-50 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Board Surface
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowBoardMenu(false)}
                      aria-label="Close board surface menu"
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
                        disabled={!isInstructor}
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
                  {surface === 'custom' && isInstructor && (
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span>Custom Color</span>
                      <input
                        type="color"
                        value={customBgColor}
                        onChange={(e) => handleSurfaceChange('custom', e.target.value)}
                      />
                    </div>
                  )}

                  <div className="my-2.5 border-t border-slate-100 dark:border-slate-800" />
                  <p className="text-xs font-semibold text-slate-500">Export & Print</p>
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        downloadBoardImage('png');
                        setShowBoardMenu(false);
                      }}
                      className="flex-1 rounded-md border border-slate-200 py-1.5 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      PNG
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        downloadBoardImage('jpg');
                        setShowBoardMenu(false);
                      }}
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

                  {isInstructor && (
                    <>
                      <div className="my-2.5 border-t border-slate-100 dark:border-slate-800" />
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-slate-500">History & Templates</p>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={handleSaveSnapshot}
                            className="text-[11px] font-medium text-blue-600 hover:underline"
                          >
                            + Snapshot
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveTemplate}
                            className="text-[11px] font-medium text-slate-600 hover:underline dark:text-slate-300"
                          >
                            + Template
                          </button>
                        </div>
                      </div>
                      {snapshots.length > 0 && (
                        <div className="mt-2 max-h-28 space-y-1 overflow-y-auto">
                          {snapshots.slice(0, 6).map((sn) => (
                            <div
                              key={sn.id}
                              className="flex items-center justify-between rounded bg-slate-50 px-2 py-1 text-[11px] dark:bg-slate-800"
                            >
                              <span className="truncate">{sn.label}</span>
                              <button
                                type="button"
                                onClick={() => handleRestoreSnapshot(sn.id)}
                                className="inline-flex items-center gap-0.5 font-medium text-blue-600"
                              >
                                <History className="h-3 w-3" /> Restore
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      {templates.length > 0 && (
                        <p className="mt-2 text-[10px] text-slate-400">
                          {templates.length} saved board template(s)
                        </p>
                      )}
                    </>
                  )}

                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setShowBoardMenu(false);
                        onExit();
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      <ArrowLeft className="h-3 w-3" /> Exit Studio
                    </button>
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
        </div>

        {/* Right: Offline Smart Board / Online Meet, Record, Permissions, Rail Toggle */}
        <div className="flex items-center gap-1.5">
          {isOfflineSmartBoard ? (
            <div className="flex items-center gap-1.5">
              <div
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200"
                title={
                  classroom.roomLocation
                    ? `Offline Campus Smart Board · ${classroom.roomLocation}`
                    : 'Offline Campus Smart Board Mode'
                }
              >
                <Monitor className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Offline Smart Board</span>
                {classroom.roomLocation && (
                  <span className="hidden max-w-36 truncate border-l border-indigo-300 pl-1.5 font-normal md:inline dark:border-indigo-700">
                    {classroom.roomLocation}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={toggleSmartBoardFullscreen}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
                title={isFullscreen ? 'Exit Smart Board Fullscreen' : 'Open Smart Board Fullscreen for Projector / Smart Display'}
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Exit Fullscreen</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Smart Board Fullscreen</span>
                  </>
                )}
              </button>
            </div>
          ) : (
            /* Prominent Google Meet Button right in Studio Top Bar for Online Classes */
            <div className="relative flex items-center gap-1">
              {classroom.meetUri ? (
                <a
                  href={classroom.meetUri}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
                  title="Open Google Meet Online Class"
                >
                  <Video className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Join Google Meet</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : isInstructor ? (
                <button
                  type="button"
                  onClick={handleCreateMeet}
                  disabled={meetCreating}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  title="Generate Live Google Meet Link for this Online Class"
                >
                  <Video className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {meetCreating ? 'Creating Meet...' : 'Start Google Meet'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowMeetPopover((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <Video className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Meet</span>
                </button>
              )}
              {classroom.meetUri && (
                <button
                  type="button"
                  onClick={() => setShowMeetPopover((v) => !v)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                  title="Google Meet Link Options"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              )}
              {showMeetPopover && (
                <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <h4 className="text-xs font-semibold">Google Meet Video Session</h4>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Google Meet opens in a dedicated tab alongside this EDU by DeenJourney whiteboard.
                  </p>
                  {classroom.meetUri ? (
                    <div className="mt-3 space-y-2">
                      <a
                        href={classroom.meetUri}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Join Google Meet
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(classroom.meetUri).catch(() => {});
                          showToast('Google Meet link copied!');
                          setShowMeetPopover(false);
                        }}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy Meet Link
                      </button>
                      <p className="truncate font-mono text-[10px] text-slate-400">
                        {classroom.meetUri}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-slate-500">
                      The teacher has not attached a Meet link yet.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {isInstructor && (
            <button
              type="button"
              onClick={toggleRecording}
              disabled={savingRecording}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                isRecording
                  ? 'border-rose-600 bg-rose-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
              title="Record whiteboard + voice audio to Drive / Archive"
            >
              <span
                className={`h-2 w-2 rounded-full ${isRecording ? 'animate-pulse bg-white' : 'bg-rose-600'}`}
              />
              {savingRecording
                ? 'Saving...'
                : isRecording
                ? `${Math.floor(recordSeconds / 60)}:${String(recordSeconds % 60).padStart(2, '0')}`
                : 'Rec'}
            </button>
          )}

          {isInstructor && (
            <button
              type="button"
              onClick={() =>
                sendWs({ type: 'board:permissions', allowStudentDrawing: !allowStudentDrawing })
              }
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              title={
                allowStudentDrawing
                  ? 'Students can draw (click to lock board)'
                  : 'Board locked (click to allow student drawing)'
              }
            >
              {allowStudentDrawing ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5 text-amber-600" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setRailOpen(true);
              setRailTab('resources');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
              railOpen && railTab === 'resources'
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
            title={
              isInstructor
                ? 'Upload & Share Learning Resources'
                : 'View Classroom Learning Resources'
            }
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Resources</span>
            {resourceCount > 0 && (
              <span
                className={`rounded px-1 font-mono text-[10px] ${
                  railOpen && railTab === 'resources'
                    ? 'bg-white/20 text-white'
                    : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                }`}
              >
                {resourceCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setRailOpen((v) => !v)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            title="Toggle side panel"
          >
            {railOpen ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* Left Vertical Drawing Dock */}
        <div className="flex w-14 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-slate-200 bg-white py-2 no-print dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              { id: 'select', icon: MousePointer2, label: 'Select / Resize / Move' },
              { id: 'pan', icon: Hand, label: 'Pan Board (or Space+Drag)' },
              { id: 'lasso', icon: SquareDot, label: 'Lasso Select' },
              { id: 'pen', icon: Pen, label: 'Pen' },
              { id: 'pencil', icon: Pencil, label: 'Pencil' },
              { id: 'marker', icon: Wand2, label: 'Marker' },
              { id: 'chalk', icon: Sparkles, label: 'Chalk' },
              { id: 'highlighter', icon: Highlighter, label: 'Highlighter' },
              { id: 'text', icon: TypeIcon, label: 'Text Tool' },
              { id: 'sticky', icon: StickyNote, label: 'Sticky Note' },
              { id: 'laser', icon: Sparkles, label: 'Laser Pointer' },
              { id: 'eraser', icon: Eraser, label: 'Object Eraser' },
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

          {/* Shapes Popover Trigger */}
          <button
            type="button"
            onClick={() => {
              setShowShapesMenu((v) => !v);
              setShowMathDrawer(false);
            }}
            title="Shapes (Circle, Square, Triangle, Polygon, Star, Arrow, Curve)"
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
              showShapesMenu
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Shapes className="h-4 w-4" />
          </button>

          {/* Math & Geometry Instruments Trigger */}
          <button
            type="button"
            onClick={() => {
              setShowMathDrawer((v) => !v);
              setShowShapesMenu(false);
            }}
            title="Math Tools (Ruler, Protractor, Compass, Set Square, Graph Plotter, 3D Shapes)"
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
              showMathDrawer
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Ruler className="h-4 w-4" />
          </button>

          {/* Image Insertion */}
          <label
            title="Insert Image on Board"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ImageIcon className="h-4 w-4" />
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleInsertImageFile(e.target.files?.[0])}
            />
          </label>

          <div className="my-1 h-px w-8 bg-slate-200 dark:bg-slate-700" />

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Undo"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          {isInstructor && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              title="Clear Page"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Shapes Floating Drawer */}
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
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
              <span>Auto-Snap Freehand</span>
              <input
                type="checkbox"
                checked={smartShapeEnabled}
                onChange={(e) => setSmartShapeEnabled(e.target.checked)}
              />
            </div>
          </div>
        )}

        {/* Math Tools & Geometry Instruments Floating Drawer */}
        {showMathDrawer && (
          <div className="absolute top-3 left-16 z-40 max-h-[82vh] w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl no-print dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Mathematics & Geometry Tools</span>
              <button type="button" onClick={() => setShowMathDrawer(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>

            {/* Interactive Instruments */}
            <div className="mt-3 space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                On-Canvas Instruments
              </p>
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

            {/* 3D Shapes */}
            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Insert 3D Solids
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

            {/* Math Symbol Pad */}
            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Math Symbols Pad (Click to place)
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

        {/* Center Canvas Stage */}
        <div className="relative flex flex-1 flex-col overflow-hidden">
          {/* Compact Style Bar (Colors, Fill, Stroke Width, Opacity, Pages) */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 text-xs no-print dark:border-slate-800 dark:bg-slate-900">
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
                  title="Custom stroke color"
                  className="h-5 w-6 cursor-pointer rounded border border-slate-300"
                />
              </div>

              <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" />

              <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                Size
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
                  value={fillColor === 'transparent' ? '#ffffff' : fillColor}
                  onChange={(e) => setFillColor(e.target.value)}
                  className="h-5 w-6 cursor-pointer rounded border border-slate-300"
                />
                {fillColor !== 'transparent' && (
                  <button
                    type="button"
                    onClick={() => setFillColor('transparent')}
                    className="text-[10px] text-slate-400 hover:text-slate-700"
                  >
                    none
                  </button>
                )}
              </label>

              <button
                type="button"
                onClick={() => setSnapToGrid((v) => !v)}
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
                  snapToGrid
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
                title="Magnetic Grid Snap"
              >
                <Grid className="h-3 w-3" /> Snap
              </button>
            </div>

            {/* Multi-Page Switcher */}
            <div className="flex items-center gap-1">
              {pages.map((pg, idx) => (
                <button
                  key={pg.id}
                  type="button"
                  onClick={() => {
                    setActivePageIndex(idx);
                    sendWs({ type: 'board:page_switch', pageIndex: idx });
                  }}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                    idx === activePageIndex
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300'
                  }`}
                >
                  P{idx + 1}
                </button>
              ))}
              {isInstructor && (
                <button
                  type="button"
                  onClick={() => sendWs({ type: 'board:page_add' })}
                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700"
                  title="Add Board Page"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Live Smart Canvas */}
          <div className="relative flex-1 overflow-hidden">
            <SmartCanvas
              ref={canvasRef}
              elements={elements}
              surface={surface}
              customBgColor={customBgColor}
              activeTool={activeTool}
              color={color}
              fillColor={fillColor}
              strokeWidth={strokeWidth}
              opacity={opacity}
              smartShapeEnabled={smartShapeEnabled}
              snapToGrid={snapToGrid}
              canDraw={canDraw}
              currentUid={user.id}
              remoteCursors={remoteCursors}
              laserTrails={laserTrails}
              geometryTools={geometryTools}
              onGeometryToolsChange={setGeometryTools}
              selectedId={selectedId}
              onSelectElement={setSelectedId}
              onAddElement={handleAddElement}
              onUpdateElement={handleUpdateElement}
              onDeleteElement={handleDeleteElement}
              onCursorMove={(pt: Point) => sendWs({ type: 'cursor:move', x: pt.x, y: pt.y })}
              onLaserPoint={(pt: Point) => sendWs({ type: 'laser:point', x: pt.x, y: pt.y, color: '#DC2626' })}
              onPermissionBlocked={() => showToast('Teacher has locked student drawing.')}
            />

            {/* Shape Dimension & Color Inspector when a geometric shape is selected */}
            {selectedElement && selectedMeasurements && (
              <div className="absolute top-3 right-3 z-30 w-60 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur no-print dark:border-slate-700 dark:bg-slate-900/95">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">{selectedMeasurements.shapeName}</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteElement(selectedElement.id)}
                    className="text-rose-600 hover:underline text-[11px]"
                  >
                    Delete
                  </button>
                </div>
                <div className="mt-2 space-y-1 text-[11px]">
                  {selectedMeasurements.metrics.map((m) => (
                    <div key={m.label} className="flex justify-between">
                      <span className="text-slate-500">{m.label}</span>
                      <span className="font-mono font-medium tabular-nums">{m.value}</span>
                    </div>
                  ))}
                </div>
                {selectedElement.type === 'circle' && (
                  <div className="mt-2.5 border-t border-slate-100 pt-2 text-[11px] dark:border-slate-800">
                    <label className="flex justify-between">
                      <span>Adjust Radius</span>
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

            {/* Smart Shape Undo Toast */}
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
        </div>

        {/* Right Collapsible Rail: AI Studio | Resources | Live Chat | Attendance */}
        {railOpen && (
          <aside className="flex w-80 shrink-0 flex-col border-l border-slate-200 bg-white sm:w-96 no-print dark:border-slate-800 dark:bg-slate-900">
            <div className="grid grid-cols-4 border-b border-slate-200 text-[11px] font-medium dark:border-slate-800">
              {(
                [
                  { id: 'ai', label: 'AI Studio', icon: Sparkles },
                  {
                    id: 'resources',
                    label: resourceCount > 0 ? `Files (${resourceCount})` : 'Resources',
                    icon: FolderOpen,
                  },
                  { id: 'chat', label: `Chat (${messages.length})`, icon: MessageSquare },
                  { id: 'attendance', label: `Roll (${attendance.length})`, icon: Users },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRailTab(t.id)}
                    className={`flex items-center justify-center gap-1 border-b-2 px-1 py-2.5 whitespace-nowrap ${
                      railTab === t.id
                        ? 'border-blue-600 text-blue-700 dark:text-blue-400'
                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* LEARNING RESOURCES TAB */}
            {railTab === 'resources' && (
              <ClassroomResourcesPanel
                variant="studio"
                classroomId={classroom.id}
                classroomTitle={classroom.title}
                canManage={isInstructor}
                refreshSignal={resourceRefreshSignal}
                onCountChange={setResourceCount}
                onInsertToBoard={
                  isInstructor
                    ? (noteTitle, lines) => insertAiNoteOnBoard(noteTitle, lines, 'assistant')
                    : undefined
                }
              />
            )}

            {/* AI TAB */}
            {railTab === 'ai' && (
              <div className="flex flex-1 flex-col overflow-hidden">
                <div className="grid grid-cols-2 border-b border-slate-100 p-2 text-xs dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setAiSubTab('solver')}
                    className={`rounded-md py-1.5 font-semibold ${
                      aiSubTab === 'solver'
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Math Solver
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiSubTab('assistant')}
                    className={`rounded-md py-1.5 font-semibold ${
                      aiSubTab === 'assistant'
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Teaching Assistant
                  </button>
                </div>

                {aiSubTab === 'solver' ? (
                  <div className="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
                    <button
                      type="button"
                      onClick={handleSolveProblem}
                      disabled={aiSolving}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      <Calculator className="h-4 w-4" />
                      {aiSolving ? 'Recognizing & Solving...' : 'SOLVE PROBLEM ON BOARD'}
                    </button>

                    {!aiAnalysis ? (
                      <p className="rounded-lg bg-slate-50 p-3 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        Write or type any math equation, word problem, or geometry question on the
                        board, then click <strong>SOLVE PROBLEM</strong> to recognize handwriting and
                        generate step-by-step solutions.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-slate-600 dark:text-slate-400">{aiAnalysis.summary}</p>

                        {aiAnalysis.mistakes.length > 0 && (
                          <div className="space-y-2">
                            <p className="font-semibold text-rose-700 dark:text-rose-400">
                              Mistakes Detected & Corrections
                            </p>
                            {aiAnalysis.mistakes.map((m, idx) => (
                              <div
                                key={idx}
                                className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 dark:border-rose-900/50 dark:bg-rose-950/30"
                              >
                                <p className="font-semibold text-rose-800 dark:text-rose-300">
                                  {m.original} → {m.correction}
                                </p>
                                <p className="mt-1 text-slate-700 dark:text-slate-300">
                                  {m.explanation}
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    insertAiNoteOnBoard(
                                      `CORRECTION: ${m.correction}`,
                                      [m.explanation],
                                      'correction'
                                    )
                                  }
                                  className="mt-1.5 text-[11px] font-semibold text-rose-700 hover:underline dark:text-rose-400"
                                >
                                  Place Correction on Board
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {aiAnalysis.equations.map((eq, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800"
                          >
                            <p className="font-mono font-semibold text-slate-900 dark:text-white">
                              {eq.detected}
                            </p>
                            <p className="mt-1 font-semibold text-emerald-700 dark:text-emerald-400">
                              Answer: {eq.answer}
                            </p>
                            <ol className="mt-2 list-decimal space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                              {eq.steps.map((st, si) => (
                                <li key={si}>{st}</li>
                              ))}
                            </ol>
                            {eq.conceptExplanation && (
                              <p className="mt-2 border-t border-slate-200 pt-2 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-400">
                                {eq.conceptExplanation}
                              </p>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                insertAiNoteOnBoard(
                                  `${eq.detected} = ${eq.answer}`,
                                  eq.steps,
                                  'math'
                                )
                              }
                              className="mt-2.5 w-full rounded-md bg-slate-900 py-1.5 font-medium text-white hover:bg-slate-800 dark:bg-blue-600"
                            >
                              Insert Solution on Board
                            </button>

                            {/* AI Math Follow-up Actions */}
                            <div className="mt-3 border-t border-slate-200 pt-2.5 dark:border-slate-700">
                              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                Follow-up AI Actions
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {[
                                  { id: 'simple_english', label: 'Simple English' },
                                  { id: 'hindi', label: 'Explain in Hindi' },
                                  { id: 'another_method', label: 'Another Method' },
                                  { id: 'similar_questions', label: 'Similar Qs' },
                                  { id: 'hint', label: 'Give Hints' },
                                  { id: 'practice_questions', label: 'Practice Set' },
                                ].map((act) => (
                                  <button
                                    key={act.id}
                                    type="button"
                                    disabled={followupLoading}
                                    onClick={() => handleMathFollowup(act.id, eq.detected, eq.answer)}
                                    className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                                  >
                                    {act.label}
                                  </button>
                                ))}
                              </div>
                              <div className="mt-2 flex gap-1">
                                <input
                                  type="text"
                                  value={studentAttemptInput}
                                  onChange={(e) => setStudentAttemptInput(e.target.value)}
                                  placeholder="Student answer to check..."
                                  className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-600 dark:bg-slate-900"
                                />
                                <button
                                  type="button"
                                  disabled={followupLoading}
                                  onClick={() =>
                                    handleMathFollowup('check_answer', eq.detected, eq.answer)
                                  }
                                  className="rounded bg-slate-800 px-2 py-1 text-[11px] font-medium text-white dark:bg-blue-600"
                                >
                                  Check
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}

                        {followupLoading && (
                          <p className="text-center text-slate-500">Generating follow-up...</p>
                        )}
                        {followupOutput && (
                          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/50 dark:bg-blue-950/30">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold capitalize text-blue-800 dark:text-blue-300">
                                {followupOutput.title}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  insertAiNoteOnBoard(
                                    followupOutput.title.toUpperCase(),
                                    followupOutput.content.split('\n').filter(Boolean).slice(0, 8),
                                    'assistant'
                                  )
                                }
                                className="text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
                              >
                                Insert on Board
                              </button>
                            </div>
                            <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-slate-800 dark:text-slate-200">
                              {followupOutput.content}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={teachSubject}
                        onChange={(e) => setTeachSubject(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                      >
                        {['Mathematics', 'Science', 'Social Science', 'English', 'Hindi', 'Physics', 'Chemistry', 'Biology'].map(
                          (s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          )
                        )}
                      </select>
                      <select
                        value={teachLang}
                        onChange={(e) => setTeachLang(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                      >
                        {['Hindi', 'English', 'Urdu', 'Tamil', 'Spanish', 'French'].map((l) => (
                          <option key={l} value={l}>
                            Translate: {l}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="text"
                      value={teachTopic}
                      onChange={(e) => setTeachTopic(e.target.value)}
                      placeholder="Optional topic focus (e.g. Photosynthesis cycle)"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { id: 'explain_board', label: 'Explain Board' },
                        { id: 'diagram', label: 'Draw Diagram' },
                        { id: 'handwriting_to_text', label: 'Handwriting → Text' },
                        { id: 'lesson_plan', label: 'Lesson Plan' },
                        { id: 'quiz', label: 'Create Quiz' },
                        { id: 'mcqs', label: 'Generate MCQs' },
                        { id: 'question_paper', label: 'Question Paper' },
                        { id: 'notes', label: 'Study Notes' },
                        { id: 'summarize', label: 'Summarize' },
                        { id: 'translate', label: `Translate (${teachLang})` },
                        { id: 'examples', label: 'Real-Life Examples' },
                      ].map((act) => (
                        <button
                          key={act.id}
                          type="button"
                          disabled={teachLoading}
                          onClick={() => handleTeachAssist(act.id)}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-left font-medium text-slate-700 hover:border-blue-500 hover:bg-blue-50/40 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          {act.label}
                        </button>
                      ))}
                    </div>

                    {teachLoading && (
                      <p className="py-4 text-center text-slate-500">AI Assistant thinking...</p>
                    )}

                    {teachOutput && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold capitalize">{teachOutput.title}</span>
                          {teachOutput.diagram ? (
                            <button
                              type="button"
                              onClick={() => insertAiDiagramOnBoard(teachOutput.diagram!)}
                              className="rounded bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white"
                            >
                              Draw on Board
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                insertAiNoteOnBoard(
                                  teachOutput.title.toUpperCase(),
                                  teachOutput.content.split('\n').filter(Boolean).slice(0, 9),
                                  'assistant'
                                )
                              }
                              className="text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                            >
                              Insert on Board
                            </button>
                          )}
                        </div>
                        <p className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-300">
                          {teachOutput.content}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* CHAT TAB */}
            {railTab === 'chat' && (
              <div className="flex flex-1 flex-col overflow-hidden">
                {isInstructor && (
                  <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 text-[11px] dark:border-slate-800">
                    <span className="text-slate-500">Student Chat Moderation</span>
                    <button
                      type="button"
                      onClick={() =>
                        sendWs({ type: 'board:permissions', chatRestricted: !chatRestricted })
                      }
                      className={`font-semibold ${
                        chatRestricted ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {chatRestricted ? 'Muted (Click to Enable)' : 'Open (Click to Mute)'}
                    </button>
                  </div>
                )}
                <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
                  {messages.length === 0 ? (
                    <p className="py-8 text-center text-slate-400">
                      No messages yet. Ask a question or share a file below.
                    </p>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-lg border p-2.5 ${
                          m.isQuestion
                            ? 'border-blue-200 bg-blue-50/50 dark:border-blue-900/50 dark:bg-blue-950/30'
                            : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {m.senderName}{' '}
                            {m.role !== 'student' && (
                              <span className="text-[10px] text-blue-600">({m.role})</span>
                            )}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {m.isQuestion && !m.isAnswered && isInstructor && (
                              <button
                                type="button"
                                onClick={() => sendWs({ type: 'chat:mark_answered', messageId: m.id })}
                                className="text-[10px] font-medium text-emerald-700 hover:underline"
                              >
                                Mark Answered
                              </button>
                            )}
                            {isInstructor && (
                              <button
                                type="button"
                                onClick={() => sendWs({ type: 'chat:delete', messageId: m.id })}
                                className="text-slate-400 hover:text-rose-600"
                                title="Delete message"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        {m.text && <p className="mt-1 text-slate-700 dark:text-slate-300">{m.text}</p>}
                        {m.attachmentUrl && (
                          <a
                            href={m.attachmentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1.5 inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400"
                          >
                            <Paperclip className="h-3 w-3" />
                            {m.attachmentName || 'View attachment'}
                          </a>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={handleSendChat}
                  className="border-t border-slate-200 p-2.5 dark:border-slate-800"
                >
                  {chatFileName && (
                    <div className="mb-1.5 flex items-center justify-between rounded bg-blue-50 px-2 py-1 text-[11px] text-blue-800">
                      <span className="truncate">{chatFileName}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setChatFileUrl('');
                          setChatFileName('');
                        }}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-1.5">
                    <label className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700">
                      <Paperclip className="h-3.5 w-3.5" />
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => handleChatFileUpload(e.target.files?.[0])}
                      />
                    </label>
                    <input
                      type="text"
                      disabled={!isInstructor && chatRestricted}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={
                        !isInstructor && chatRestricted
                          ? 'Chat restricted by teacher'
                          : 'Message classroom...'
                      }
                      className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="submit"
                      disabled={!isInstructor && chatRestricted}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white disabled:opacity-40 dark:bg-blue-600"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-500">
                    <input
                      type="checkbox"
                      checked={chatIsQuestion}
                      onChange={(e) => setChatIsQuestion(e.target.checked)}
                    />
                    Tag as Question for Teacher
                  </label>
                </form>
              </div>
            )}

            {/* ATTENDANCE TAB */}
            {railTab === 'attendance' && (() => {
              const staffOnline = participants.filter((p) => p.role !== 'student');
              const studentAttendance = attendance.filter((a) => !a.role || a.role === 'student');
              const roleLabel = (r: string) =>
                r === 'founder' ? 'Founder' : r === 'institute' ? 'Institute Admin' : r === 'teacher' ? 'Teacher' : r;
              return (
                <div className="flex flex-1 flex-col overflow-hidden p-3 text-xs">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-semibold">Student Attendance Roll</span>
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsvFile(
                          `${classroom.roomCode}-student-attendance.csv`,
                          ['Student Name', 'Email', 'Role', 'Status', 'Duration (min)'],
                          studentAttendance.map((a) => [
                            a.participantName,
                            a.participantEmail,
                            'student',
                            a.status,
                            Math.round(a.durationSeconds / 60),
                          ])
                        )
                      }
                      className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <Download className="h-3 w-3" /> CSV
                    </button>
                  </div>
                  <div className="flex-1 space-y-2 overflow-y-auto">
                    {staffOnline.length > 0 && (
                      <div className="mb-2 space-y-1.5 border-b border-slate-200 pb-2 dark:border-slate-800">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Instructors &amp; Hosts Online
                        </p>
                        {staffOnline.map((p) => (
                          <div
                            key={p.uid}
                            className="flex items-center justify-between rounded-lg border border-blue-200/70 bg-blue-50/50 px-2.5 py-1.5 dark:border-blue-900/50 dark:bg-blue-950/30"
                          >
                            <p className="truncate font-medium text-slate-800 dark:text-slate-100">{p.name}</p>
                            <span className="shrink-0 rounded bg-blue-600/10 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-400/15 dark:text-blue-300">
                              {roleLabel(p.role)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {studentAttendance.length === 0 ? (
                      <p className="py-4 text-center text-[11px] text-slate-400">
                        No students recorded in this session yet.
                      </p>
                    ) : (
                      studentAttendance.map((a) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 dark:border-slate-800"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium">{a.participantName}</p>
                            <p className="text-[10px] text-slate-500">
                              {a.isOnline ? 'Online' : 'Left'} · {Math.max(1, Math.round(a.durationSeconds / 60))}m
                            </p>
                          </div>
                          <span className="font-mono text-[10px] uppercase text-slate-600 dark:text-slate-300">
                            {a.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })()}
          </aside>
        )}
      </div>

      {/* AI Homework Teacher Review & Publish Modal */}
      {hwDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FilePlus2 className="h-5 w-5 text-blue-600" />
                <h3 className="text-base font-semibold">Review AI-Generated Homework</h3>
              </div>
              <button type="button" onClick={() => setHwDraft(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Edit the drafted title or questions before approving and publishing to enrolled students.
            </p>
            <form onSubmit={handlePublishAiHomework} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium">Title</label>
                <input
                  type="text"
                  required
                  value={hwDraft.title}
                  onChange={(e) => setHwDraft({ ...hwDraft, title: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Instructions</label>
                <textarea
                  rows={2}
                  value={hwDraft.description}
                  onChange={(e) => setHwDraft({ ...hwDraft, description: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Questions (one per line)</label>
                <textarea
                  rows={6}
                  value={hwDraft.questions.join('\n')}
                  onChange={(e) =>
                    setHwDraft({ ...hwDraft, questions: e.target.value.split('\n') })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setHwDraft(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700"
                >
                  Discard
                </button>
                <button
                  type="submit"
                  disabled={hwSaving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {hwSaving ? 'Publishing...' : 'Approve & Publish Homework'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmClear}
        title="Clear Current Board Page?"
        message="This removes all strokes and shapes on the active page for all connected participants."
        confirmLabel="Clear Page"
        danger
        onConfirm={() => {
          sendWs({ type: 'board:clear', pageIndex: activePageIndex });
          setPages((prev) =>
            prev.map((pg, idx) => (idx === activePageIndex ? { ...pg, elements: [] } : pg))
          );
          setConfirmClear(false);
        }}
        onCancel={() => setConfirmClear(false)}
      />

      {showTimeMachine && (
        <TimeMachineModal
          classroomId={classroom.id}
          classroomTitle={classroom.title}
          initialSurface={surface}
          initialCustomBgColor={customBgColor}
          currentUid={user.id}
          isInstructor={isInstructor}
          onRestoreBoard={(restoredPages, restoredSurface, restoredBg) => {
            setPages(restoredPages);
            setActivePageIndex(0);
            setSurface(restoredSurface);
            setCustomBgColor(restoredBg);
            sendWs({
              type: 'board:restore',
              pages: restoredPages,
              activePageIndex: 0,
              surface: restoredSurface,
              customBgColor: restoredBg,
            });
            showToast('Board restored from Time Machine and synced to classroom.');
          }}
          onClose={() => setShowTimeMachine(false)}
        />
      )}

      {showDrawToAnim && (
        <DrawToAnimationModal
          classroomId={classroom.id}
          subject={classroom.subject}
          isInstructor={isInstructor}
          getBoardSnapshot={() => canvasRef.current?.exportPngDataUrl()}
          onClose={() => setShowDrawToAnim(false)}
        />
      )}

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
                  authorUid: user.id,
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
                showToast('Science Lab snapshot added to live classroom board!');
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
