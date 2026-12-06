export type BoardSurface =
  | 'whiteboard'
  | 'blackboard-green'
  | 'blackboard-slate'
  | 'graph'
  | 'dots'
  | 'ruled'
  | 'custom';

export type DrawingTool =
  | 'select'
  | 'pen'
  | 'chalk'
  | 'highlighter'
  | 'eraser'
  | 'line'
  | 'arrow'
  | 'circle'
  | 'rect'
  | 'triangle'
  | 'axes'
  | 'text'
  | 'laser';

export interface Point {
  x: number;
  y: number;
}

export interface BaseElement {
  id: string;
  authorUid: string;
  authorName: string;
  color: string;
  strokeWidth: number;
  opacity?: number;
}

export interface FreehandElement extends BaseElement {
  type: 'freehand';
  brush: 'pen' | 'chalk' | 'highlighter';
  points: Point[];
}

export interface CircleElement extends BaseElement {
  type: 'circle';
  cx: number;
  cy: number;
  r: number;
  brush?: 'pen' | 'chalk';
}

export interface EllipseElement extends BaseElement {
  type: 'ellipse';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  brush?: 'pen' | 'chalk';
}

export interface RectElement extends BaseElement {
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  brush?: 'pen' | 'chalk';
}

export interface TriangleElement extends BaseElement {
  type: 'triangle';
  points: [Point, Point, Point];
  brush?: 'pen' | 'chalk';
}

export interface LineElement extends BaseElement {
  type: 'line' | 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  brush?: 'pen' | 'chalk';
}

export interface AxesElement extends BaseElement {
  type: 'axes';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextElement extends BaseElement {
  type: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number;
}

export interface AiNoteElement extends BaseElement {
  type: 'ai_note';
  x: number;
  y: number;
  width: number;
  noteKind: 'solution' | 'correction';
  title: string;
  body: string;
}

export type BoardElement =
  | FreehandElement
  | CircleElement
  | EllipseElement
  | RectElement
  | TriangleElement
  | LineElement
  | AxesElement
  | TextElement
  | AiNoteElement;

export interface BoardPage {
  id: string;
  name: string;
  surface: BoardSurface;
  customBgColor?: string;
  elements: BoardElement[];
}

export interface Classroom {
  id: string;
  roomCode: string;
  title: string;
  subject: string;
  ownerUid: string;
  hostName: string;
  meetUri: string;
  meetSpaceName: string;
  defaultSurface: BoardSurface;
  allowStudentDrawing: boolean;
  lateThresholdMinutes: number;
  status: 'active' | 'ended';
  startedAt: string;
  createdAt: string;
  updatedAt: string;
  activeParticipants?: number;
}

export interface ParticipantPresence {
  uid: string;
  name: string;
  email: string;
  photoUrl?: string;
  role: 'teacher' | 'student';
  color: string;
  cursorX: number | null;
  cursorY: number | null;
  isLaser?: boolean;
  joinedAt: string;
  status: 'present' | 'late';
}

export interface AttendanceEntry {
  id: string;
  classId: string;
  classTitle: string;
  roomCode: string;
  participantUid: string;
  participantName: string;
  participantEmail: string;
  role: 'teacher' | 'student';
  status: 'present' | 'late' | 'left_early';
  joinedAt: string;
  leftAt: string | null;
  durationSeconds: number;
  isOnline?: boolean;
}

export interface ChatMessage {
  id: string;
  classId: string;
  senderUid: string;
  senderName: string;
  role: 'teacher' | 'student';
  text: string;
  isQuestion: boolean;
  isAnswered: boolean;
  createdAt: string;
}

export interface RecordingItem {
  id: string;
  classId: string;
  classTitle: string;
  ownerUid: string;
  recordedByName: string;
  title: string;
  durationSeconds: number;
  fileSizeBytes: number;
  driveFileId: string;
  webViewLink: string;
  storageProvider: 'google-drive' | 'cloud-local';
  thumbnailDataUrl: string;
  createdAt: string;
}

export interface SolvedEquation {
  detectedExpression: string;
  finalAnswer: string;
  steps: string[];
  topic: string;
}

export interface BoardMistake {
  originalText: string;
  issueType: 'math_error' | 'factual_error' | 'formula_error' | 'spelling_or_notation';
  explanation: string;
  correction: string;
}

export interface AiBoardAnalysis {
  equations: SolvedEquation[];
  mistakes: BoardMistake[];
  summary: string;
  analyzedAt: string;
}

export interface UserSession {
  uid: string;
  name: string;
  email: string;
  photoUrl: string;
  role: 'teacher' | 'student';
  isGoogleSignedIn: boolean;
}
