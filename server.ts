import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  db,
  RECORDINGS_DIR,
  UPLOADS_DIR,
  APPROVAL_DOCS_DIR,
  createNotification,
  generateUniqueParentKey,
  generateUniqueTrackingId,
  recordTimelineEvent,
  logApprovalTransition,
  invalidateUserIdCards,
  writeAuditLog,
} from './server/database';
import {
  hashPassword,
  verifyPassword,
  verifyEnvFounderPasscode,
  signSessionToken,
  verifySessionToken,
  isAccountActive,
  optionalAuth,
  requireAuth,
  requireRole,
  createRateLimiter,
  signMediaToken,
  verifyMediaToken,
  resolveSafeFilePath,
  sanitizeHttpUrl,
  type AuthedRequest,
} from './server/auth';
import { aiRouter } from './server/aiRoutes';
import { eduRouter } from './server/eduBrainRoutes';
import { pptRouter } from './server/pptRoutes';
import { suiteRouter } from './server/suiteRoutes';
import { governanceRouter } from './server/governanceRoutes';
import { hiringRouter } from './server/hiringRoutes';
import {
  cmsAndScholarshipRouter,
  getStoredTrialDemoSlots,
} from './server/cmsAndScholarshipRoutes';
import {
  billingCredentialsRouter,
  ensureInstituteWelcomeCredentials,
  evaluateOfficialIdCardStatus,
  serializeIdCard,
} from './server/billingCredentialsRoutes';
import { ensureDemoTestingDataset } from './server/seedDemo';
import {
  enforceRoleDataFilter,
  filterNotificationsByRole,
} from './server/roleDataFilter';
import type { UserRole } from './src/types';

ensureDemoTestingDataset();

// Role Integrity: Attendance roll strictly tracks students only — purge any legacy Founder/staff rows
try {
  db.prepare(
    `DELETE FROM attendance_records
     WHERE role != 'student'
        OR participant_uid IN (SELECT id FROM users WHERE role != 'student')`
  ).run();
} catch {
  // ignore if table is not yet initialized
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[crypto.randomInt(0, chars.length)];
  return code;
}

function slugify(str: string): string {
  return (
    str
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || `form-${crypto.randomBytes(3).toString('hex')}`
  );
}

const CURSOR_PALETTE = [
  '#1D4ED8',
  '#047857',
  '#B45309',
  '#BE123C',
  '#0369A1',
  '#4338CA',
  '#0F766E',
];
function colorForUid(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) hash = (hash * 31 + uid.charCodeAt(i)) | 0;
  return CURSOR_PALETTE[Math.abs(hash) % CURSOR_PALETTE.length];
}

interface BoardPageData {
  id: string;
  title: string;
  elements: any[];
}
interface RoomBoardState {
  pages: BoardPageData[];
  activePageIndex: number;
  surface: string;
  customBgColor: string;
  allowStudentDrawing: boolean;
  chatRestricted: boolean;
}
interface ConnectedClient {
  ws: WebSocket;
  classroomId: string;
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  color: string;
  joinedAt: number;
  attendanceId: string;
  baseDurationSeconds: number;
}

const roomClients = new Map<string, Set<ConnectedClient>>();
const roomBoardCache = new Map<string, RoomBoardState>();

function getClassroomRow(id: string): any | undefined {
  return db.prepare('SELECT * FROM classrooms WHERE id = ?').get(id);
}

/**
 * Single source of truth for "may this signed-in user enter / read this classroom?".
 * Used by REST routes and the WebSocket join so the rules cannot drift apart.
 */
function canAccessClassroom(
  u: { uid: string; role: UserRole; instituteId: string | null; studentUid?: string },
  cls: any
): boolean {
  if (!cls) return false;
  if (u.role === 'founder') return true;
  if (u.role === 'parent' || u.role === 'fee_admin') return false; // parents & fee-only admins never enter live classrooms
  if (cls.owner_uid === u.uid) return true;
  const sameInstitute = Boolean(u.instituteId && cls.institute_id && cls.institute_id === u.instituteId);
  if (u.role === 'institute' || u.role === 'teacher') return sameInstitute;
  if (u.role === 'student') {
    if (sameInstitute) return true;
    return Boolean(
      db
        .prepare('SELECT 1 FROM classroom_enrollments WHERE classroom_id = ? AND student_uid = ?')
        .get(cls.id, u.uid)
    );
  }
  return false;
}

function isInstructorRole(role: UserRole) {
  return role === 'teacher' || role === 'founder' || role === 'institute';
}

function serializeClassroom(row: any) {
  const activeSet = roomClients.get(row.id);
  const uniqueUids = new Set<string>();
  activeSet?.forEach((c) => uniqueUids.add(c.uid));
  return {
    id: row.id,
    roomCode: row.room_code,
    title: row.title,
    subject: row.subject,
    ownerUid: row.owner_uid,
    hostName: row.host_name,
    instituteId: row.institute_id || null,
    classMode: row.class_mode === 'offline' ? 'offline' : 'online',
    roomLocation: row.room_location || '',
    batchTiming: row.batch_timing || '',
    smartBoardMode: row.smart_board_mode !== undefined ? Boolean(row.smart_board_mode) : true,
    scheduledAt: row.scheduled_at ? Number(row.scheduled_at) : null,
    meetUri: row.meet_uri || '',
    meetSpaceName: row.meet_space_name || '',
    defaultSurface: row.default_surface || 'whiteboard',
    customBgColor: row.custom_bg_color || '#FFFFFF',
    allowStudentDrawing: Boolean(row.allow_student_drawing),
    chatRestricted: Boolean(row.chat_restricted),
    lateThresholdMinutes: Number(row.late_threshold_minutes ?? 10),
    status: row.status || 'active',
    sessionStartedAt: Number(row.session_started_at),
    createdAt: Number(row.created_at),
    activeCount: uniqueUids.size,
  };
}

function loadRoomBoardState(classroomId: string): RoomBoardState {
  const cached = roomBoardCache.get(classroomId);
  if (cached) return cached;

  const classRow = getClassroomRow(classroomId);
  const row: any = db
    .prepare('SELECT * FROM board_states WHERE classroom_id = ?')
    .get(classroomId);

  let state: RoomBoardState;
  if (row) {
    let pages: BoardPageData[] = [];
    try {
      pages = JSON.parse(row.pages_json);
    } catch {
      pages = [];
    }
    if (!Array.isArray(pages) || pages.length === 0) {
      pages = [{ id: 'page-1', title: 'Page 1', elements: [] }];
    }
    state = {
      pages,
      activePageIndex: Math.min(row.active_page_index || 0, pages.length - 1),
      surface: row.surface || classRow?.default_surface || 'whiteboard',
      customBgColor: row.custom_bg_color || classRow?.custom_bg_color || '#FFFFFF',
      allowStudentDrawing: classRow ? Boolean(classRow.allow_student_drawing) : true,
      chatRestricted: classRow ? Boolean(classRow.chat_restricted) : false,
    };
  } else {
    state = {
      pages: [{ id: 'page-1', title: 'Page 1', elements: [] }],
      activePageIndex: 0,
      surface: classRow?.default_surface || 'whiteboard',
      customBgColor: classRow?.custom_bg_color || '#FFFFFF',
      allowStudentDrawing: classRow ? Boolean(classRow.allow_student_drawing) : true,
      chatRestricted: classRow ? Boolean(classRow.chat_restricted) : false,
    };
    persistRoomBoardState(classroomId, state);
  }
  roomBoardCache.set(classroomId, state);
  return state;
}

function persistRoomBoardState(classroomId: string, state: RoomBoardState) {
  db.prepare(
    `INSERT INTO board_states (classroom_id, pages_json, active_page_index, surface, custom_bg_color, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(classroom_id) DO UPDATE SET
       pages_json = excluded.pages_json,
       active_page_index = excluded.active_page_index,
       surface = excluded.surface,
       custom_bg_color = excluded.custom_bg_color,
       updated_at = excluded.updated_at`
  ).run(
    classroomId,
    JSON.stringify(state.pages),
    state.activePageIndex,
    state.surface,
    state.customBgColor,
    Date.now()
  );
}

function getRoomParticipants(classroomId: string) {
  const clients = roomClients.get(classroomId);
  if (!clients) return [];
  const byUid = new Map<string, any>();
  clients.forEach((c) => {
    if (!byUid.has(c.uid)) {
      byUid.set(c.uid, {
        uid: c.uid,
        name: c.name,
        email: c.email,
        role: c.role,
        color: c.color,
        joinedAt: c.joinedAt,
      });
    }
  });
  return Array.from(byUid.values());
}

function getRoomAttendance(classroomId: string) {
  const rows: any[] = db
    .prepare(
      `SELECT a.*, c.title as class_title
       FROM attendance_records a
       LEFT JOIN classrooms c ON c.id = a.classroom_id
       LEFT JOIN users u ON u.id = a.participant_uid
       WHERE a.classroom_id = ?
         AND COALESCE(u.role, a.role) = 'student'
       ORDER BY a.joined_at DESC`
    )
    .all(classroomId);

  const clients = roomClients.get(classroomId);
  const activeByUid = new Map<string, { joinedAt: number; baseSec: number }>();
  clients?.forEach((c) => {
    activeByUid.set(c.uid, { joinedAt: c.joinedAt, baseSec: c.baseDurationSeconds });
  });

  const now = Date.now();
  return rows.map((r) => {
    const active = activeByUid.get(r.participant_uid);
    const liveDuration = active
      ? active.baseSec + Math.max(0, Math.floor((now - active.joinedAt) / 1000))
      : Number(r.duration_seconds || 0);
    return {
      id: r.id,
      classroomId: r.classroom_id,
      classTitle: r.class_title || '',
      sessionDate: r.session_date || new Date(Number(r.joined_at)).toISOString().slice(0, 10),
      participantUid: r.participant_uid,
      participantName: r.participant_name,
      participantEmail: r.participant_email || '',
      role: r.role,
      status: r.status,
      source: r.source || 'studio_live',
      joinedAt: Number(r.joined_at),
      leftAt: r.left_at ? Number(r.left_at) : null,
      durationSeconds: liveDuration,
      isOnline: Boolean(active),
      notes: r.notes || '',
    };
  });
}

function getRoomMessages(classroomId: string) {
  const rows: any[] = db
    .prepare(`SELECT * FROM chat_messages WHERE classroom_id = ? ORDER BY created_at ASC LIMIT 300`)
    .all(classroomId);

  return rows.map((r) => ({
    id: r.id,
    classroomId: r.classroom_id,
    senderUid: r.sender_uid,
    senderName: r.sender_name,
    role: r.role,
    recipientUid: r.recipient_uid || null,
    text: r.text,
    attachmentUrl: r.attachment_url || '',
    attachmentName: r.attachment_name || '',
    attachmentType: r.attachment_type || '',
    isQuestion: Boolean(r.is_question),
    isAnswered: Boolean(r.is_answered),
    createdAt: Number(r.created_at),
  }));
}

function canSeeMessage(msg: { senderUid: string; recipientUid: string | null }, uid: string, role: UserRole) {
  return !msg.recipientUid || msg.senderUid === uid || msg.recipientUid === uid || isInstructorRole(role);
}

function broadcastToRoom(classroomId: string, payload: unknown, excludeWs?: WebSocket) {
  const clients = roomClients.get(classroomId);
  if (!clients) return;
  const serialized = JSON.stringify(payload);
  clients.forEach((client) => {
    if (client.ws !== excludeWs && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  });
}

// Helper: save validated base64 file upload safely inside data/uploads/
const ALLOWED_UPLOAD_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.pdf',
  '.txt',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.csv',
]);

function saveSafeUpload(
  fileName: string,
  dataBase64: string
): { url: string; safeName: string; sizeBytes: number } {
  const rawExt = path.extname(String(fileName || '')).toLowerCase();
  const ext = ALLOWED_UPLOAD_EXTS.has(rawExt) ? rawExt : '.bin';
  if (ext === '.bin') {
    throw new Error(
      'Unsupported file type. Allowed: PDF, PPT, PPTX, DOC, DOCX, XLS, XLSX, PNG, JPG, WEBP, TXT, CSV.'
    );
  }
  const cleaned = String(dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.byteLength === 0 || buf.byteLength > 15 * 1024 * 1024) {
    throw new Error('File must be between 1 byte and 15 MB.');
  }
  const storedName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullPath = resolveSafeFilePath(UPLOADS_DIR, storedName);
  if (!fullPath) throw new Error('Invalid upload path.');
  fs.writeFileSync(fullPath, buf);
  return {
    url: `/api/uploads/${storedName}`,
    safeName: path.basename(fileName).slice(0, 120),
    sizeBytes: buf.byteLength,
  };
}

const ALLOWED_APPROVAL_DOC_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.pdf',
  '.doc',
  '.docx',
  '.txt',
]);

function saveApprovalDocument(
  fileName: string,
  dataBase64: string
): { storedName: string; safeName: string } {
  const rawExt = path.extname(String(fileName || '')).toLowerCase();
  if (!ALLOWED_APPROVAL_DOC_EXTS.has(rawExt)) {
    throw new Error('Unsupported document type. Allowed: PNG, JPG, WEBP, PDF, DOC, DOCX, TXT.');
  }
  const cleaned = String(dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.byteLength === 0 || buf.byteLength > 10 * 1024 * 1024) {
    throw new Error('Document must be between 1 byte and 10 MB.');
  }
  const storedName = `doc_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${rawExt}`;
  const fullPath = resolveSafeFilePath(APPROVAL_DOCS_DIR, storedName);
  if (!fullPath) throw new Error('Invalid document path.');
  fs.writeFileSync(fullPath, buf);
  return {
    storedName,
    safeName: path.basename(String(fileName || storedName)).slice(0, 120),
  };
}

function serializeApprovalRequest(r: any, includeSignedUrls = true, includeAudit = false) {
  if (!r) return null;
  const idCardFile = String(r.id_card_file || '');
  const letterFile = String(r.approval_letter_file || '');
  let requestedInstituteStatus: 'pending' | 'approved' | 'rejected' | null = null;
  if (r.requested_institute_id) {
    const instRow: any = db
      .prepare('SELECT status FROM institutes WHERE id = ?')
      .get(r.requested_institute_id);
    if (instRow?.status) requestedInstituteStatus = instRow.status;
  }
  let auditHistory: any[] | undefined;
  if (includeAudit) {
    const logs: any[] = db
      .prepare('SELECT * FROM approval_audit_log WHERE request_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(r.id);
    auditHistory = logs.map((l) => ({
      id: l.id,
      actorName: l.actor_name || '',
      actorRole: l.actor_role,
      fromStage: l.from_stage || '',
      toStage: l.to_stage,
      decision: l.decision,
      notes: l.notes || '',
      createdAt: Number(l.created_at),
    }));
  }
  return {
    id: r.id,
    trackingId: r.tracking_id || '',
    userId: r.user_id,
    role: r.role as 'institute' | 'teacher' | 'student',
    applicantName: r.applicant_name,
    applicantEmail: r.applicant_email,
    requestedInstituteId: r.requested_institute_id || null,
    requestedInstituteName: r.requested_institute_name || '',
    requestedInstituteStatus,
    requestedTeacherUid: r.requested_teacher_uid || null,
    requestedTeacherName: r.requested_teacher_name || '',
    idCardName: r.id_card_name || '',
    idCardUrl:
      includeSignedUrls && idCardFile
        ? `/api/approvals/doc/${encodeURIComponent(idCardFile)}?t=${encodeURIComponent(signMediaToken(`adoc:${idCardFile}`))}`
        : '',
    hasIdCard: Boolean(idCardFile),
    approvalLetterName: r.approval_letter_name || '',
    approvalLetterUrl:
      includeSignedUrls && letterFile
        ? `/api/approvals/doc/${encodeURIComponent(letterFile)}?t=${encodeURIComponent(signMediaToken(`adoc:${letterFile}`))}`
        : '',
    hasApprovalLetterFile: Boolean(letterFile),
    teacherApprovalLetter: r.teacher_approval_letter || '',
    currentStage: r.current_stage as 'teacher' | 'institute' | 'founder' | 'approved' | 'rejected',
    teacherStatus: r.teacher_status as 'not_required' | 'pending' | 'approved' | 'rejected',
    teacherApprovedBy: r.teacher_approved_by || null,
    teacherApprovedName: r.teacher_approved_name || '',
    teacherApprovedAt: r.teacher_approved_at ? Number(r.teacher_approved_at) : null,
    teacherNotes: r.teacher_notes || '',
    instituteStatus: r.institute_status as 'not_required' | 'waiting' | 'pending' | 'approved' | 'rejected',
    instituteApprovedBy: r.institute_approved_by || null,
    instituteApprovedName: r.institute_approved_name || '',
    instituteApprovedAt: r.institute_approved_at ? Number(r.institute_approved_at) : null,
    instituteNotes: r.institute_notes || '',
    founderStatus: r.founder_status as 'waiting' | 'pending' | 'approved' | 'rejected',
    founderApprovedBy: r.founder_approved_by || null,
    founderApprovedName: r.founder_approved_name || '',
    founderApprovedAt: r.founder_approved_at ? Number(r.founder_approved_at) : null,
    founderNotes: r.founder_notes || '',
    ...(auditHistory ? { auditHistory } : {}),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  };
}

function getPendingStageMessage(role: string, reqRow: any): string {
  if (!reqRow) {
    if (role === 'student') {
      return 'Your student login is pending 3-stage approval (Teacher -> Institution -> Founder).';
    }
    return `Your ${role} account is awaiting Founder verification and approval.`;
  }
  if (reqRow.current_stage === 'rejected') {
    const reason =
      reqRow.founder_notes || reqRow.institute_notes || reqRow.teacher_notes || 'Verification documents were not accepted.';
    return `Your login approval request was rejected: ${reason}`;
  }
  if (role === 'student') {
    if (reqRow.current_stage === 'teacher') {
      return 'Stage 1 of 3 pending: Waiting for your Teacher to verify your Institution ID Card and generate your Teacher Approval Letter.';
    }
    if (reqRow.current_stage === 'institute') {
      return 'Stage 2 of 3 pending: Teacher approved! Now waiting for Institution Admin verification of your Approval Letter and Institution ID Card.';
    }
    if (reqRow.current_stage === 'founder') {
      return 'Stage 3 of 3 pending: Teacher and Institution approved! Waiting for Founder final ID Card verification.';
    }
  }
  if (role === 'teacher') {
    if (reqRow.current_stage === 'institute') {
      return 'Stage 1 of 2 pending: Waiting for your Institution Admin to verify your Institution ID Card and Teacher Request to Admin Approval Letter.';
    }
    return 'Stage 2 of 2 pending: Institution approved! Waiting for Founder/Admin final approval of your Teacher Approval Letter and Institution ID Card.';
  }
  if (role === 'institute') {
    return 'Waiting for Founder approval of your Institution registration and Institution ID Card.';
  }
  return 'Your account is awaiting administrator approval.';
}

function maskEmailForTracking(email: string): string {
  const cleaned = String(email || '').trim();
  const at = cleaned.indexOf('@');
  if (at <= 1) return '***';
  const local = cleaned.slice(0, at);
  const domain = cleaned.slice(at + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

async function startServer() {
  const app = express();
  // Behind Render/Cloud Run/Railway-style proxies, req.ip is otherwise the proxy for everybody,
  // which makes the per-IP rate limiters lock out all users at once.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    return res.json({ ok: true });
  });

  const authRateLimiter = createRateLimiter({ windowMs: 60_000, max: 25, keyPrefix: 'auth' });
  const publicSubmitLimiter = createRateLimiter({ windowMs: 60_000, max: 15, keyPrefix: 'pub_sub' });
  const uploadRateLimiter = createRateLimiter({ windowMs: 60_000, max: 30, keyPrefix: 'upload' });

  // Mount Gemini AI Routes, Advanced AI Education System Routes & Explain PPT Routes
  // Every authenticated dashboard router runs through enforceRoleDataFilter to prevent
  // unauthorized roles (e.g. teachers/students) from ever receiving restricted financial data.
  app.use('/api/ai', aiRouter);
  app.use('/api/edu', enforceRoleDataFilter(), eduRouter);
  app.use('/api/ppt', pptRouter);
  app.use('/api/suite', enforceRoleDataFilter(), suiteRouter);
  app.use('/api/governance', enforceRoleDataFilter(), governanceRouter);
  app.use('/api/hiring', enforceRoleDataFilter({ allowOwnHiringOffer: true }), hiringRouter);
  app.use('/api/billing-credentials', enforceRoleDataFilter(), billingCredentialsRouter);
  app.use('/api', cmsAndScholarshipRouter);

  // =========================================================================
  // SECURE FILE SERVING (Path-confined inside UPLOADS_DIR)
  // =========================================================================
  app.get('/api/uploads/:fileName', (req, res) => {
    const rawName = String(req.params.fileName || '');
    const fullPath = resolveSafeFilePath(UPLOADS_DIR, rawName);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'File not found.' });
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    const ext = path.extname(rawName).toLowerCase();
    const inlineSafe = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.txt']);
    if (!inlineSafe.has(ext) || req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(rawName).replace(/"/g, '')}"`);
    }
    return res.sendFile(fullPath);
  });

  app.post('/api/uploads', requireAuth, uploadRateLimiter, (req: AuthedRequest, res) => {
    if (req.authUser?.role === 'parent') {
      return res.status(403).json({ error: 'Parent accounts have read-only report access.' });
    }
    try {
      const { fileName, dataBase64 } = req.body || {};
      const saved = saveSafeUpload(fileName, dataBase64);
      return res.status(201).json(saved);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Upload failed.' });
    }
  });

  // Private approval documents (Institution ID Cards & Teacher Approval Letters)
  // Served ONLY with a valid short-lived HMAC media token.
  app.get('/api/approvals/doc/:fileName', (req, res) => {
    const rawName = String(req.params.fileName || '');
    const token = String(req.query.t || '');
    if (!verifyMediaToken(`adoc:${rawName}`, token)) {
      return res.status(403).json({ error: 'Invalid or expired document access link.' });
    }
    const fullPath = resolveSafeFilePath(APPROVAL_DOCS_DIR, rawName);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Verification document not found.' });
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.sendFile(fullPath);
  });

  // Public directory of registered institutions (approved & pending) & active teachers (names & IDs only, no emails)
  // so registering students & teachers can choose their institution/teacher.
  app.get('/api/auth/approval-directory', (_req, res) => {
    const institutes: any[] = db
      .prepare(
        `SELECT id, name, status FROM institutes
         WHERE status IN ('approved', 'pending')
         ORDER BY CASE status WHEN 'approved' THEN 0 ELSE 1 END, name ASC
         LIMIT 200`
      )
      .all();
    const teachers: any[] = db
      .prepare(
        `SELECT u.id, u.name, u.institute_id, COALESCE(i.name, '') as institute_name
         FROM users u
         LEFT JOIN institutes i ON i.id = u.institute_id
         WHERE u.role = 'teacher' AND u.status = 'active'
         ORDER BY u.name ASC LIMIT 300`
      )
      .all();
    return res.json({
      institutes: institutes.map((i) => ({ id: i.id, name: i.name, status: i.status })),
      teachers: teachers.map((t) => ({
        id: t.id,
        name: t.name,
        instituteId: t.institute_id || null,
        instituteName: t.institute_name || '',
      })),
    });
  });

  // =========================================================================
  // AUTHENTICATION & 4 SEPARATE PORTALS (Founder, Institute, Teacher, Student)
  // =========================================================================
  const rawFounderEmail = (process.env.FOUNDER_EMAIL || '').trim().toLowerCase();
  const FOUNDER_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawFounderEmail)
    ? rawFounderEmail
    : 'mohammedshoaib1196@gmail.com';

  app.get('/api/auth/founder-status', (_req, res) => {
    const founderRow = db.prepare("SELECT id FROM users WHERE role = 'founder' LIMIT 1").get();
    return res.json({
      claimed: Boolean(founderRow),
      founderEmail: FOUNDER_EMAIL,
    });
  });

  // One-time Founder initialization: ONLY allowed when no founder row exists in SQLite yet,
  // strictly restricted to FOUNDER_EMAIL, and requires a strong password. Permanently locks after claim.
  app.post('/api/auth/founder-setup', authRateLimiter, (req, res) => {
    const existingFounder = db.prepare("SELECT id FROM users WHERE role = 'founder' LIMIT 1").get();
    if (existingFounder) {
      return res.status(403).json({
        error: 'Founder account is already configured. Please sign in with your Founder credentials.',
      });
    }

    const { name = 'Mohammed Suhaib Ulla', email, password } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    const cleanName = String(name || 'Mohammed Suhaib Ulla').trim().slice(0, 120);

    if (cleanEmail !== FOUNDER_EMAIL) {
      return res.status(403).json({
        error: `Founder setup is restricted exclusively to ${FOUNDER_EMAIL}.`,
      });
    }

    const strongEnough =
      cleanPass.length >= 8 &&
      /[A-Z]/.test(cleanPass) &&
      /[a-z]/.test(cleanPass) &&
      /[0-9]/.test(cleanPass) &&
      /[^A-Za-z0-9]/.test(cleanPass);
    if (!strongEnough) {
      return res.status(400).json({
        error:
          'Founder password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.',
      });
    }

    const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(FOUNDER_EMAIL);
    if (existingEmail) {
      db.prepare("UPDATE users SET role = 'founder', status = 'active', password_hash = ?, name = ? WHERE email = ?").run(
        hashPassword(cleanPass),
        cleanName,
        FOUNDER_EMAIL
      );
      const updated: any = db.prepare('SELECT * FROM users WHERE email = ?').get(FOUNDER_EMAIL);
      const token = signSessionToken({
        uid: updated.id,
        role: 'founder',
        name: updated.name,
        email: updated.email,
        instituteId: null,
      });
      return res.status(201).json({
        token,
        user: {
          id: updated.id,
          name: updated.name,
          email: updated.email,
          role: 'founder',
          instituteId: null,
          status: 'active',
          createdAt: Number(updated.created_at),
        },
      });
    }

    const id = `usr_founder_${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, institute_id, status, created_at)
       VALUES (?, ?, ?, ?, 'founder', NULL, 'active', ?)`
    ).run(id, cleanName, FOUNDER_EMAIL, hashPassword(cleanPass), now);

    const token = signSessionToken({
      uid: id,
      role: 'founder',
      name: cleanName,
      email: FOUNDER_EMAIL,
      instituteId: null,
    });
    return res.status(201).json({
      token,
      user: {
        id,
        name: cleanName,
        email: FOUNDER_EMAIL,
        role: 'founder',
        instituteId: null,
        status: 'active',
        createdAt: now,
      },
    });
  });

  // Register (Institute, Teacher, or Student portal) — saved in SQLite & gated by approval workflow
  app.post('/api/auth/register', authRateLimiter, (req, res) => {
    const {
      name,
      email,
      password,
      role,
      instituteName = '',
      phone = '',
      address = '',
      teachingMode = 'both',
      campusRooms = '',
      campusTimings = '',
      smartBoardEnabled = true,
      instituteId = null,
      requestedInstituteId = null,
      requestedInstituteName = '',
      requestedTeacherUid = null,
      requestedTeacherName = '',
      idCardFileName = '',
      idCardDataBase64 = '',
      approvalLetterFileName = '',
      approvalLetterDataBase64 = '',
      teacherApprovalLetter = '',
      acceptedPrivacyPolicy = false,
    } = req.body || {};

    const cleanRole = String(role || '');
    if (!['institute', 'teacher', 'student'].includes(cleanRole)) {
      return res.status(400).json({ error: 'Invalid registration role.' });
    }
    const cleanTeachingMode: 'online' | 'offline' | 'both' = ['online', 'offline', 'both'].includes(
      String(teachingMode)
    )
      ? (String(teachingMode) as 'online' | 'offline' | 'both')
      : 'both';
    const cleanCampusRooms = String(campusRooms || '').trim().slice(0, 240);
    const cleanCampusTimings = String(campusTimings || '').trim().slice(0, 120);
    const cleanSmartBoardEnabled = smartBoardEnabled !== false ? 1 : 0;

    if (!acceptedPrivacyPolicy) {
      return res.status(400).json({
        error: 'You must read and accept the EDU by DeenJourney Privacy Policy & Conduct Rules before registering.',
      });
    }
    const cleanName = String(name || '').trim().slice(0, 120);
    const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 254);
    const cleanPass = String(password || '');
    if (!cleanName || !cleanEmail.includes('@') || cleanPass.length < 6) {
      return res
        .status(400)
        .json({ error: 'Name, valid email, and password (min 6 characters) are required.' });
    }
    if (
      cleanRole === 'institute' &&
      (cleanTeachingMode === 'offline' || cleanTeachingMode === 'both') &&
      (!String(address || '').trim() || !String(phone || '').trim())
    ) {
      return res.status(400).json({
        error:
          'Physical Campus Address and Contact Phone are required for Offline or Hybrid (Online + Offline) institutions.',
      });
    }

    // Required verification documents:
    // - All roles (Institute, Teacher, Student) must upload an Institution ID Card.
    // - Teachers must also include a Teacher Request to Admin Approval Letter (generated text or uploaded file).
    if (!idCardDataBase64 || !idCardFileName) {
      return res.status(400).json({
        error: 'Institution ID Card upload is required for verification and login approval.',
      });
    }
    const cleanLetterText = String(teacherApprovalLetter || '').trim().slice(0, 6000);
    if (cleanRole === 'teacher' && cleanLetterText.length < 20 && !approvalLetterDataBase64) {
      return res.status(400).json({
        error:
          'Teachers must generate or attach a "Teacher Request to Admin Approval Letter" along with their Institution ID Card.',
      });
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    const existingFeeAdmin = db.prepare('SELECT id FROM institute_fee_admins WHERE email = ?').get(cleanEmail);
    if (existing || existingFeeAdmin) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    let savedIdCard: { storedName: string; safeName: string };
    let savedLetterFile: { storedName: string; safeName: string } | null = null;
    try {
      savedIdCard = saveApprovalDocument(String(idCardFileName), String(idCardDataBase64));
      if (approvalLetterDataBase64 && approvalLetterFileName) {
        savedLetterFile = saveApprovalDocument(
          String(approvalLetterFileName),
          String(approvalLetterDataBase64)
        );
      }
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Invalid verification document upload.' });
    }

    const now = Date.now();
    const userId = `usr_${crypto.randomBytes(6).toString('hex')}`;
    // Never trust a client-supplied instituteId for immediate membership.
    void instituteId;
    let assignedInstituteId: string | null = null;
    const userStatus: 'pending' = 'pending';

    // Resolve requested institution & teacher metadata (stored in login_approval_requests for reviewers)
    let reqInstId: string | null = null;
    let reqInstName = String(requestedInstituteName || instituteName || '').trim().slice(0, 140);
    let reqTeacherUid: string | null = null;
    let reqTeacherName = String(requestedTeacherName || '').trim().slice(0, 120);

    // Atomic SQL transaction: create institute (if applicable), user, approval request, audit log, and notification together.
    const reqId = `apr_${crypto.randomBytes(6).toString('hex')}`;
    const isStudent = cleanRole === 'student';
    const isTeacher = cleanRole === 'teacher';
    const initialStage = isStudent ? 'teacher' : isTeacher ? 'institute' : 'founder';
    const initialTeacherStatus = isStudent ? 'pending' : 'not_required';
    const initialInstituteStatus = isStudent ? 'waiting' : isTeacher ? 'pending' : 'not_required';
    const initialFounderStatus = isStudent || isTeacher ? 'waiting' : 'pending';

    const createRegistrationTx = db.transaction(() => {
      if (cleanRole === 'institute') {
        const cleanInstName = String(instituteName || `${cleanName} Academy`).trim().slice(0, 140);
        const instId = `inst_${crypto.randomBytes(6).toString('hex')}`;
        assignedInstituteId = instId;
        reqInstId = instId;
        reqInstName = cleanInstName;
        db.prepare(
          `INSERT INTO institutes (
            id, name, admin_user_id, admin_name, admin_email, phone, address,
            teaching_mode, campus_rooms, campus_timings, smart_board_enabled,
            plan, ai_daily_limit, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'free', 100, 'pending', ?)`
        ).run(
          instId,
          cleanInstName,
          userId,
          cleanName,
          cleanEmail,
          String(phone || '').slice(0, 40),
          String(address || '').slice(0, 240),
          cleanTeachingMode,
          cleanCampusRooms,
          cleanCampusTimings,
          cleanSmartBoardEnabled,
          now
        );
      } else {
        if (requestedInstituteId) {
          const instRow: any = db
            .prepare("SELECT id, name FROM institutes WHERE id = ? AND status IN ('approved', 'pending')")
            .get(String(requestedInstituteId));
          if (instRow) {
            reqInstId = instRow.id;
            reqInstName = instRow.name;
          }
        }
        if (cleanRole === 'student' && requestedTeacherUid) {
          const tRow: any = db
            .prepare("SELECT id, name, institute_id FROM users WHERE id = ? AND role = 'teacher' AND status = 'active'")
            .get(String(requestedTeacherUid));
          if (tRow) {
            reqTeacherUid = tRow.id;
            reqTeacherName = tRow.name;
            if (!reqInstId && tRow.institute_id) {
              const tInst: any = db.prepare('SELECT id, name FROM institutes WHERE id = ?').get(tRow.institute_id);
              if (tInst) {
                reqInstId = tInst.id;
                reqInstName = tInst.name;
              }
            }
          }
        }
      }

      const parentAccessKey = cleanRole === 'student' ? generateUniqueParentKey() : null;

      db.prepare(
        `INSERT INTO users (id, name, email, password_hash, role, institute_id, status, parent_access_key, privacy_accepted_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        userId,
        cleanName,
        cleanEmail,
        hashPassword(cleanPass),
        cleanRole,
        assignedInstituteId,
        userStatus,
        parentAccessKey,
        now,
        now
      );

      const trackingId = generateUniqueTrackingId(cleanRole);

      db.prepare(
        `INSERT INTO login_approval_requests (
          id, tracking_id, user_id, role, applicant_name, applicant_email,
          requested_institute_id, requested_institute_name,
          requested_teacher_uid, requested_teacher_name,
          id_card_file, id_card_name,
          approval_letter_file, approval_letter_name,
          teacher_approval_letter,
          current_stage, teacher_status, institute_status, founder_status,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        reqId,
        trackingId,
        userId,
        cleanRole,
        cleanName,
        cleanEmail,
        reqInstId,
        reqInstName,
        reqTeacherUid,
        reqTeacherName,
        savedIdCard.storedName,
        savedIdCard.safeName,
        savedLetterFile?.storedName || '',
        savedLetterFile?.safeName || '',
        cleanLetterText,
        initialStage,
        initialTeacherStatus,
        initialInstituteStatus,
        initialFounderStatus,
        now,
        now
      );

      logApprovalTransition({
        requestId: reqId,
        userId,
        role: cleanRole,
        actorUid: userId,
        actorRole: cleanRole,
        actorName: cleanName,
        fromStage: 'registered',
        toStage: initialStage,
        decision: 'submitted',
        notes: reqInstName ? `Requested institution: ${reqInstName}` : '',
        createdAt: now,
      });

      if (isStudent) {
        if (reqTeacherUid) {
          createNotification(
            reqTeacherUid,
            'Stage 1 Student Login Approval Request',
            `${cleanName} (${cleanEmail}) uploaded an Institution ID Card and needs your Stage 1 approval & Teacher Approval Letter.`,
            'registration'
          );
        } else {
          const teachersToNotify: any[] = reqInstId
            ? db
                .prepare("SELECT id FROM users WHERE role = 'teacher' AND status = 'active' AND institute_id = ? LIMIT 10")
                .all(reqInstId)
            : db.prepare("SELECT id FROM users WHERE role = 'teacher' AND status = 'active' LIMIT 10").all();
          for (const t of teachersToNotify) {
            createNotification(
              t.id,
              'Stage 1 Student Login Approval Request',
              `${cleanName} (${cleanEmail}) needs Stage 1 Teacher approval & Approval Letter.`,
              'registration'
            );
          }
        }
      } else if (isTeacher) {
        if (reqInstId) {
          const inst: any = db.prepare('SELECT admin_user_id FROM institutes WHERE id = ?').get(reqInstId);
          if (inst?.admin_user_id) {
            createNotification(
              inst.admin_user_id,
              'Stage 1 Teacher Login Approval Request',
              `${cleanName} (${cleanEmail}) submitted their Institution ID Card and Approval Letter and awaits Institution approval before Founder review.`,
              'registration'
            );
          }
        } else {
          const instAdmins: any[] = db
            .prepare("SELECT id FROM users WHERE role = 'institute' AND status = 'active' LIMIT 10")
            .all();
          for (const adm of instAdmins) {
            createNotification(
              adm.id,
              'Stage 1 Teacher Login Approval Request',
              `${cleanName} (${cleanEmail}) submitted verification documents and awaits Stage 1 Institution approval.`,
              'registration'
            );
          }
        }
      } else {
        const founder: any = db.prepare("SELECT id FROM users WHERE role = 'founder' LIMIT 1").get();
        if (founder) {
          createNotification(
            founder.id,
            'New Institution Login Approval Request',
            `${cleanName}${reqInstName ? ` (${reqInstName})` : ''} submitted verification documents and awaits Founder approval.`,
            'registration'
          );
        }
      }
    });

    try {
      createRegistrationTx();
    } catch (err: any) {
      // Rollback uploaded files if the SQL transaction fails
      const idPath = resolveSafeFilePath(APPROVAL_DOCS_DIR, savedIdCard.storedName);
      if (idPath && fs.existsSync(idPath)) fs.rmSync(idPath, { force: true });
      if (savedLetterFile) {
        const lPath = resolveSafeFilePath(APPROVAL_DOCS_DIR, savedLetterFile.storedName);
        if (lPath && fs.existsSync(lPath)) fs.rmSync(lPath, { force: true });
      }
      if (String(err?.message || '').includes('UNIQUE')) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      return res.status(500).json({ error: 'Could not save registration safely. Please try again.' });
    }

    const savedReq = db.prepare('SELECT * FROM login_approval_requests WHERE id = ?').get(reqId);
    return res.status(201).json({
      pendingApproval: true,
      message: getPendingStageMessage(cleanRole, savedReq),
      approval: serializeApprovalRequest(savedReq, false, true),
    });
  });

  // Portal Sign-In (verifies role portal matches account role AND enforces approval status!)
  app.post('/api/auth/login', authRateLimiter, (req, res) => {
    const { email, password, portalRole } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    const cleanPortal = String(portalRole || '');

    if (!cleanEmail || !cleanPass) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    // Founder Portal: permanently restricted to FOUNDER_EMAIL (verified via FOUNDER_PASSCODE env or SQLite scrypt hash)
    if (cleanPortal === 'founder') {
      if (cleanEmail !== FOUNDER_EMAIL) {
        return res.status(401).json({ error: 'Invalid founder email or password.' });
      }
      if (verifyEnvFounderPasscode(cleanPass)) {
        let founder: any = db.prepare("SELECT * FROM users WHERE role = 'founder' LIMIT 1").get();
        if (!founder) {
          const id = `usr_founder_${crypto.randomBytes(5).toString('hex')}`;
          const now = Date.now();
          db.prepare(
            `INSERT INTO users (id, name, email, password_hash, role, institute_id, status, created_at)
             VALUES (?, 'Mohammed Suhaib Ulla', ?, ?, 'founder', NULL, 'active', ?)`
          ).run(id, FOUNDER_EMAIL, hashPassword(cleanPass), now);
          founder = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
        } else if (founder.email !== FOUNDER_EMAIL) {
          db.prepare('UPDATE users SET email = ? WHERE id = ?').run(FOUNDER_EMAIL, founder.id);
          founder.email = FOUNDER_EMAIL;
        }
        const token = signSessionToken({
          uid: founder.id,
          role: 'founder',
          name: founder.name,
          email: FOUNDER_EMAIL,
          instituteId: null,
        });
        return res.json({
          token,
          user: {
            id: founder.id,
            name: founder.name,
            email: FOUNDER_EMAIL,
            role: 'founder',
            instituteId: null,
            status: founder.status,
            createdAt: Number(founder.created_at),
          },
        });
      }
    }

    // Institute Fee-Collector Sub-Admin Login (fee_admin — strictly limited to fee collection)
    const feeAdminRow: any =
      cleanPortal === 'fee_admin' || cleanPortal === 'institute'
        ? db.prepare('SELECT * FROM institute_fee_admins WHERE email = ?').get(cleanEmail)
        : null;

    if (cleanPortal === 'fee_admin' || (cleanPortal === 'institute' && feeAdminRow)) {
      if (!feeAdminRow || !verifyPassword(cleanPass, feeAdminRow.password_hash)) {
        return res.status(401).json({ error: 'Invalid Fee Admin email or password.' });
      }
      if (feeAdminRow.status !== 'active') {
        return res.status(403).json({
          error: 'This Institute Fee Admin account has been suspended by your Institution or Founder.',
        });
      }
      const instCheck: any = db
        .prepare(
          `SELECT i.id, i.name, i.status, COALESCE(i.is_suspended, 0) AS is_suspended,
                  COALESCE(i.suspension_reason, '') AS suspension_reason, u.status AS admin_status
           FROM institutes i
           LEFT JOIN users u ON u.id = i.admin_user_id
           WHERE i.id = ?`
        )
        .get(feeAdminRow.institute_id);
      if (!instCheck || instCheck.status !== 'approved') {
        return res.status(403).json({
          error: 'Your parent institution is pending Admin/Founder approval. Fee Admin login is disabled until approved.',
        });
      }
      if (Number(instCheck.is_suspended) === 1 || instCheck.admin_status === 'suspended') {
        return res.status(403).json({
          error: `Institution "${instCheck.name}" has been suspended${instCheck.suspension_reason ? `: ${instCheck.suspension_reason}` : '.'}`,
        });
      }

      const token = signSessionToken({
        uid: feeAdminRow.id,
        role: 'fee_admin',
        name: feeAdminRow.name,
        email: feeAdminRow.email,
        instituteId: feeAdminRow.institute_id,
      });

      return res.json({
        token,
        user: {
          id: feeAdminRow.id,
          name: feeAdminRow.name,
          email: feeAdminRow.email,
          role: 'fee_admin',
          instituteId: feeAdminRow.institute_id,
          instituteName: instCheck.name,
          status: feeAdminRow.status,
          createdAt: Number(feeAdminRow.created_at),
        },
      });
    }

    const user: any = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
    if (cleanPortal === 'founder' && !user) {
      return res.status(401).json({
        error:
          'Founder account is not initialized in this database yet. Click "Set Founder Password" to activate it.',
        needsFounderSetup: true,
      });
    }
    if (!user || !verifyPassword(cleanPass, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (cleanPortal && user.role !== cleanPortal) {
      return res.status(403).json({
        error: `This account is registered under the ${user.role} portal. Please switch to the ${user.role} login tab.`,
      });
    }

    const approvalRow: any = db
      .prepare('SELECT * FROM login_approval_requests WHERE user_id = ?')
      .get(user.id);

    if (user.status === 'pending' || (user.role !== 'founder' && approvalRow && approvalRow.current_stage !== 'approved' && approvalRow.current_stage !== 'rejected')) {
      return res.status(403).json({
        error: getPendingStageMessage(user.role, approvalRow),
        pendingApproval: true,
        approval: serializeApprovalRequest(approvalRow, false, true),
      });
    }
    if (user.status === 'suspended') {
      if (approvalRow && approvalRow.current_stage === 'rejected') {
        return res.status(403).json({
          error: getPendingStageMessage(user.role, approvalRow),
          pendingApproval: true,
          approval: serializeApprovalRequest(approvalRow, false, true),
        });
      }
      const customReason = String(user.suspension_reason || '').trim();
      return res.status(403).json({
        error: customReason
          ? `Account Suspended: ${customReason}`
          : 'This account has been suspended by the administrator.',
      });
    }
    if (user.status !== 'active') {
      return res.status(403).json({ error: 'Account requires Admin approval before sign-in.' });
    }
    // Enforce SQL consistency: Institute, linked Teacher, and linked Student accounts require their Institution to be approved & not suspended
    if (
      user.role === 'institute' ||
      ((user.role === 'teacher' || user.role === 'student') && user.institute_id)
    ) {
      const instCheck: any = db
        .prepare(
          "SELECT status, name, COALESCE(is_suspended, 0) AS is_suspended, COALESCE(suspension_reason, '') AS suspension_reason FROM institutes WHERE id = ?"
        )
        .get(user.institute_id);
      if (instCheck && Number(instCheck.is_suspended) === 1) {
        return res.status(403).json({
          error: `Institution "${instCheck.name}" has been suspended by Platform Administration${instCheck.suspension_reason ? `: ${instCheck.suspension_reason}` : '.'}`,
        });
      }
      if (instCheck && instCheck.status !== 'approved') {
        return res.status(403).json({
          error:
            user.role === 'institute'
              ? `Institution "${instCheck.name}" is currently ${instCheck.status} and requires Founder approval before login.`
              : `Your linked institution "${instCheck.name}" is currently ${instCheck.status} and must be approved by the Founder before your account can be used.`,
          pendingApproval: true,
          approval: serializeApprovalRequest(approvalRow, false, true),
        });
      }
    }

    let parentKey: string | undefined = user.parent_access_key || undefined;
    if (user.role === 'student' && !parentKey) {
      parentKey = generateUniqueParentKey();
      db.prepare('UPDATE users SET parent_access_key = ? WHERE id = ?').run(parentKey, user.id);
    }

    let welcomeCredentials: ReturnType<typeof ensureInstituteWelcomeCredentials> | null = null;
    if (user.role === 'institute' && user.institute_id) {
      welcomeCredentials = ensureInstituteWelcomeCredentials(user.institute_id);
    }

    const token = signSessionToken({
      uid: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      instituteId: user.institute_id || null,
    });

    return res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        instituteId: user.institute_id || null,
        parentAccessKey: parentKey,
        status: user.status,
        createdAt: Number(user.created_at),
      },
      ...(welcomeCredentials
        ? {
            welcomeCredentials: {
              certificate: welcomeCredentials.certificate,
              idCard: welcomeCredentials.idCard,
              newlyIssued: welcomeCredentials.createdCertificate || welcomeCredentials.createdIdCard,
            },
          }
        : {}),
    });
  });

  // =========================================================================
  // ACCOUNT SELF-DEACTIVATION (Automatically invalidates Student/Teacher ID Card)
  // =========================================================================
  app.post('/api/auth/deactivate-account', requireRole('student', 'teacher'), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const { password = '', reason = '' } = req.body || {};
    const cleanPassword = String(password || '');
    if (!cleanPassword) {
      return res.status(400).json({ error: 'Please enter your current password to confirm account deactivation.' });
    }
    const row: any = db.prepare('SELECT id, password_hash, role, name, institute_id FROM users WHERE id = ?').get(u.uid);
    if (!row || !verifyPassword(cleanPassword, row.password_hash)) {
      return res.status(401).json({ error: 'Incorrect password. Account deactivation cancelled.' });
    }

    const cleanReason =
      String(reason || '').trim().slice(0, 220) ||
      `Account self-deactivated by ${row.role}`;

    db.prepare("UPDATE users SET status = 'suspended', suspension_reason = ? WHERE id = ?").run(
      cleanReason,
      u.uid
    );
    const invalidatedCount = invalidateUserIdCards(
      u.uid,
      `Account deactivated by ${row.role}: ${cleanReason}`
    );

    writeAuditLog(
      u.uid,
      u.role,
      'account_self_deactivated',
      'user',
      u.uid,
      JSON.stringify({ reason: cleanReason, invalidatedCards: invalidatedCount })
    );

    return res.json({
      ok: true,
      invalidatedCards: invalidatedCount,
      message: 'Your account has been deactivated and your Official App ID Card is now marked INVALID.',
    });
  });

  // =========================================================================
  // PUBLIC OFFICIAL ID CARD VERIFICATION (Rate-limited, privacy-safe)
  // =========================================================================
  app.post('/api/public/verify-id-card', authRateLimiter, (req, res) => {
    const rawQuery = String(req.body?.query || req.body?.cardNo || '').trim().toUpperCase();
    if (!rawQuery || rawQuery.length > 40 || !/^[A-Z0-9-]+$/.test(rawQuery)) {
      return res.status(400).json({
        error: 'Enter a valid ID Card Number (e.g. EDU-STU-2026-0501) or Verification Code (e.g. IDV-STU501).',
      });
    }

    const row: any = db
      .prepare(
        `SELECT * FROM official_id_cards
         WHERE UPPER(card_no) = ? OR UPPER(verification_code) = ?
         LIMIT 1`
      )
      .get(rawQuery, rawQuery);

    if (!row) {
      return res.status(404).json({
        found: false,
        isValid: false,
        error: 'No official EDU by DeenJourney ID Card matches that Card Number or Verification Code.',
      });
    }

    const evalResult = evaluateOfficialIdCardStatus(row);
    // Sync DB status if user was deactivated/removed so admin dashboards stay consistent
    if (!evalResult.isValid && row.status === 'active') {
      db.prepare(
        "UPDATE official_id_cards SET status = 'revoked', invalidation_reason = ?, invalidated_at = ? WHERE id = ?"
      ).run(evalResult.invalidationReason, Date.now(), row.id);
    }

    // Privacy-safe public verification projection (no private email or emergency phone)
    return res.json({
      found: true,
      isValid: evalResult.isValid,
      statusLabel: evalResult.isValid ? 'VALID & VERIFIED' : 'INVALID / REVOKED',
      invalidationReason: evalResult.invalidationReason,
      verifiedAt: Date.now(),
      card: {
        id: row.id,
        cardNo: row.card_no,
        verificationCode: row.verification_code,
        userId: row.user_id,
        cardRole: row.card_role,
        holderName: row.holder_name,
        holderEmail: '',
        photoUrl: row.photo_url || '',
        instituteId: row.institute_id || null,
        instituteName: row.institute_name || 'EDU by DeenJourney',
        departmentOrGrade: row.department_or_grade || '',
        designationOrRoll: row.designation_or_roll || '',
        emergencyContact: '',
        bloodGroup: row.blood_group || '',
        validFrom: row.valid_from || '',
        validUntil: row.valid_until || '',
        status: evalResult.effectiveStatus,
        isValid: evalResult.isValid,
        invalidationReason: evalResult.invalidationReason,
        issuedByUid: row.issued_by_uid,
        issuedByName: row.issued_by_name,
        issuedAt: Number(row.issued_at),
      },
    });
  });

  // =========================================================================
  // PUBLIC OFFICIAL CERTIFICATE VERIFICATION (Institution & Student Certs)
  // =========================================================================
  app.post('/api/public/verify-certificate', authRateLimiter, (req, res) => {
    const rawQuery = String(req.body?.query || req.body?.certNo || '').trim().toUpperCase();
    if (!rawQuery || rawQuery.length > 48 || !/^[A-Z0-9-]+$/.test(rawQuery)) {
      return res.status(400).json({
        error:
          'Enter a valid Certificate Number (e.g. EDU-CERT-2026-4102) or Verification Code (e.g. VRF-ALN26X).',
      });
    }

    // 1. Check Official Founder Institution Partner & Plan Certificates
    const instCert: any = db
      .prepare(
        `SELECT * FROM institution_certificates
         WHERE UPPER(cert_no) = ? OR UPPER(verification_code) = ?
         LIMIT 1`
      )
      .get(rawQuery, rawQuery);

    if (instCert) {
      const instRow: any = db
        .prepare('SELECT id, name, status FROM institutes WHERE id = ?')
        .get(instCert.institute_id);

      let isValid = true;
      let invalidationReason = '';

      if (instCert.status !== 'active') {
        isValid = false;
        invalidationReason = 'This institution certificate was revoked by Platform Admin.';
      } else if (!instRow || instRow.status !== 'approved') {
        isValid = false;
        invalidationReason =
          instRow?.status === 'rejected'
            ? 'The certified institution is currently suspended or rejected.'
            : 'The certified institution is currently inactive or pending approval.';
      } else if (instCert.valid_until) {
        const expMs = new Date(`${instCert.valid_until}T23:59:59Z`).getTime();
        if (Number.isFinite(expMs) && expMs < Date.now()) {
          isValid = false;
          invalidationReason = `Certificate validity period expired on ${instCert.valid_until}.`;
        }
      }

      // Privacy-safe projection (omits internal bill_id, UIDs, and billing amounts)
      return res.json({
        found: true,
        certificateKind: 'institution',
        isValid,
        statusLabel: isValid
          ? 'VALID & VERIFIED INSTITUTION CERTIFICATE'
          : 'INVALID / REVOKED CERTIFICATE',
        invalidationReason,
        verifiedAt: Date.now(),
        institutionCertificate: {
          id: instCert.id,
          certNo: instCert.cert_no,
          verificationCode: instCert.verification_code,
          instituteId: instCert.institute_id,
          instituteName: instCert.institute_name,
          principalName: instCert.principal_name || '',
          instituteAddress: instCert.institute_address || '',
          billId: null,
          certificateTitle: instCert.certificate_title,
          planName: instCert.plan_name,
          summaryText: instCert.summary_text || '',
          validFrom: instCert.valid_from || '',
          validUntil: instCert.valid_until || '',
          issuedByUid: '',
          issuedByName: instCert.issued_by_name,
          status: isValid ? 'active' : 'revoked',
          issuedAt: Number(instCert.issued_at),
        },
      });
    }

    // 2. Check Student Academic / Course Completion Certificates
    const studentCert: any = db
      .prepare(
        `SELECT * FROM certificates
         WHERE UPPER(verification_code) = ? OR UPPER(id) = ?
         LIMIT 1`
      )
      .get(rawQuery, rawQuery);

    if (studentCert) {
      const instRow: any = studentCert.institute_id
        ? db
            .prepare('SELECT id, name, status FROM institutes WHERE id = ?')
            .get(studentCert.institute_id)
        : null;

      const isValid = !instRow || instRow.status !== 'rejected';
      const invalidationReason = isValid
        ? ''
        : 'The issuing institution is currently suspended or rejected.';

      return res.json({
        found: true,
        certificateKind: 'student',
        isValid,
        statusLabel: isValid
          ? 'VALID & VERIFIED ACADEMIC CERTIFICATE'
          : 'INVALID / SUSPENDED ISSUER CERTIFICATE',
        invalidationReason,
        verifiedAt: Date.now(),
        studentCertificate: {
          id: studentCert.id,
          verificationCode: studentCert.verification_code,
          studentName: studentCert.student_name,
          instituteName: instRow?.name || 'EDU by DeenJourney',
          title: studentCert.title,
          category: studentCert.category || 'Course Completion',
          description: studentCert.description || '',
          issuedByName: studentCert.issued_by_name || 'Authorized Educator',
          issuedAt: Number(studentCert.issued_at),
        },
      });
    }

    return res.status(404).json({
      found: false,
      isValid: false,
      error:
        'No official EDU by DeenJourney certificate matches that Certificate Number or Verification Code.',
    });
  });

  // =========================================================================
  // MULTI-STAGE LOGIN APPROVAL WORKFLOW (Teacher -> Institution -> Founder)
  // =========================================================================
  // Require password verification on tracking lookups (reject unauthenticated GET)
  app.get('/api/approvals/track', authRateLimiter, (_req, res) => {
    return res.status(400).json({
      error: 'Security check required: please enter both your Tracking ID and account password to view status, ID card details, and letters.',
    });
  });

  // Secure Password-Protected Tracking Lookup (Tracking ID + Account Password)
  app.post('/api/approvals/track', authRateLimiter, (req, res) => {
    const raw = String(req.body?.trackingId || '').trim().toUpperCase();
    const password = String(req.body?.password || '');
    if (!raw || raw.length > 32 || !/^[A-Z0-9-]+$/.test(raw)) {
      return res.status(400).json({
        error: 'Please enter a valid Tracking ID (for example: TRK-INST-XXXXXX, TRK-TCHR-XXXXXX, TRK-STUD-XXXXXX, or OFR-2026-XXXXX).',
      });
    }
    if (!password) {
      return res.status(400).json({
        error: 'Please enter your registered account password to securely unlock tracking details.',
      });
    }

    const row: any = db
      .prepare('SELECT * FROM login_approval_requests WHERE UPPER(tracking_id) = ? LIMIT 1')
      .get(raw);

    if (!row) {
      // Also check Teacher Hiring Offer Letters (OFR-YYYY-XXXXX)
      const offer: any = db
        .prepare('SELECT * FROM teacher_hiring_offers WHERE UPPER(offer_code) = ? LIMIT 1')
        .get(raw);

      if (!offer) {
        return res.status(401).json({
          error:
            'Invalid Tracking ID or password. Please double-check both and try again.',
        });
      }

      // Verify password against either the offered teacher or hiring institute admin
      const offerTeacher: any = db
        .prepare('SELECT password_hash FROM users WHERE id = ?')
        .get(offer.teacher_user_id);
      const offerInstAdmin: any = db
        .prepare(
          `SELECT u.password_hash FROM institutes i
           JOIN users u ON u.id = i.admin_user_id
           WHERE i.id = ?`
        )
        .get(offer.institute_id);
      const validOfferPass =
        (offerTeacher?.password_hash && verifyPassword(password, offerTeacher.password_hash)) ||
        (offerInstAdmin?.password_hash && verifyPassword(password, offerInstAdmin.password_hash));
      if (!validOfferPass) {
        return res.status(401).json({
          error: 'Invalid Tracking ID or password. Please verify your registered account password.',
        });
      }

      const instRow: any = db
        .prepare('SELECT status FROM institutes WHERE id = ?')
        .get(offer.institute_id);
      const paymentsCountRow: any = db
        .prepare('SELECT COUNT(*) AS c FROM teacher_salary_payments WHERE offer_id = ?')
        .get(offer.id);

      const offerStatus = String(offer.status || 'pending_founder');
      const currentStage: 'teacher' | 'institute' | 'founder' | 'approved' | 'rejected' =
        offerStatus === 'accepted'
          ? 'approved'
          : offerStatus === 'pending_teacher'
          ? 'teacher'
          : offerStatus === 'pending_founder'
          ? 'founder'
          : 'rejected';

      const teacherStageStatus: 'waiting' | 'pending' | 'approved' | 'rejected' =
        offer.teacher_status === 'accepted'
          ? 'approved'
          : offer.teacher_status === 'declined'
          ? 'rejected'
          : offer.teacher_status === 'pending'
          ? 'pending'
          : offerStatus === 'cancelled' || offerStatus === 'rejected_by_founder'
          ? 'rejected'
          : 'waiting';

      const founderStageStatus: 'waiting' | 'pending' | 'approved' | 'rejected' =
        offer.founder_status === 'approved'
          ? 'approved'
          : offer.founder_status === 'rejected'
          ? 'rejected'
          : 'pending';

      let statusSummary = '';
      if (offerStatus === 'pending_founder') {
        statusSummary = `Offer Letter issued by ${offer.institute_name} for ${offer.role_title}. Waiting for Founder / Admin approval before delivery to ${offer.teacher_name}.`;
      } else if (offerStatus === 'pending_teacher') {
        statusSummary = `Approved by Founder / Admin. Official Offer Letter has been delivered to ${offer.teacher_name} and is awaiting Teacher acceptance.`;
      } else if (offerStatus === 'accepted') {
        statusSummary = `Offer Letter accepted by ${offer.teacher_name}. Teacher is now officially hired and affiliated with ${offer.institute_name}.`;
      } else if (offerStatus === 'rejected_by_founder') {
        statusSummary = `This hiring offer from ${offer.institute_name} was not approved by the Founder / Admin.`;
      } else if (offerStatus === 'declined') {
        statusSummary = `This Admin-approved Offer Letter was declined by ${offer.teacher_name}.`;
      } else {
        statusSummary = `This hiring offer was closed because the teacher accepted another institutional offer.`;
      }

      const rejectionReason =
        currentStage === 'rejected'
          ? String(offer.founder_notes || offer.teacher_notes || '').slice(0, 300)
          : '';

      const timeline: {
        id: string;
        actorRole: string;
        fromStage: string;
        toStage: string;
        decision: string;
        createdAt: number;
      }[] = [];

      timeline.push({
        id: `${offer.id}_created`,
        actorRole: 'institute',
        fromStage: '',
        toStage: 'founder',
        decision: 'offer_submitted',
        createdAt: Number(offer.created_at),
      });

      if (offer.founder_reviewed_at) {
        timeline.push({
          id: `${offer.id}_founder`,
          actorRole: 'founder',
          fromStage: 'founder',
          toStage: offer.founder_status === 'approved' ? 'teacher' : 'rejected',
          decision: offer.founder_status === 'approved' ? 'offer_founder_approved' : 'offer_founder_rejected',
          createdAt: Number(offer.founder_reviewed_at),
        });
      }

      if (offer.teacher_responded_at) {
        timeline.push({
          id: `${offer.id}_teacher`,
          actorRole: 'teacher',
          fromStage: 'teacher',
          toStage: offer.teacher_status === 'accepted' ? 'approved' : 'rejected',
          decision:
            offer.teacher_status === 'accepted'
              ? 'offer_teacher_accepted'
              : offerStatus === 'cancelled'
              ? 'offer_cancelled'
              : 'offer_teacher_declined',
          createdAt: Number(offer.teacher_responded_at),
        });
      }

      timeline.sort((a, b) => b.createdAt - a.createdAt);

      return res.json({
        tracking: {
          trackingId: offer.offer_code,
          trackingType: 'offer_letter',
          role: 'offer_letter',
          applicantName: offer.teacher_name,
          maskedEmail: maskEmailForTracking(offer.teacher_email),
          requestedInstituteName: offer.institute_name || '',
          requestedInstituteStatus: (instRow?.status || 'approved') as 'pending' | 'approved' | 'rejected',
          currentStage,
          accountActive: offerStatus === 'accepted',
          statusSummary,
          rejectionReason,
          teacherStatus: teacherStageStatus,
          teacherApprovedAt: offer.teacher_responded_at ? Number(offer.teacher_responded_at) : null,
          instituteStatus: 'approved',
          instituteApprovedAt: Number(offer.created_at),
          founderStatus: founderStageStatus,
          founderApprovedAt: offer.founder_reviewed_at ? Number(offer.founder_reviewed_at) : null,
          hasIdCard: true,
          hasApprovalLetter: Boolean(offer.offer_letter_text),
          offerDetails: {
            roleTitle: offer.role_title,
            subjects: offer.subjects || '',
            monthlySalary: Number(offer.monthly_salary || 0),
            currency: offer.currency || 'INR',
            joiningDate: offer.joining_date || '',
            offerStatus,
            founderApprovedName: offer.founder_reviewed_name || '',
            paymentsCount: Number(paymentsCountRow?.c || 0),
          },
          timeline,
          createdAt: Number(offer.created_at),
          updatedAt: Number(offer.updated_at),
        },
      });
    }

    const userRow: any = db
      .prepare('SELECT id, name, email, password_hash, status, institute_id, suspension_reason FROM users WHERE id = ?')
      .get(row.user_id);

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({
        error: 'Invalid Tracking ID or password. Please check your Tracking ID and account password.',
      });
    }

    let requestedInstituteStatus: 'pending' | 'approved' | 'rejected' | null = null;
    let instFullRow: any = null;
    const effectiveInstId = row.requested_institute_id || userRow?.institute_id || null;
    if (effectiveInstId) {
      instFullRow = db
        .prepare('SELECT * FROM institutes WHERE id = ?')
        .get(effectiveInstId);
      if (instFullRow?.status) requestedInstituteStatus = instFullRow.status;
    } else if (row.role === 'institute') {
      instFullRow = db
        .prepare('SELECT * FROM institutes WHERE admin_user_id = ? LIMIT 1')
        .get(row.user_id);
      if (instFullRow?.status) requestedInstituteStatus = instFullRow.status;
    }

    const userActive = userRow?.status === 'active';
    const instReady =
      row.role === 'institute' || (row.role === 'teacher' && Boolean(effectiveInstId))
        ? requestedInstituteStatus === 'approved'
        : true;
    const accountActive = Boolean(userActive && instReady && row.current_stage === 'approved');

    let statusSummary = '';
    if (accountActive) {
      statusSummary = `Approved and active. You can sign in to the ${row.role} portal now.`;
    } else if (row.current_stage === 'approved' && !accountActive) {
      statusSummary =
        requestedInstituteStatus && requestedInstituteStatus !== 'approved'
          ? `Your linked institution is currently ${requestedInstituteStatus}. Your account will activate once the Founder approves the institution.`
          : userRow.suspension_reason
          ? `Your account is currently inactive: ${userRow.suspension_reason}`
          : 'Your account is currently suspended or deactivated.';
    } else {
      statusSummary = getPendingStageMessage(row.role, row);
    }

    const rejectionReason =
      row.current_stage === 'rejected'
        ? String(row.founder_notes || row.institute_notes || row.teacher_notes || 'Application was not approved by the reviewer.').slice(0, 400)
        : !userActive && userRow.suspension_reason
        ? String(userRow.suspension_reason).slice(0, 400)
        : '';

    // Official Photo ID Card status for Students, Teachers & Institutions
    let officialIdCard: {
      status: 'valid' | 'invalid' | 'not_issued';
      invalidationReason: string;
      card: ReturnType<typeof serializeIdCard> | null;
    } | null = null;

    // Official Institution Registration Letter & Founder Partner Certificate for Institutions
    let institutionRegistrationLetter: {
      letterNo: string;
      trackingId: string;
      instituteName: string;
      adminName: string;
      adminEmail: string;
      phone: string;
      address: string;
      plan: string;
      status: 'pending' | 'approved' | 'rejected';
      rejectionReason: string;
      submittedAt: number;
      reviewedAt: number | null;
    } | null = null;

    let founderCertificate: any = null;

    if (row.role === 'institute') {
      const instStatus: 'pending' | 'approved' | 'rejected' =
        row.current_stage === 'rejected' || requestedInstituteStatus === 'rejected'
          ? 'rejected'
          : accountActive
          ? 'approved'
          : 'pending';

      const targetInstId = instFullRow?.id || effectiveInstId;
      if (instStatus === 'approved' && targetInstId) {
        ensureInstituteWelcomeCredentials(targetInstId);
      }

      institutionRegistrationLetter = {
        letterNo: `EDU-REG-${String(row.tracking_id || '').slice(-6) || '000001'}`,
        trackingId: row.tracking_id,
        instituteName: instFullRow?.name || row.requested_institute_name || row.applicant_name,
        adminName: instFullRow?.admin_name || row.applicant_name,
        adminEmail: instFullRow?.admin_email || row.applicant_email,
        phone: instFullRow?.phone || '',
        address: instFullRow?.address || '',
        plan: instFullRow?.plan || 'free',
        status: instStatus,
        rejectionReason,
        submittedAt: Number(row.created_at),
        reviewedAt: row.founder_approved_at ? Number(row.founder_approved_at) : null,
      };

      if (targetInstId) {
        const certRow: any = db
          .prepare(
            'SELECT * FROM institution_certificates WHERE institute_id = ? ORDER BY issued_at DESC LIMIT 1'
          )
          .get(targetInstId);
        if (certRow) {
          founderCertificate = {
            id: certRow.id,
            certNo: certRow.cert_no,
            verificationCode: certRow.verification_code,
            instituteId: certRow.institute_id,
            instituteName: certRow.institute_name,
            principalName: certRow.principal_name || '',
            instituteAddress: certRow.institute_address || '',
            billId: certRow.bill_id || null,
            certificateTitle: certRow.certificate_title,
            planName: certRow.plan_name,
            summaryText: certRow.summary_text || '',
            validFrom: certRow.valid_from || '',
            validUntil: certRow.valid_until || '',
            issuedByUid: certRow.issued_by_uid,
            issuedByName: certRow.issued_by_name,
            status: certRow.status,
            issuedAt: Number(certRow.issued_at),
          };
        }
      }
    }

    if (row.role === 'student' || row.role === 'teacher' || row.role === 'institute') {
      const cardRow: any = db
        .prepare(
          'SELECT * FROM official_id_cards WHERE user_id = ? ORDER BY issued_at DESC LIMIT 1'
        )
        .get(row.user_id);

      if (cardRow) {
        const serialized = serializeIdCard(cardRow);
        officialIdCard = {
          status: serialized.isValid ? 'valid' : 'invalid',
          invalidationReason: serialized.invalidationReason,
          card: serialized,
        };
      } else {
        officialIdCard = {
          status: 'not_issued',
          invalidationReason:
            row.current_stage === 'rejected'
              ? 'Account application was rejected.'
              : !userActive && row.current_stage === 'approved'
              ? userRow.suspension_reason || 'Account deactivated or removed.'
              : 'Official App Photo ID Card will be issued automatically once your account is approved.',
          card: null,
        };
      }
    }

    const auditRows: any[] = db
      .prepare(
        `SELECT id, actor_role, from_stage, to_stage, decision, created_at
         FROM approval_audit_log
         WHERE request_id = ?
         ORDER BY created_at DESC
         LIMIT 15`
      )
      .all(row.id);

    return res.json({
      tracking: {
        trackingId: row.tracking_id,
        role: row.role,
        applicantName: row.applicant_name,
        maskedEmail: maskEmailForTracking(row.applicant_email),
        requestedInstituteName: instFullRow?.name || row.requested_institute_name || '',
        requestedInstituteStatus,
        currentStage: row.current_stage,
        accountActive,
        statusSummary,
        rejectionReason,
        teacherStatus: row.teacher_status,
        teacherApprovedAt: row.teacher_approved_at ? Number(row.teacher_approved_at) : null,
        instituteStatus: row.institute_status,
        instituteApprovedAt: row.institute_approved_at ? Number(row.institute_approved_at) : null,
        founderStatus: row.founder_status,
        founderApprovedAt: row.founder_approved_at ? Number(row.founder_approved_at) : null,
        hasIdCard: Boolean(row.id_card_file),
        hasApprovalLetter: Boolean(row.approval_letter_file || row.teacher_approval_letter),
        officialIdCard,
        institutionRegistrationLetter,
        founderCertificate,
        timeline: auditRows.map((a) => ({
          id: a.id,
          actorRole: a.actor_role,
          fromStage: a.from_stage || '',
          toStage: a.to_stage,
          decision: a.decision,
          createdAt: Number(a.created_at),
        })),
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at),
      },
    });
  });

  app.get('/api/approvals', requireRole('teacher', 'institute', 'founder'), enforceRoleDataFilter(), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    let rows: any[] = [];

    if (u.role === 'founder') {
      rows = db
        .prepare(
          `SELECT * FROM login_approval_requests
           ORDER BY
             CASE current_stage
               WHEN 'founder' THEN 0
               WHEN 'institute' THEN 1
               WHEN 'teacher' THEN 2
               WHEN 'approved' THEN 3
               ELSE 4
             END,
             updated_at DESC
           LIMIT 300`
        )
        .all();
    } else if (u.role === 'institute') {
      rows = db
        .prepare(
          `SELECT * FROM login_approval_requests
           WHERE (
             role = 'teacher'
             OR (role = 'student' AND teacher_status = 'approved')
           )
             AND (
               requested_institute_id = ?
               OR requested_institute_id IS NULL
               OR institute_approved_by = ?
             )
           ORDER BY
             CASE current_stage WHEN 'institute' THEN 0 WHEN 'founder' THEN 1 ELSE 2 END,
             updated_at DESC
           LIMIT 200`
        )
        .all(u.instituteId || '__none__', u.uid);
    } else if (u.role === 'teacher') {
      rows = db
        .prepare(
          `SELECT * FROM login_approval_requests
           WHERE role = 'student'
             AND (
               requested_teacher_uid = ?
               OR teacher_approved_by = ?
               OR (requested_teacher_uid IS NULL AND (requested_institute_id = ? OR requested_institute_id IS NULL OR ? IS NULL))
             )
           ORDER BY
             CASE current_stage WHEN 'teacher' THEN 0 WHEN 'institute' THEN 1 WHEN 'founder' THEN 2 ELSE 3 END,
             updated_at DESC
           LIMIT 200`
        )
        .all(u.uid, u.uid, u.instituteId || '__none__', u.instituteId || null);
    }

    const requests = rows.map((r) => serializeApprovalRequest(r, true, true));
    const counts = {
      pendingMyAction: requests.filter((r) => {
        if (!r) return false;
        if (u.role === 'teacher') return r.currentStage === 'teacher';
        if (u.role === 'institute') return r.currentStage === 'institute';
        return r.currentStage === 'founder';
      }).length,
      total: requests.length,
    };

    return res.json({ requests, counts });
  });

  // Stage 1: Teacher reviews Student ID Card, generates/attaches Teacher Request to Admin Approval Letter, and approves/rejects
  app.post(
    '/api/approvals/:id/teacher-review',
    requireRole('teacher', 'founder'),
    (req: AuthedRequest, res) => {
      const u = req.authUser!;
      const id = String(req.params.id || '');
      const row: any = db.prepare('SELECT * FROM login_approval_requests WHERE id = ?').get(id);
      if (!row) return res.status(404).json({ error: 'Approval request not found.' });
      if (row.role !== 'student') {
        return res.status(400).json({ error: 'Stage 1 Teacher review applies only to student registrations.' });
      }
      if (row.current_stage !== 'teacher') {
        return res.status(400).json({ error: 'This student request is not currently awaiting Stage 1 Teacher review.' });
      }
      if (
        u.role === 'teacher' &&
        row.requested_teacher_uid &&
        row.requested_teacher_uid !== u.uid
      ) {
        return res.status(403).json({ error: 'This student request is assigned to another teacher.' });
      }

      const {
        decision,
        approvalLetterText = '',
        approvalLetterFileName = '',
        approvalLetterDataBase64 = '',
        notes = '',
      } = req.body || {};

      if (!['approve', 'reject'].includes(String(decision))) {
        return res.status(400).json({ error: 'Decision must be "approve" or "reject".' });
      }

      const now = Date.now();
      const cleanNotes = String(notes || '').trim().slice(0, 1000);

      if (decision === 'approve') {
        const cleanLetter = String(approvalLetterText || '').trim().slice(0, 6000);
        let savedLetterFile: { storedName: string; safeName: string } | null = null;
        if (approvalLetterDataBase64 && approvalLetterFileName) {
          try {
            savedLetterFile = saveApprovalDocument(
              String(approvalLetterFileName),
              String(approvalLetterDataBase64)
            );
          } catch (err: any) {
            return res.status(400).json({ error: err?.message || 'Invalid approval letter file.' });
          }
        }
        if (cleanLetter.length < 20 && !savedLetterFile && !row.approval_letter_file) {
          return res.status(400).json({
            error:
              'Please generate or attach the "Teacher Request to Admin Approval Letter" before approving Stage 1.',
          });
        }

        // If teacher belongs to an approved institute and student didn't pick one, route to teacher's institute
        let nextInstId = row.requested_institute_id || null;
        let nextInstName = row.requested_institute_name || '';
        if (!nextInstId && u.instituteId) {
          const instRow: any = db.prepare('SELECT id, name FROM institutes WHERE id = ?').get(u.instituteId);
          if (instRow) {
            nextInstId = instRow.id;
            nextInstName = instRow.name;
          }
        }

        const tx = db.transaction(() => {
          db.prepare(
            `UPDATE login_approval_requests
             SET teacher_status = 'approved',
                 teacher_approved_by = ?,
                 teacher_approved_name = ?,
                 teacher_approved_at = ?,
                 teacher_notes = ?,
                 teacher_approval_letter = ?,
                 approval_letter_file = COALESCE(?, approval_letter_file),
                 approval_letter_name = COALESCE(?, approval_letter_name),
                 requested_institute_id = ?,
                 requested_institute_name = ?,
                 institute_status = 'pending',
                 current_stage = 'institute',
                 updated_at = ?
             WHERE id = ?`
          ).run(
            u.uid,
            u.name,
            now,
            cleanNotes,
            cleanLetter || row.teacher_approval_letter || '',
            savedLetterFile ? savedLetterFile.storedName : null,
            savedLetterFile ? savedLetterFile.safeName : null,
            nextInstId,
            nextInstName,
            now,
            id
          );

          logApprovalTransition({
            requestId: id,
            userId: row.user_id,
            role: row.role,
            actorUid: u.uid,
            actorRole: u.role,
            actorName: u.name,
            fromStage: 'teacher',
            toStage: 'institute',
            decision: 'approved',
            notes: cleanNotes,
            createdAt: now,
          });

          if (nextInstId) {
            const inst: any = db.prepare('SELECT admin_user_id FROM institutes WHERE id = ?').get(nextInstId);
            if (inst?.admin_user_id) {
              createNotification(
                inst.admin_user_id,
                'Stage 2 Student Login Verification Ready',
                `Teacher ${u.name} approved ${row.applicant_name} and attached the Approval Letter. Ready for Institution verification.`,
                'registration'
              );
            }
          } else {
            const instAdmins: any[] = db
              .prepare("SELECT id FROM users WHERE role = 'institute' AND status = 'active' LIMIT 10")
              .all();
            for (const adm of instAdmins) {
              createNotification(
                adm.id,
                'Stage 2 Student Login Verification Ready',
                `Teacher ${u.name} approved ${row.applicant_name} and attached the Approval Letter.`,
                'registration'
              );
            }
          }
        });
        tx();
      } else {
        const tx = db.transaction(() => {
          db.prepare(
            `UPDATE login_approval_requests
             SET teacher_status = 'rejected',
                 teacher_approved_by = ?,
                 teacher_approved_name = ?,
                 teacher_approved_at = ?,
                 teacher_notes = ?,
                 current_stage = 'rejected',
                 updated_at = ?
             WHERE id = ?`
          ).run(u.uid, u.name, now, cleanNotes || 'Rejected at Stage 1 by Teacher.', now, id);
          db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(row.user_id);
          logApprovalTransition({
            requestId: id,
            userId: row.user_id,
            role: row.role,
            actorUid: u.uid,
            actorRole: u.role,
            actorName: u.name,
            fromStage: 'teacher',
            toStage: 'rejected',
            decision: 'rejected',
            notes: cleanNotes || 'Rejected at Stage 1 by Teacher.',
            createdAt: now,
          });
        });
        tx();
      }

      const updated = db.prepare('SELECT * FROM login_approval_requests WHERE id = ?').get(id);
      return res.json({ ok: true, request: serializeApprovalRequest(updated, true, true) });
    }
  );

  // Institution Review: Stage 1 for Teachers (Teacher -> Institution -> Founder) and Stage 2 for Students (after Teacher)
  app.post(
    '/api/approvals/:id/institute-review',
    requireRole('institute', 'founder'),
    (req: AuthedRequest, res) => {
      const u = req.authUser!;
      const id = String(req.params.id || '');
      const row: any = db.prepare('SELECT * FROM login_approval_requests WHERE id = ?').get(id);
      if (!row) return res.status(404).json({ error: 'Approval request not found.' });
      if (row.role !== 'student' && row.role !== 'teacher') {
        return res.status(400).json({ error: 'Institution review applies to teacher and student registrations.' });
      }
      if (row.role === 'student' && (row.teacher_status !== 'approved' || row.current_stage !== 'institute')) {
        return res.status(400).json({
          error: 'Stage 1 Teacher approval must be completed before Stage 2 Institution review.',
        });
      }
      if (row.role === 'teacher' && row.current_stage !== 'institute') {
        return res.status(400).json({
          error: 'This teacher request is not currently awaiting Stage 1 Institution review.',
        });
      }
      if (
        u.role === 'institute' &&
        row.requested_institute_id &&
        row.requested_institute_id !== u.instituteId
      ) {
        return res.status(403).json({ error: `This ${row.role} request belongs to another institution.` });
      }

      const { decision, notes = '' } = req.body || {};
      if (!['approve', 'reject'].includes(String(decision))) {
        return res.status(400).json({ error: 'Decision must be "approve" or "reject".' });
      }

      const now = Date.now();
      const cleanNotes = String(notes || '').trim().slice(0, 1000);

      if (decision === 'approve') {
        const verifiedInstId = u.role === 'institute' ? u.instituteId : row.requested_institute_id || null;
        let verifiedInstName = row.requested_institute_name || '';
        if (verifiedInstId) {
          const instRow: any = db.prepare('SELECT name FROM institutes WHERE id = ?').get(verifiedInstId);
          if (instRow?.name) verifiedInstName = instRow.name;
        }

        const tx = db.transaction(() => {
          db.prepare(
            `UPDATE login_approval_requests
             SET institute_status = 'approved',
                 institute_approved_by = ?,
                 institute_approved_name = ?,
                 institute_approved_at = ?,
                 institute_notes = ?,
                 requested_institute_id = ?,
                 requested_institute_name = ?,
                 founder_status = 'pending',
                 current_stage = 'founder',
                 updated_at = ?
             WHERE id = ?`
          ).run(
            u.uid,
            verifiedInstName || u.name,
            now,
            cleanNotes,
            verifiedInstId,
            verifiedInstName,
            now,
            id
          );

          logApprovalTransition({
            requestId: id,
            userId: row.user_id,
            role: row.role,
            actorUid: u.uid,
            actorRole: u.role,
            actorName: verifiedInstName || u.name,
            fromStage: 'institute',
            toStage: 'founder',
            decision: 'approved',
            notes: cleanNotes,
            createdAt: now,
          });

          const founder: any = db.prepare("SELECT id FROM users WHERE role = 'founder' LIMIT 1").get();
          if (founder) {
            createNotification(
              founder.id,
              row.role === 'teacher'
                ? 'Stage 2 Teacher Approval Ready for Founder'
                : 'Stage 3 Student ID Card Final Approval Ready',
              row.role === 'teacher'
                ? `Teacher ${row.applicant_name} was approved by ${verifiedInstName || 'Institution'} (Stage 1) and awaits Founder/Admin final approval.`
                : `${row.applicant_name} passed Teacher (Stage 1) and Institution (Stage 2) review and awaits Founder ID Card verification.`,
              'registration'
            );
          }
        });
        tx();
      } else {
        const tx = db.transaction(() => {
          db.prepare(
            `UPDATE login_approval_requests
             SET institute_status = 'rejected',
                 institute_approved_by = ?,
                 institute_approved_name = ?,
                 institute_approved_at = ?,
                 institute_notes = ?,
                 current_stage = 'rejected',
                 updated_at = ?
             WHERE id = ?`
          ).run(
            u.uid,
            u.name,
            now,
            cleanNotes || `Rejected by Institution during ${row.role === 'teacher' ? 'Stage 1' : 'Stage 2'} review.`,
            now,
            id
          );
          db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(row.user_id);
          logApprovalTransition({
            requestId: id,
            userId: row.user_id,
            role: row.role,
            actorUid: u.uid,
            actorRole: u.role,
            actorName: u.name,
            fromStage: 'institute',
            toStage: 'rejected',
            decision: 'rejected',
            notes: cleanNotes || `Rejected by Institution during ${row.role === 'teacher' ? 'Stage 1' : 'Stage 2'} review.`,
            createdAt: now,
          });
        });
        tx();
      }

      const updated = db.prepare('SELECT * FROM login_approval_requests WHERE id = ?').get(id);
      return res.json({ ok: true, request: serializeApprovalRequest(updated, true, true) });
    }
  );

  // Final Founder / Admin Approval: Stage 3 for Students, Stage 2 for Teachers (after Institution), Direct for Institutions
  app.post('/api/approvals/:id/founder-review', requireRole('founder'), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const id = String(req.params.id || '');
    const row: any = db.prepare('SELECT * FROM login_approval_requests WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Approval request not found.' });

    if (row.role === 'student') {
      if (row.teacher_status !== 'approved' || row.institute_status !== 'approved' || row.current_stage !== 'founder') {
        return res.status(400).json({
          error:
            'Student must complete Stage 1 (Teacher Approval & Letter) and Stage 2 (Institution Approval) before Stage 3 Founder final approval.',
        });
      }
    } else if (row.role === 'teacher') {
      if (row.institute_status !== 'approved' || row.current_stage !== 'founder') {
        return res.status(400).json({
          error:
            'Teacher must first receive Stage 1 Institution approval before Stage 2 Founder/Admin final approval.',
        });
      }
    } else if (row.current_stage !== 'founder') {
      return res.status(400).json({ error: 'This request is not awaiting Founder review.' });
    }

    const { decision, notes = '' } = req.body || {};
    if (!['approve', 'reject'].includes(String(decision))) {
      return res.status(400).json({ error: 'Decision must be "approve" or "reject".' });
    }

    // SQL Consistency Check: When approving a Teacher or Student linked to an Institution,
    // that Institution MUST already be approved by the Founder before the account can become active.
    let verifiedInstId: string | null = null;
    if (decision === 'approve' && (row.role === 'teacher' || row.role === 'student')) {
      if (row.requested_institute_id) {
        const instRow: any = db
          .prepare('SELECT id, name, status FROM institutes WHERE id = ?')
          .get(row.requested_institute_id);
        if (!instRow) {
          return res.status(400).json({
            error: 'Linked institution record no longer exists in SQL. Cannot activate account.',
          });
        }
        if (instRow.status !== 'approved') {
          return res.status(400).json({
            error: `Institution "${instRow.name}" is currently ${instRow.status}. The Founder must approve the Institution first before activating this ${row.role} account.`,
          });
        }
        verifiedInstId = instRow.id;
      }
    }

    const now = Date.now();
    const cleanNotes = String(notes || '').trim().slice(0, 1000);

    if (decision === 'approve') {
      const tx = db.transaction(() => {
        db.prepare(
          `UPDATE login_approval_requests
           SET founder_status = 'approved',
               founder_approved_by = ?,
               founder_approved_name = ?,
               founder_approved_at = ?,
               founder_notes = ?,
               current_stage = 'approved',
               updated_at = ?
           WHERE id = ?`
        ).run(u.uid, u.name, now, cleanNotes, now, id);

        if (row.role === 'institute') {
          db.prepare("UPDATE institutes SET status = 'approved' WHERE admin_user_id = ?").run(row.user_id);
          db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(row.user_id);
        } else {
          db.prepare(
            "UPDATE users SET status = 'active', institute_id = COALESCE(institute_id, ?) WHERE id = ?"
          ).run(verifiedInstId, row.user_id);
        }

        logApprovalTransition({
          requestId: id,
          userId: row.user_id,
          role: row.role,
          actorUid: u.uid,
          actorRole: 'founder',
          actorName: u.name,
          fromStage: 'founder',
          toStage: 'approved',
          decision: 'approved',
          notes: cleanNotes,
          createdAt: now,
        });

        createNotification(
          row.user_id,
          'Login Account Approved',
          'Your Institution ID Card and verification documents have been approved by the Founder. You can now sign in to EDU by DeenJourney.',
          'registration'
        );
      });
      tx();
      if (row.role === 'institute') {
        const approvedInst: any = db
          .prepare('SELECT id FROM institutes WHERE admin_user_id = ? LIMIT 1')
          .get(row.user_id);
        if (approvedInst?.id) {
          ensureInstituteWelcomeCredentials(approvedInst.id, { uid: u.uid, name: u.name });
        }
      }
    } else {
      const tx = db.transaction(() => {
        db.prepare(
          `UPDATE login_approval_requests
           SET founder_status = 'rejected',
               founder_approved_by = ?,
               founder_approved_name = ?,
               founder_approved_at = ?,
               founder_notes = ?,
               current_stage = 'rejected',
               updated_at = ?
           WHERE id = ?`
        ).run(u.uid, u.name, now, cleanNotes || 'Rejected by Founder after ID Card verification.', now, id);

        db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(row.user_id);
        if (row.role === 'institute') {
          const instRow: any = db
            .prepare('SELECT id FROM institutes WHERE admin_user_id = ?')
            .get(row.user_id);
          db.prepare("UPDATE institutes SET status = 'rejected' WHERE admin_user_id = ?").run(row.user_id);
          if (instRow?.id) {
            // Keep SQL consistent: no teacher linked to a rejected institution can remain active
            db.prepare(
              "UPDATE users SET status = 'suspended' WHERE institute_id = ? AND role = 'teacher' AND status = 'active'"
            ).run(instRow.id);
          }
        }

        logApprovalTransition({
          requestId: id,
          userId: row.user_id,
          role: row.role,
          actorUid: u.uid,
          actorRole: 'founder',
          actorName: u.name,
          fromStage: 'founder',
          toStage: 'rejected',
          decision: 'rejected',
          notes: cleanNotes || 'Rejected by Founder after ID Card verification.',
          createdAt: now,
        });
      });
      tx();
    }

    const updated = db.prepare('SELECT * FROM login_approval_requests WHERE id = ?').get(id);
    return res.json({ ok: true, request: serializeApprovalRequest(updated, true, true) });
  });

  // Parent Login via Student's Unique Parent Access Key (Read-Only Report Portal)
  app.post('/api/auth/parent-login', authRateLimiter, (req, res) => {
    const rawKey = String(req.body?.parentKey || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
    if (!rawKey || rawKey.length < 6) {
      return res.status(400).json({ error: 'Please enter a valid unique Parent Access Key.' });
    }

    // Normalize both "PRT-XXXX-XXXX" and "PRTXXXXXXXX"
    const normalizedKey = rawKey.includes('-')
      ? rawKey
      : rawKey.startsWith('PRT') && rawKey.length === 11
      ? `PRT-${rawKey.slice(3, 7)}-${rawKey.slice(7, 11)}`
      : rawKey;

    const student: any = db
      .prepare("SELECT * FROM users WHERE role = 'student' AND parent_access_key = ?")
      .get(normalizedKey);

    if (!student) {
      return res.status(401).json({
        error: 'Invalid Parent Access Key. Please check the unique key on your child’s Student Dashboard.',
      });
    }
    if (student.status === 'suspended') {
      return res.status(403).json({ error: 'This student account is currently suspended.' });
    }

    let instituteName = '';
    if (student.institute_id) {
      const inst: any = db.prepare('SELECT name FROM institutes WHERE id = ?').get(student.institute_id);
      instituteName = inst?.name || '';
    }

    const parentUid = `parent_${student.id}`;
    const token = signSessionToken({
      uid: parentUid,
      role: 'parent',
      name: `Parent of ${student.name}`,
      email: student.email,
      instituteId: student.institute_id || null,
      studentUid: student.id,
    });

    return res.json({
      token,
      user: {
        id: parentUid,
        name: `Parent of ${student.name}`,
        email: student.email,
        role: 'parent',
        instituteId: student.institute_id || null,
        instituteName,
        studentId: student.id,
        studentName: student.name,
        status: 'active',
        createdAt: Number(student.created_at),
      },
    });
  });

  // Regenerate Student's own unique Parent Access Key
  app.post('/api/student/parent-key/regenerate', requireRole('student'), (req: AuthedRequest, res) => {
    const newKey = generateUniqueParentKey();
    db.prepare("UPDATE users SET parent_access_key = ? WHERE id = ? AND role = 'student'").run(
      newKey,
      req.authUser!.uid
    );
    return res.json({ parentAccessKey: newKey });
  });

  // Scoped Read-Only Parent Student Report (strictly derived from verified session studentUid)
  app.get('/api/parent/report', requireRole('parent'), enforceRoleDataFilter(), (req: AuthedRequest, res) => {
    const studentUid = req.authUser?.studentUid;
    if (!studentUid) {
      return res.status(403).json({ error: 'Parent session is not linked to a student.' });
    }

    const student: any = db
      .prepare("SELECT id, name, email, institute_id, status, COALESCE(suspension_reason, '') AS suspension_reason, created_at FROM users WHERE id = ? AND role = 'student'")
      .get(studentUid);
    if (!student) {
      return res.status(404).json({ error: 'Linked student account not found.' });
    }

    let instituteName = '';
    if (student.institute_id) {
      const inst: any = db.prepare('SELECT name FROM institutes WHERE id = ?').get(student.institute_id);
      instituteName = inst?.name || '';
    }

    const classrooms: any[] = db
      .prepare(
        `SELECT DISTINCT c.* FROM classrooms c
         LEFT JOIN classroom_enrollments e ON e.classroom_id = c.id
         WHERE e.student_uid = ? OR (c.institute_id IS NOT NULL AND c.institute_id = ?)
         ORDER BY c.created_at DESC`
      )
      .all(student.id, student.institute_id || '');

    const attendanceRows: any[] = db
      .prepare(
        `SELECT a.*, c.title as class_title, c.subject as class_subject
         FROM attendance_records a
         LEFT JOIN classrooms c ON c.id = a.classroom_id
         WHERE a.participant_uid = ?
         ORDER BY a.joined_at DESC
         LIMIT 200`
      )
      .all(student.id);

    const classIds = classrooms.map((c) => c.id);
    let homeworkRows: any[] = [];
    if (classIds.length > 0) {
      const placeholders = classIds.map(() => '?').join(',');
      homeworkRows = db
        .prepare(
          `SELECT h.*, c.title as class_title, c.subject as class_subject
           FROM homework h
           LEFT JOIN classrooms c ON c.id = h.classroom_id
           WHERE h.status = 'published'
             AND (h.classroom_id IN (${placeholders}) OR h.assigned_student_uid = ?)
             AND (h.assigned_student_uid IS NULL OR h.assigned_student_uid = '' OR h.assigned_student_uid = ?)
           ORDER BY h.due_date DESC`
        )
        .all(...classIds, student.id, student.id);
    } else {
      homeworkRows = db
        .prepare(
          `SELECT h.*, c.title as class_title, c.subject as class_subject
           FROM homework h
           LEFT JOIN classrooms c ON c.id = h.classroom_id
           WHERE h.status = 'published' AND h.assigned_student_uid = ?
           ORDER BY h.due_date DESC`
        )
        .all(student.id);
    }

    const subRows: any[] = db
      .prepare('SELECT * FROM homework_submissions WHERE student_uid = ?')
      .all(student.id);
    const subByHomework = new Map<string, any>();
    subRows.forEach((s) => subByHomework.set(s.homework_id, s));

    const homeworkReport = homeworkRows.map((h) => {
      const sub = subByHomework.get(h.id);
      return {
        id: h.id,
        title: h.title,
        classTitle: h.class_title || 'Classroom',
        subject: h.class_subject || '',
        teacherName: h.teacher_name,
        dueDate: Number(h.due_date),
        maxMarks: Number(h.max_marks || 100),
        submissionStatus: sub ? (sub.status as 'submitted' | 'graded') : 'pending',
        marks: sub && sub.marks !== null && sub.marks !== undefined ? Number(sub.marks) : null,
        feedback: sub?.feedback || '',
        submittedAt: sub?.submitted_at ? Number(sub.submitted_at) : null,
      };
    });

    const presentCount = attendanceRows.filter((a) => a.status === 'present').length;
    const lateCount = attendanceRows.filter((a) => a.status === 'late').length;
    const absentCount = attendanceRows.filter((a) => a.status === 'absent').length;
    const excusedCount = attendanceRows.filter((a) => a.status === 'excused').length;
    const totalSessions = attendanceRows.length;
    const attendanceRate =
      totalSessions > 0 ? Math.round(((presentCount + lateCount + excusedCount) / totalSessions) * 100) : null;

    const submittedCount = homeworkReport.filter((h) => h.submissionStatus !== 'pending').length;
    const gradedItems = homeworkReport.filter((h) => h.marks !== null && h.maxMarks > 0);
    const averageScorePercent =
      gradedItems.length > 0
        ? Math.round(
            gradedItems.reduce((acc, h) => acc + ((h.marks || 0) / h.maxMarks) * 100, 0) /
              gradedItems.length
          )
        : null;

    return res.json({
      student: {
        id: student.id,
        name: student.name,
        email: student.email,
        status: student.status,
        instituteName,
        joinedAt: Number(student.created_at),
      },
      summary: {
        attendanceRate,
        totalSessions,
        presentCount,
        lateCount,
        absentCount,
        excusedCount,
        totalHomework: homeworkReport.length,
        submittedCount,
        gradedCount: gradedItems.length,
        pendingCount: homeworkReport.length - submittedCount,
        averageScorePercent,
        enrolledClassroomsCount: classrooms.length,
      },
      classrooms: classrooms.map((c) => ({
        id: c.id,
        title: c.title,
        subject: c.subject,
        roomCode: c.room_code,
        hostName: c.host_name,
        scheduledAt: c.scheduled_at ? Number(c.scheduled_at) : null,
      })),
      attendance: attendanceRows.map((a) => ({
        id: a.id,
        sessionDate: a.session_date || new Date(Number(a.joined_at)).toISOString().slice(0, 10),
        classTitle: a.class_title || 'Classroom',
        subject: a.class_subject || '',
        status: a.status,
        source: a.source || 'studio_live',
        durationSeconds: Number(a.duration_seconds || 0),
        joinedAt: Number(a.joined_at),
        notes: a.notes || '',
      })),
      homework: homeworkReport,
      parentReviewStatus: (() => {
        const latestReview: any = db
          .prepare('SELECT reviewed_at FROM parent_report_reviews WHERE student_uid = ? ORDER BY reviewed_at DESC LIMIT 1')
          .get(student.id);
        const warnings: any[] = db
          .prepare("SELECT * FROM parent_report_warnings WHERE student_uid = ? AND status IN ('warned', 'student_suspended') ORDER BY created_at DESC LIMIT 5")
          .all(student.id) as any[];
        return {
          lastReviewedAt: latestReview ? Number(latestReview.reviewed_at) : null,
          studentSuspensionReason: student.suspension_reason || '',
          activeWarnings: warnings.map((w) => ({
            id: w.id,
            daysUnchecked: Number(w.days_unchecked || 0),
            warningMessage: w.warning_message,
            status: w.status,
            createdAt: Number(w.created_at),
          })),
        };
      })(),
    });
  });

  app.get('/api/auth/me', requireAuth, enforceRoleDataFilter({ allowOwnParentKey: true }), (req: AuthedRequest, res) => {
    if (req.authUser!.role === 'fee_admin') {
      const feeRow: any = db
        .prepare('SELECT * FROM institute_fee_admins WHERE id = ?')
        .get(req.authUser!.uid);
      if (!feeRow) return res.status(404).json({ error: 'Fee Admin account not found.' });
      const inst: any = db.prepare('SELECT name FROM institutes WHERE id = ?').get(feeRow.institute_id);
      return res.json({
        user: {
          id: feeRow.id,
          name: feeRow.name,
          email: feeRow.email,
          role: 'fee_admin',
          instituteId: feeRow.institute_id,
          instituteName: inst?.name || '',
          status: feeRow.status,
          createdAt: Number(feeRow.created_at),
        },
      });
    }
    if (req.authUser!.role === 'parent') {
      const st: any = db.prepare('SELECT id, name, email, institute_id, created_at FROM users WHERE id = ?').get(req.authUser!.studentUid);
      if (!st) return res.status(404).json({ error: 'Student not found.' });
      let instituteName = '';
      if (st.institute_id) {
        const inst: any = db.prepare('SELECT name FROM institutes WHERE id = ?').get(st.institute_id);
        instituteName = inst?.name || '';
      }
      return res.json({
        user: {
          id: req.authUser!.uid,
          name: `Parent of ${st.name}`,
          email: st.email,
          role: 'parent',
          instituteId: st.institute_id || null,
          instituteName,
          studentId: st.id,
          studentName: st.name,
          status: 'active',
          createdAt: Number(st.created_at),
        },
      });
    }
    const user: any = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUser!.uid);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    let instituteName = '';
    if (user.institute_id) {
      const inst: any = db.prepare('SELECT name FROM institutes WHERE id = ?').get(user.institute_id);
      instituteName = inst?.name || '';
    }
    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        instituteId: user.institute_id || null,
        instituteName,
        parentAccessKey: user.role === 'student' ? user.parent_access_key || undefined : undefined,
        status: user.status,
        createdAt: Number(user.created_at),
      },
    });
  });

  // Activate auto-created account via Founder/Institute invite link
  app.get('/api/auth/invite/:token', (req, res) => {
    const inviteToken = String(req.params.token || '').trim();
    const user: any = db
      .prepare('SELECT id, name, email, role FROM users WHERE invite_token = ?')
      .get(inviteToken);
    if (!user) return res.status(404).json({ error: 'Invitation link is invalid or already used.' });
    return res.json({ invite: user });
  });

  app.post('/api/auth/accept-invite', authRateLimiter, (req, res) => {
    const { inviteToken, password } = req.body || {};
    const cleanPass = String(password || '');
    if (!inviteToken || cleanPass.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    const user: any = db.prepare('SELECT * FROM users WHERE invite_token = ?').get(String(inviteToken));
    if (!user) {
      return res.status(404).json({ error: 'Invitation link is invalid or expired.' });
    }
    db.prepare(
      `UPDATE users SET password_hash = ?, status = 'active', invite_token = NULL WHERE id = ?`
    ).run(hashPassword(cleanPass), user.id);

    let parentKey: string | undefined = user.parent_access_key || undefined;
    if (user.role === 'student' && !parentKey) {
      parentKey = generateUniqueParentKey();
      db.prepare('UPDATE users SET parent_access_key = ? WHERE id = ?').run(parentKey, user.id);
    }

    const token = signSessionToken({
      uid: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      instituteId: user.institute_id || null,
    });
    return res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        instituteId: user.institute_id || null,
        parentAccessKey: parentKey,
        status: 'active',
        createdAt: Number(user.created_at),
      },
    });
  });

  // =========================================================================
  // PUBLIC WEBSITE ROUTES (Contact & Published Custom Forms)
  // =========================================================================
  app.post('/api/public/contact', publicSubmitLimiter, (req, res) => {
    const { name, email, organization = '', message } = req.body || {};
    const cleanName = String(name || '').trim().slice(0, 120);
    const cleanEmail = String(email || '').trim().slice(0, 254);
    const cleanMsg = String(message || '').trim().slice(0, 2000);
    if (!cleanName || !cleanEmail.includes('@') || !cleanMsg) {
      return res.status(400).json({ error: 'Name, email, and message are required.' });
    }
    const id = `cnt_${crypto.randomBytes(6).toString('hex')}`;
    db.prepare(
      `INSERT INTO contact_messages (id, name, email, organization, message, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, cleanName, cleanEmail, String(organization || '').slice(0, 140), cleanMsg, Date.now());
    return res.status(201).json({ ok: true, id });
  });

  app.get('/api/public/stats', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    let liveUsersOnline = 0;
    roomClients.forEach((set) => {
      liveUsersOnline += set.size;
    });
    const stats = {
      institutes: (db.prepare('SELECT COUNT(*) as c FROM institutes').get() as any)?.c || 0,
      approvedInstitutes:
        (db.prepare("SELECT COUNT(*) as c FROM institutes WHERE status = 'approved'").get() as any)?.c || 0,
      teachers: (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'teacher'").get() as any)?.c || 0,
      students: (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student'").get() as any)?.c || 0,
      classrooms: (db.prepare('SELECT COUNT(*) as c FROM classrooms').get() as any)?.c || 0,
      recordings: (db.prepare('SELECT COUNT(*) as c FROM recordings').get() as any)?.c || 0,
      homework: (db.prepare('SELECT COUNT(*) as c FROM homework').get() as any)?.c || 0,
      aiCalls: (db.prepare('SELECT COUNT(*) as c FROM ai_usage_logs').get() as any)?.c || 0,
      publishedForms:
        (db.prepare('SELECT COUNT(*) as c FROM custom_forms WHERE published = 1').get() as any)?.c || 0,
      liveUsersOnline,
    };
    const recentInstitutes: any[] = db
      .prepare(
        "SELECT id, name, plan, status, created_at FROM institutes WHERE status = 'approved' ORDER BY created_at DESC LIMIT 50"
      )
      .all();

    const registeredTeachers: any[] = db
      .prepare(
        `SELECT u.id, u.name, u.institute_id, u.created_at,
                COALESCE(i.name, NULLIF(lar.requested_institute_name, ''), 'Independent') AS institute_name
         FROM users u
         LEFT JOIN institutes i ON i.id = u.institute_id
         LEFT JOIN login_approval_requests lar ON lar.user_id = u.id
         WHERE u.role = 'teacher' AND u.status = 'active'
         ORDER BY u.created_at DESC
         LIMIT 50`
      )
      .all();

    const registeredStudents: any[] = db
      .prepare(
        `SELECT u.id, u.created_at
         FROM users u
         WHERE u.role = 'student' AND u.status = 'active'
         ORDER BY u.created_at DESC
         LIMIT 100`
      )
      .all();

    return res.json({
      stats,
      recentInstitutes: recentInstitutes.map((r) => ({
        id: r.id,
        name: r.name,
        plan: r.plan,
        createdAt: Number(r.created_at),
      })),
      registeredTeachers: registeredTeachers.map((t) => ({
        id: t.id,
        name: t.name,
        instituteName: t.institute_name || 'Independent',
        isIndependent: !t.institute_id,
        createdAt: Number(t.created_at),
      })),
      registeredStudents: registeredStudents.map((s) => ({
        studentId: s.id,
        createdAt: Number(s.created_at),
      })),
    });
  });

  const DEFAULT_FOUNDER_WHATSAPP_PRIMARY = '9036698144';
  const DEFAULT_FOUNDER_WHATSAPP_SECONDARY = '9916798144';
  const DEFAULT_FOUNDER_INQUIRY_EMAIL = 'mohammedshoaib1196@gmail.com';

  function inferIsFreePlan(plan: any): boolean {
    if (typeof plan?.isFree === 'boolean') return plan.isFree;
    const priceStr = String(plan?.price || '').trim().toLowerCase();
    const idStr = String(plan?.id || '').toLowerCase();
    return (
      idStr.includes('free') ||
      priceStr === '$0' ||
      priceStr === '₹0' ||
      priceStr === '0' ||
      priceStr.startsWith('free') ||
      priceStr.startsWith('$0 ') ||
      priceStr.startsWith('₹0 ')
    );
  }

  const DEFAULT_PRICING_CONFIG = {
    offerBannerEnabled: false,
    offerBannerText: 'Limited-Time Launch Offer — Save up to 40% on Institute & Academy Plans!',
    offerCode: 'DESK40',
    offerExpiry: '',
    whatsappPrimary: DEFAULT_FOUNDER_WHATSAPP_PRIMARY,
    whatsappSecondary: DEFAULT_FOUNDER_WHATSAPP_SECONDARY,
    inquiryEmail: DEFAULT_FOUNDER_INQUIRY_EMAIL,
    plans: [
      {
        id: 'educator-free',
        name: 'Educator Free',
        note: 'For individual teachers & free starters',
        price: '$0',
        originalPrice: '',
        offerBadge: '',
        offerActive: false,
        isFree: true,
        highlighted: false,
        features: [
          'Full Smart Whiteboard, Explain PPT & Math Tools',
          '40 daily AI Solver & Assistant calls',
          'Online & Offline Smart Board classroom ready',
          'Homework, attendance & parent reports',
        ],
        cta: 'Start Free Now',
        role: 'teacher',
      },
      {
        id: 'coaching-academy',
        name: 'Coaching Academy',
        note: 'For schools & coaching centers',
        price: '$49 / mo',
        originalPrice: '$79 / mo',
        offerBadge: '38% OFF',
        offerActive: false,
        isFree: false,
        highlighted: true,
        features: [
          'Dedicated Institute Admin Portal',
          'Up to 30 teachers & unlimited classes',
          '250 daily AI calls across faculty',
          'Monthly attendance & Excel/PDF export',
        ],
        cta: 'Get Plan on WhatsApp',
        role: 'institute',
      },
      {
        id: 'institute-enterprise',
        name: 'Institute Enterprise',
        note: 'For multi-branch campuses',
        price: 'Custom',
        originalPrice: '',
        offerBadge: '',
        offerActive: false,
        isFree: false,
        highlighted: false,
        features: [
          'Multi-campus administration',
          'Custom daily AI quotas',
          'Custom admission & hiring form flows',
          'Direct onboarding support',
        ],
        cta: 'Discuss Custom Plan on WhatsApp',
        role: 'institute',
      },
    ],
  };

  function getStoredPricingConfig() {
    try {
      const row: any = db
        .prepare("SELECT value FROM platform_settings WHERE key = 'pricingConfig'")
        .get();
      if (row?.value) {
        const parsed = JSON.parse(row.value);
        if (parsed && Array.isArray(parsed.plans) && parsed.plans.length > 0) {
          return {
            ...DEFAULT_PRICING_CONFIG,
            ...parsed,
            whatsappPrimary:
              String(parsed.whatsappPrimary || '').replace(/\D/g, '').slice(0, 15) ||
              DEFAULT_FOUNDER_WHATSAPP_PRIMARY,
            whatsappSecondary:
              String(parsed.whatsappSecondary || '').replace(/\D/g, '').slice(0, 15) ||
              DEFAULT_FOUNDER_WHATSAPP_SECONDARY,
            inquiryEmail:
              String(parsed.inquiryEmail || '').trim().slice(0, 120) ||
              DEFAULT_FOUNDER_INQUIRY_EMAIL,
            plans: parsed.plans.map((p: any) => ({
              ...p,
              isFree: inferIsFreePlan(p),
            })),
          };
        }
      }
    } catch {
      // fallback to default
    }
    return DEFAULT_PRICING_CONFIG;
  }

  app.get('/api/public/pricing', (_req, res) => {
    return res.json({ pricing: getStoredPricingConfig() });
  });

  app.post('/api/public/plan-inquiries', publicSubmitLimiter, (req, res) => {
    const body = req.body || {};
    const name = String(body.name || '').trim().slice(0, 120);
    const email = String(body.email || '').trim().toLowerCase().slice(0, 140);
    const phone = String(body.phone || '').trim().slice(0, 30);
    const instituteName = String(body.instituteName || '').trim().slice(0, 140);
    const planId = String(body.planId || '').trim().slice(0, 60);
    const planName = String(body.planName || '').trim().slice(0, 100);
    const planPrice = String(body.planPrice || '').trim().slice(0, 60);
    const preferredChannel = ['whatsapp', 'email', 'direct'].includes(String(body.preferredChannel))
      ? String(body.preferredChannel)
      : 'whatsapp';
    const message = String(body.message || '').trim().slice(0, 1000);

    if (!planName) {
      return res.status(400).json({ error: 'Please select a plan first.' });
    }
    if (!name && !instituteName) {
      return res.status(400).json({ error: 'Please enter your name or institute name.' });
    }
    if (!phone && !email) {
      return res.status(400).json({ error: 'Please provide your WhatsApp/phone number or email.' });
    }

    // Attach verified user/institute if caller is authenticated (never trust client-provided IDs)
    let verifiedUserId: string | null = null;
    let verifiedInstituteId: string | null = null;
    const authHeader = String(req.headers.authorization || '');
    if (authHeader.startsWith('Bearer ')) {
      const payload = verifySessionToken(authHeader.slice(7).trim());
      if (payload?.uid) {
        const uRow: any = db.prepare('SELECT id, institute_id FROM users WHERE id = ?').get(payload.uid);
        if (uRow) {
          verifiedUserId = uRow.id;
          verifiedInstituteId = uRow.institute_id || null;
        }
      }
    }

    const id = `pinq_${crypto.randomUUID().slice(0, 12)}`;
    const now = Date.now();
    db.prepare(
      `INSERT INTO plan_inquiries (
         id, user_id, institute_id, name, email, phone, institute_name,
         plan_id, plan_name, plan_price, preferred_channel, message,
         status, assigned_plan, founder_notes, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', '', ?, ?)`
    ).run(
      id,
      verifiedUserId,
      verifiedInstituteId,
      name || instituteName,
      email,
      phone,
      instituteName,
      planId,
      planName,
      planPrice,
      preferredChannel,
      message,
      now,
      now
    );

    const founders: any[] = db.prepare("SELECT id FROM users WHERE role = 'founder'").all();
    for (const f of founders) {
      createNotification(
        f.id,
        `New Plan Inquiry: ${planName}`,
        `${name || instituteName}${instituteName && name ? ` (${instituteName})` : ''} requested ${planName} (${planPrice || 'Custom'}) via ${preferredChannel.toUpperCase()}. Contact: ${phone || email}`,
        'registration'
      );
    }

    return res.status(201).json({
      ok: true,
      inquiry: {
        id,
        userId: verifiedUserId,
        instituteId: verifiedInstituteId,
        name: name || instituteName,
        email,
        phone,
        instituteName,
        planId,
        planName,
        planPrice,
        preferredChannel,
        message,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      },
    });
  });

  // =========================================================================
  // TRIAL CLASS BOOKING CALENDAR (Public Upcoming Demo Sessions & Seat Booking)
  // Powered live by Founder CMS (platform_settings.trialDemoSlots)
  // =========================================================================

  function buildUpcomingTrialDates(): string[] {
    const dates: string[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let offset = 0; offset < 14; offset++) {
      const d = new Date(today.getTime() + offset * 24 * 60 * 60 * 1000);
      // Demo classes run Monday through Saturday (skip Sundays = 0)
      if (d.getDay() === 0) continue;
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      dates.push(`${y}-${m}-${day}`);
    }
    return dates;
  }

  app.get('/api/public/trial-sessions', (_req, res) => {
    const upcomingDates = buildUpcomingTrialDates();
    const minDate = upcomingDates[0] || '';
    const maxDate = upcomingDates[upcomingDates.length - 1] || '';

    const countRows: any[] = minDate
      ? db
          .prepare(
            `SELECT session_date, slot_id, COUNT(*) AS cnt
             FROM trial_bookings
             WHERE status = 'confirmed' AND session_date >= ? AND session_date <= ?
             GROUP BY session_date, slot_id`
          )
          .all(minDate, maxDate)
      : [];

    const countMap = new Map<string, number>();
    for (const r of countRows) {
      countMap.set(`${r.session_date}::${r.slot_id}`, Number(r.cnt || 0));
    }

    const trialDemoSlots = getStoredTrialDemoSlots();
    const days = upcomingDates.map((dateStr) => {
      const sessions = trialDemoSlots.map((slot) => {
        const bookedCount = countMap.get(`${dateStr}::${slot.slotId}`) || 0;
        const seatsLeft = Math.max(0, slot.capacity - bookedCount);
        return {
          ...slot,
          sessionDate: dateStr,
          bookedCount,
          seatsLeft,
        };
      });
      return {
        date: dateStr,
        totalSeatsLeft: sessions.reduce((acc, s) => acc + s.seatsLeft, 0),
        sessions,
      };
    });

    return res.json({ days });
  });

  app.post('/api/public/trial-bookings', publicSubmitLimiter, (req, res) => {
    const body = req.body || {};
    const sessionDate = String(body.sessionDate || '').trim();
    const slotId = String(body.slotId || '').trim();
    const attendeeName = String(body.attendeeName || '').trim().slice(0, 120);
    const attendeeEmail = String(body.attendeeEmail || '').trim().toLowerCase().slice(0, 140);
    const attendeePhone = String(body.attendeePhone || '').trim().slice(0, 30);
    const roleInterest = ['student', 'parent', 'teacher', 'institute'].includes(String(body.roleInterest))
      ? String(body.roleInterest)
      : 'student';
    const notes = String(body.notes || '').trim().slice(0, 400);

    const validDates = new Set(buildUpcomingTrialDates());
    if (!validDates.has(sessionDate)) {
      return res.status(400).json({ error: 'Please select an available upcoming demo session date.' });
    }
    const slot = getStoredTrialDemoSlots().find((s) => s.slotId === slotId);
    if (!slot) {
      return res.status(400).json({ error: 'Please choose a valid demo session time slot.' });
    }
    if (attendeeName.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(attendeeEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const bookingId = `TRL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const now = Date.now();

    const reserveTx = db.transaction(() => {
      const dup = db
        .prepare(
          `SELECT id FROM trial_bookings
           WHERE session_date = ? AND slot_id = ? AND attendee_email = ? AND status = 'confirmed'
           LIMIT 1`
        )
        .get(sessionDate, slot.slotId, attendeeEmail);
      if (dup) {
        return { error: 'You already have a confirmed seat for this demo session.', status: 409 as const };
      }

      const cntRow: any = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM trial_bookings
           WHERE session_date = ? AND slot_id = ? AND status = 'confirmed'`
        )
        .get(sessionDate, slot.slotId);
      const bookedCount = Number(cntRow?.cnt || 0);
      if (bookedCount >= slot.capacity) {
        return { error: 'This demo session is now full. Please select another time slot.', status: 409 as const };
      }

      db.prepare(
        `INSERT INTO trial_bookings (
           id, session_date, slot_id, session_title, session_time, mode,
           attendee_name, attendee_email, attendee_phone, role_interest, notes, status, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`
      ).run(
        bookingId,
        sessionDate,
        slot.slotId,
        slot.title,
        slot.timeLabel,
        slot.mode,
        attendeeName,
        attendeeEmail,
        attendeePhone,
        roleInterest,
        notes,
        now
      );

      return {
        status: 201 as const,
        seatsLeft: Math.max(0, slot.capacity - (bookedCount + 1)),
      };
    });

    const outcome = reserveTx();
    if ('error' in outcome) {
      return res.status(outcome.status).json({ error: outcome.error });
    }

    const founders: any[] = db.prepare("SELECT id FROM users WHERE role = 'founder'").all();
    for (const f of founders) {
      createNotification(
        f.id,
        `New Trial Class Booking: ${sessionDate}`,
        `${attendeeName} (${roleInterest}) reserved a seat for "${slot.title}" (${slot.timeLabel}). Contact: ${attendeePhone || attendeeEmail}`,
        'registration'
      );
    }

    return res.status(201).json({
      ok: true,
      seatsLeft: outcome.seatsLeft,
      booking: {
        id: bookingId,
        sessionDate,
        slotId: slot.slotId,
        sessionTitle: slot.title,
        sessionTime: slot.timeLabel,
        startHour: slot.startHour,
        startMinute: slot.startMinute,
        durationMinutes: slot.durationMinutes,
        mode: slot.mode,
        hostName: slot.hostName,
        attendeeName,
        attendeeEmail,
        attendeePhone,
        roleInterest,
        notes,
        status: 'confirmed',
        createdAt: now,
      },
    });
  });

  app.get('/api/founder/trial-bookings', requireRole('founder'), enforceRoleDataFilter(), (_req, res) => {
    const rows: any[] = db
      .prepare('SELECT * FROM trial_bookings ORDER BY session_date ASC, created_at DESC LIMIT 200')
      .all();
    return res.json({
      bookings: rows.map((r) => ({
        id: r.id,
        sessionDate: r.session_date,
        slotId: r.slot_id,
        sessionTitle: r.session_title,
        sessionTime: r.session_time,
        mode: r.mode,
        attendeeName: r.attendee_name,
        attendeeEmail: r.attendee_email,
        attendeePhone: r.attendee_phone || '',
        roleInterest: r.role_interest,
        notes: r.notes || '',
        status: r.status,
        createdAt: Number(r.created_at),
      })),
    });
  });

  app.get('/api/public/forms', (_req, res) => {
    const rows: any[] = db
      .prepare('SELECT * FROM custom_forms WHERE published = 1 ORDER BY created_at DESC')
      .all();
    return res.json({
      forms: rows.map((f) => ({
        id: f.id,
        slug: f.slug,
        title: f.title,
        description: f.description,
        category: f.category,
        targetRole: f.target_role,
        accentColor: f.accent_color,
        fields: JSON.parse(f.fields_json || '[]'),
        published: Boolean(f.published),
        createdAt: Number(f.created_at),
        updatedAt: Number(f.updated_at),
      })),
    });
  });

  app.get('/api/public/forms/:slug', (req, res) => {
    const row: any = db
      .prepare('SELECT * FROM custom_forms WHERE slug = ? AND published = 1')
      .get(String(req.params.slug || ''));
    if (!row) return res.status(404).json({ error: 'Form not found or unpublished.' });
    return res.json({
      form: {
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.description,
        category: row.category,
        targetRole: row.target_role,
        accentColor: row.accent_color,
        fields: JSON.parse(row.fields_json || '[]'),
        published: Boolean(row.published),
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at),
      },
    });
  });

  app.post('/api/public/forms/:slug/submit', publicSubmitLimiter, (req, res) => {
    const form: any = db
      .prepare('SELECT * FROM custom_forms WHERE slug = ? AND published = 1')
      .get(String(req.params.slug || ''));
    if (!form) return res.status(404).json({ error: 'Form not found.' });

    const { answers = {}, files = [] } = req.body || {};
    const fields: any[] = JSON.parse(form.fields_json || '[]');

    let applicantName = '';
    let applicantEmail = '';
    for (const f of fields) {
      const val = answers[f.id];
      if (f.required && (!val || (Array.isArray(val) && val.length === 0))) {
        const hasFile = Array.isArray(files) && files.some((fl: any) => fl.fieldId === f.id);
        if (!hasFile) {
          return res.status(400).json({ error: `Field "${f.label}" is required.` });
        }
      }
      if (!applicantEmail && f.type === 'email' && typeof val === 'string') {
        applicantEmail = val.trim().toLowerCase();
      }
      if (!applicantName && f.type === 'short_text' && typeof val === 'string' && val.trim()) {
        applicantName = val.trim();
      }
    }

    const savedFiles: { fieldId: string; fieldLabel: string; url: string; fileName: string }[] = [];
    if (Array.isArray(files)) {
      for (const fl of files.slice(0, 5)) {
        if (fl?.fileName && fl?.dataBase64) {
          try {
            const uploaded = saveSafeUpload(fl.fileName, fl.dataBase64);
            savedFiles.push({
              fieldId: String(fl.fieldId || ''),
              fieldLabel: String(fl.fieldLabel || 'Document'),
              url: uploaded.url,
              fileName: uploaded.safeName,
            });
          } catch (err: any) {
            return res.status(400).json({ error: err?.message || 'Invalid attachment.' });
          }
        }
      }
    }

    const id = `sub_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    db.prepare(
      `INSERT INTO form_submissions (id, form_id, applicant_name, applicant_email, answers_json, files_json, status, reviewer_notes, invite_token, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', '', '', ?)`
    ).run(
      id,
      form.id,
      applicantName || 'Applicant',
      applicantEmail || 'not-provided',
      JSON.stringify(answers),
      JSON.stringify(savedFiles),
      now
    );

    const founder: any = db.prepare("SELECT id FROM users WHERE role = 'founder' LIMIT 1").get();
    if (founder) {
      createNotification(
        founder.id,
        `New Submission: ${form.title}`,
        `${applicantName || 'An applicant'} submitted ${form.title}.`,
        'registration'
      );
    }

    return res.status(201).json({ ok: true, submissionId: id });
  });

  // =========================================================================
  // FOUNDER ADMIN DASHBOARD & CUSTOM FORM BUILDER ROUTES
  // =========================================================================
  app.get('/api/founder/analytics', requireRole('founder'), enforceRoleDataFilter(), (_req, res) => {
    const counts = {
      institutes: (db.prepare('SELECT COUNT(*) as c FROM institutes').get() as any)?.c || 0,
      pendingInstitutes:
        (db.prepare("SELECT COUNT(*) as c FROM institutes WHERE status = 'pending'").get() as any)?.c || 0,
      teachers: (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'teacher'").get() as any)?.c || 0,
      students: (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student'").get() as any)?.c || 0,
      classrooms: (db.prepare('SELECT COUNT(*) as c FROM classrooms').get() as any)?.c || 0,
      homework: (db.prepare('SELECT COUNT(*) as c FROM homework').get() as any)?.c || 0,
      recordings: (db.prepare('SELECT COUNT(*) as c FROM recordings').get() as any)?.c || 0,
      pendingSubmissions:
        (db.prepare("SELECT COUNT(*) as c FROM form_submissions WHERE status = 'pending'").get() as any)?.c || 0,
      aiCallsTotal: (db.prepare('SELECT COUNT(*) as c FROM ai_usage_logs').get() as any)?.c || 0,
      aiCallsToday: (() => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return (
          (db.prepare('SELECT COUNT(*) as c FROM ai_usage_logs WHERE created_at >= ?').get(d.getTime()) as any)
            ?.c || 0
        );
      })(),
    };

    const aiByAction: any[] = db
      .prepare('SELECT action, COUNT(*) as count FROM ai_usage_logs GROUP BY action ORDER BY count DESC LIMIT 12')
      .all();

    const settingsRows: any[] = db.prepare('SELECT key, value FROM platform_settings').all();
    const settings: Record<string, string> = {};
    settingsRows.forEach((r) => (settings[r.key] = r.value));

    const contacts: any[] = db
      .prepare('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 50')
      .all();

    return res.json({ counts, aiByAction, settings, contacts });
  });

  app.patch('/api/founder/settings', requireRole('founder'), (req, res) => {
    const updates = req.body || {};
    const allowed = [
      'platformName',
      'allowPublicRegistration',
      'dailyAiLimitFree',
      'dailyAiLimitAcademy',
      'dailyAiLimitEnterprise',
    ];
    const stmt = db.prepare(
      'INSERT INTO platform_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );
    for (const key of allowed) {
      if (updates[key] !== undefined) {
        stmt.run(key, String(updates[key]).slice(0, 120));
      }
    }
    return res.json({ ok: true });
  });

  app.put('/api/founder/pricing', requireRole('founder'), (req, res) => {
    const body = req.body || {};
    const rawPlans = Array.isArray(body.plans) ? body.plans : [];
    if (rawPlans.length === 0 || rawPlans.length > 8) {
      return res.status(400).json({ error: 'Please provide between 1 and 8 pricing plans.' });
    }

    const allowedRoles = new Set(['teacher', 'institute', 'student', 'parent']);
    const sanitizedPlans = rawPlans.map((p: any, idx: number) => {
      const name = String(p?.name || `Plan ${idx + 1}`).trim().slice(0, 80);
      const note = String(p?.note || '').trim().slice(0, 120);
      const price = String(p?.price || '$0').trim().slice(0, 40);
      const originalPrice = String(p?.originalPrice || '').trim().slice(0, 40);
      const offerBadge = String(p?.offerBadge || '').trim().slice(0, 50);
      const offerActive = Boolean(p?.offerActive);
      const isFree = typeof p?.isFree === 'boolean' ? p.isFree : inferIsFreePlan({ id: p?.id, price });
      const highlighted = Boolean(p?.highlighted);
      const cta = String(p?.cta || (isFree ? 'Start Free Now' : 'Get Plan on WhatsApp'))
        .trim()
        .slice(0, 50);
      const role = allowedRoles.has(String(p?.role)) ? String(p.role) : 'institute';
      const features = Array.isArray(p?.features)
        ? p.features
            .map((f: any) => String(f || '').trim().slice(0, 140))
            .filter(Boolean)
            .slice(0, 12)
        : [];
      return {
        id: String(p?.id || `plan-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `plan-${idx + 1}`,
        name,
        note,
        price,
        originalPrice,
        offerBadge,
        offerActive,
        isFree,
        highlighted,
        features,
        cta,
        role,
      };
    });

    const whatsappPrimary =
      String(body.whatsappPrimary ?? DEFAULT_FOUNDER_WHATSAPP_PRIMARY)
        .replace(/\D/g, '')
        .slice(0, 15) || DEFAULT_FOUNDER_WHATSAPP_PRIMARY;
    const whatsappSecondary = String(body.whatsappSecondary ?? DEFAULT_FOUNDER_WHATSAPP_SECONDARY)
      .replace(/\D/g, '')
      .slice(0, 15);
    const rawEmail = String(body.inquiryEmail ?? DEFAULT_FOUNDER_INQUIRY_EMAIL)
      .trim()
      .toLowerCase()
      .slice(0, 120);
    const inquiryEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
      ? rawEmail
      : DEFAULT_FOUNDER_INQUIRY_EMAIL;

    const sanitizedConfig = {
      offerBannerEnabled: Boolean(body.offerBannerEnabled),
      offerBannerText: String(body.offerBannerText || '').trim().slice(0, 220),
      offerCode: String(body.offerCode || '').trim().slice(0, 40),
      offerExpiry: String(body.offerExpiry || '').trim().slice(0, 60),
      whatsappPrimary,
      whatsappSecondary,
      inquiryEmail,
      plans: sanitizedPlans,
    };

    db.prepare(
      "INSERT INTO platform_settings (key, value) VALUES ('pricingConfig', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    ).run(JSON.stringify(sanitizedConfig));

    return res.json({ ok: true, pricing: sanitizedConfig });
  });

  app.get('/api/founder/plan-inquiries', requireRole('founder'), (_req, res) => {
    const rows: any[] = db
      .prepare('SELECT * FROM plan_inquiries ORDER BY created_at DESC LIMIT 200')
      .all();
    return res.json({
      inquiries: rows.map((r) => ({
        id: r.id,
        userId: r.user_id || null,
        instituteId: r.institute_id || null,
        name: r.name,
        email: r.email || '',
        phone: r.phone || '',
        instituteName: r.institute_name || '',
        planId: r.plan_id || '',
        planName: r.plan_name,
        planPrice: r.plan_price || '',
        preferredChannel: r.preferred_channel || 'whatsapp',
        message: r.message || '',
        status: r.status || 'pending',
        assignedPlan: r.assigned_plan || '',
        founderNotes: r.founder_notes || '',
        createdAt: Number(r.created_at),
        updatedAt: Number(r.updated_at),
      })),
    });
  });

  app.patch('/api/founder/plan-inquiries/:id', requireRole('founder'), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const id = String(req.params.id || '');
    const row: any = db.prepare('SELECT * FROM plan_inquiries WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Plan inquiry not found.' });

    const { status, founderNotes, assignPlan, assignInstituteId } = req.body || {};
    const nextStatus = ['pending', 'contacted', 'activated', 'closed'].includes(String(status))
      ? String(status)
      : row.status;
    const cleanNotes =
      founderNotes !== undefined
        ? String(founderNotes).trim().slice(0, 500)
        : row.founder_notes || '';
    const validAssignPlan = ['free', 'academy', 'enterprise'].includes(String(assignPlan))
      ? String(assignPlan)
      : '';
    const targetInstId = String(assignInstituteId || row.institute_id || '').trim();
    const now = Date.now();

    const tx = db.transaction(() => {
      let appliedPlan = row.assigned_plan || '';
      let linkedInstId = row.institute_id || null;

      if (validAssignPlan && targetInstId) {
        const inst: any = db.prepare('SELECT * FROM institutes WHERE id = ?').get(targetInstId);
        if (!inst) {
          throw new Error('INSTITUTE_NOT_FOUND');
        }
        const defaultLimit =
          validAssignPlan === 'enterprise' ? 1000 : validAssignPlan === 'academy' ? 250 : 40;
        const nextAiLimit = Math.max(Number(inst.ai_daily_limit || 0), defaultLimit);
        db.prepare('UPDATE institutes SET plan = ?, ai_daily_limit = ? WHERE id = ?').run(
          validAssignPlan,
          validAssignPlan === 'free' ? 40 : nextAiLimit,
          inst.id
        );
        appliedPlan = validAssignPlan;
        linkedInstId = inst.id;
        createNotification(
          inst.admin_user_id,
          `Plan Activated: ${validAssignPlan.toUpperCase()}`,
          `Founder Admin has activated the ${validAssignPlan.toUpperCase()} plan for "${inst.name}".`,
          'registration'
        );
        writeAuditLog(
          u.uid,
          'founder',
          inst.id,
          'plan_activated_from_inquiry',
          'institute',
          inst.id,
          `Assigned plan=${validAssignPlan} via inquiry ${id}`
        );
      }

      db.prepare(
        `UPDATE plan_inquiries
         SET status = ?, founder_notes = ?, assigned_plan = ?, institute_id = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        validAssignPlan && targetInstId ? 'activated' : nextStatus,
        cleanNotes,
        appliedPlan,
        linkedInstId,
        now,
        id
      );
    });

    try {
      tx();
    } catch (err: any) {
      if (err?.message === 'INSTITUTE_NOT_FOUND') {
        return res.status(404).json({ error: 'Selected institute not found.' });
      }
      throw err;
    }

    return res.json({ ok: true });
  });

  app.get('/api/founder/institutes', requireRole('founder'), enforceRoleDataFilter(), (_req, res) => {
    const rows: any[] = db.prepare('SELECT * FROM institutes ORDER BY created_at DESC').all();
    const institutes = rows.map((r) => ({
      id: r.id,
      name: r.name,
      adminUserId: r.admin_user_id,
      adminName: r.admin_name,
      adminEmail: r.admin_email,
      phone: r.phone || '',
      address: r.address || '',
      plan: r.plan,
      aiDailyLimit: Number(r.ai_daily_limit),
      status: Number(r.is_suspended) === 1 ? 'suspended' : r.status,
      isSuspended: Number(r.is_suspended) === 1,
      suspensionReason: r.suspension_reason || '',
      teacherCount:
        (db.prepare("SELECT COUNT(*) as c FROM users WHERE institute_id = ? AND role = 'teacher'").get(r.id) as any)?.c || 0,
      studentCount:
        (db.prepare("SELECT COUNT(*) as c FROM users WHERE institute_id = ? AND role = 'student'").get(r.id) as any)?.c || 0,
      classroomCount:
        (db.prepare('SELECT COUNT(*) as c FROM classrooms WHERE institute_id = ?').get(r.id) as any)?.c || 0,
      createdAt: Number(r.created_at),
    }));
    return res.json({ institutes });
  });

  app.patch('/api/founder/institutes/:id', requireRole('founder'), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const id = String(req.params.id || '');
    const inst: any = db.prepare('SELECT * FROM institutes WHERE id = ?').get(id);
    if (!inst) return res.status(404).json({ error: 'Institute not found.' });

    const { status, plan, aiDailyLimit, suspensionReason = '' } = req.body || {};
    const suspending = status === 'suspended';
    const nextStatus = ['pending', 'approved', 'rejected'].includes(status) ? status : inst.status;
    const nextPlan = ['free', 'academy', 'enterprise'].includes(plan) ? plan : inst.plan;
    const nextLimit =
      aiDailyLimit !== undefined ? Math.max(10, Math.min(50000, Number(aiDailyLimit) || 100)) : inst.ai_daily_limit;

    const tx = db.transaction(() => {
      if (suspending) {
        const cleanReason =
          String(suspensionReason || '').trim().slice(0, 400) ||
          'Institution suspended by Founder for conduct/policy violation.';
        db.prepare(
          'UPDATE institutes SET is_suspended = 1, suspension_reason = ?, plan = ?, ai_daily_limit = ? WHERE id = ?'
        ).run(cleanReason, nextPlan, nextLimit, id);
        db.prepare("UPDATE users SET status = 'suspended', suspension_reason = ? WHERE id = ?").run(
          cleanReason,
          inst.admin_user_id
        );
        invalidateUserIdCards(inst.admin_user_id, cleanReason);
        createNotification(
          inst.admin_user_id,
          'Institution Account Suspended',
          `Your institution "${inst.name}" has been suspended: ${cleanReason}`,
          'registration'
        );
        writeAuditLog(u.uid, 'founder', id, 'institute_suspended', 'institute', id, cleanReason);
        return;
      }

      db.prepare(
        "UPDATE institutes SET status = ?, is_suspended = 0, suspension_reason = '', plan = ?, ai_daily_limit = ? WHERE id = ?"
      ).run(nextStatus, nextPlan, nextLimit, id);

      if (status && (status !== inst.status || Number(inst.is_suspended) === 1)) {
        const now = Date.now();
        const reqRow: any = db
          .prepare('SELECT id, current_stage FROM login_approval_requests WHERE user_id = ?')
          .get(inst.admin_user_id);

        if (nextStatus === 'approved') {
          db.prepare("UPDATE users SET status = 'active', suspension_reason = '' WHERE id = ?").run(inst.admin_user_id);
          db.prepare(
            `UPDATE login_approval_requests
             SET founder_status = 'approved', founder_approved_by = ?, founder_approved_name = ?,
                 current_stage = 'approved', founder_approved_at = ?, updated_at = ?
             WHERE user_id = ?`
          ).run(u.uid, u.name, now, now, inst.admin_user_id);
          if (reqRow) {
            logApprovalTransition({
              requestId: reqRow.id,
              userId: inst.admin_user_id,
              role: 'institute',
              actorUid: u.uid,
              actorRole: 'founder',
              actorName: u.name,
              fromStage: reqRow.current_stage,
              toStage: 'approved',
              decision: 'approved',
              notes: `Approved via Institutes management (${nextPlan} plan).`,
              createdAt: now,
            });
          }
        } else if (nextStatus === 'rejected') {
          db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(inst.admin_user_id);
          db.prepare(
            "UPDATE users SET status = 'suspended' WHERE institute_id = ? AND role = 'teacher' AND status = 'active'"
          ).run(id);
          db.prepare(
            `UPDATE login_approval_requests
             SET founder_status = 'rejected', founder_approved_by = ?, founder_approved_name = ?,
                 current_stage = 'rejected', founder_approved_at = ?, updated_at = ?
             WHERE user_id = ?`
          ).run(u.uid, u.name, now, now, inst.admin_user_id);
          if (reqRow) {
            logApprovalTransition({
              requestId: reqRow.id,
              userId: inst.admin_user_id,
              role: 'institute',
              actorUid: u.uid,
              actorRole: 'founder',
              actorName: u.name,
              fromStage: reqRow.current_stage,
              toStage: 'rejected',
              decision: 'rejected',
              notes: 'Rejected via Institutes management.',
              createdAt: now,
            });
          }
        } else if (nextStatus === 'pending') {
          db.prepare("UPDATE users SET status = 'pending' WHERE id = ?").run(inst.admin_user_id);
          db.prepare(
            "UPDATE users SET status = 'pending' WHERE institute_id = ? AND role = 'teacher' AND status = 'active'"
          ).run(id);
          db.prepare(
            `UPDATE login_approval_requests
             SET founder_status = 'pending', current_stage = 'founder', updated_at = ?
             WHERE user_id = ?`
          ).run(now, inst.admin_user_id);
          if (reqRow) {
            logApprovalTransition({
              requestId: reqRow.id,
              userId: inst.admin_user_id,
              role: 'institute',
              actorUid: u.uid,
              actorRole: 'founder',
              actorName: u.name,
              fromStage: reqRow.current_stage,
              toStage: 'founder',
              decision: 'reverted_to_pending',
              notes: 'Reverted to pending via Institutes management.',
              createdAt: now,
            });
          }
        }

        createNotification(
          inst.admin_user_id,
          `Institute Registration ${nextStatus === 'approved' ? 'Approved' : 'Updated'}`,
          `Your institute "${inst.name}" status is now ${nextStatus} (${nextPlan} plan).`,
          'registration'
        );
      }
    });

    tx();
    if (!suspending && nextStatus === 'approved') {
      ensureInstituteWelcomeCredentials(id, { uid: u.uid, name: u.name });
    }
    return res.json({ ok: true });
  });

  app.get('/api/founder/users', requireRole('founder'), enforceRoleDataFilter(), (_req, res) => {
    const rows: any[] = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.institute_id, u.status, u.parent_access_key, u.created_at, i.name as institute_name
         FROM users u LEFT JOIN institutes i ON i.id = u.institute_id
         ORDER BY u.created_at DESC LIMIT 300`
      )
      .all();
    return res.json({
      users: rows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        role: r.role,
        instituteId: r.institute_id || null,
        instituteName: r.institute_name || '',
        parentAccessKey: r.parent_access_key || undefined,
        status: r.status,
        createdAt: Number(r.created_at),
      })),
    });
  });

  app.patch('/api/founder/users/:id', requireRole('founder'), (req, res) => {
    const id = String(req.params.id || '');
    const u: any = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!u) return res.status(404).json({ error: 'User not found.' });
    if (u.role === 'founder') return res.status(400).json({ error: 'Cannot modify founder status here.' });

    const { status, role, suspensionReason = '' } = req.body || {};
    const nextStatus = ['active', 'pending', 'suspended'].includes(status) ? status : u.status;
    const nextRole = ['institute', 'teacher', 'student'].includes(role) ? role : u.role;
    const nextReason =
      nextStatus === 'suspended'
        ? String(suspensionReason || '').trim().slice(0, 400) || u.suspension_reason || 'Suspended by Platform Administration.'
        : '';
    db.prepare('UPDATE users SET status = ?, role = ?, suspension_reason = ? WHERE id = ?').run(
      nextStatus,
      nextRole,
      nextReason,
      id
    );
    if (nextStatus === 'suspended') {
      invalidateUserIdCards(id, nextReason);
    }
    return res.json({ ok: true });
  });

  // Custom Form Builder CRUD
  app.get('/api/founder/forms', requireRole('founder'), enforceRoleDataFilter(), (_req, res) => {
    const rows: any[] = db.prepare('SELECT * FROM custom_forms ORDER BY updated_at DESC').all();
    const forms = rows.map((f) => ({
      id: f.id,
      slug: f.slug,
      title: f.title,
      description: f.description,
      category: f.category,
      targetRole: f.target_role,
      accentColor: f.accent_color,
      fields: JSON.parse(f.fields_json || '[]'),
      published: Boolean(f.published),
      submissionCount:
        (db.prepare('SELECT COUNT(*) as c FROM form_submissions WHERE form_id = ?').get(f.id) as any)?.c || 0,
      createdAt: Number(f.created_at),
      updatedAt: Number(f.updated_at),
    }));
    return res.json({ forms });
  });

  app.post('/api/founder/forms', requireRole('founder'), (req, res) => {
    const {
      title,
      description = '',
      category = 'general',
      targetRole = 'none',
      accentColor = '#1D4ED8',
      fields = [],
      published = true,
    } = req.body || {};
    const cleanTitle = String(title || '').trim().slice(0, 140);
    if (!cleanTitle) return res.status(400).json({ error: 'Form title is required.' });

    const id = `frm_${crypto.randomBytes(5).toString('hex')}`;
    let slug = slugify(cleanTitle);
    if (db.prepare('SELECT 1 FROM custom_forms WHERE slug = ?').get(slug)) {
      slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
    }
    const now = Date.now();
    db.prepare(
      `INSERT INTO custom_forms (id, slug, title, description, category, target_role, accent_color, fields_json, published, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      slug,
      cleanTitle,
      String(description || '').slice(0, 600),
      String(category),
      String(targetRole),
      String(accentColor || '#1D4ED8').slice(0, 20),
      JSON.stringify(Array.isArray(fields) ? fields : []),
      published ? 1 : 0,
      now,
      now
    );

    return res.status(201).json({
      form: {
        id,
        slug,
        title: cleanTitle,
        description,
        category,
        targetRole,
        accentColor,
        fields,
        published: Boolean(published),
        submissionCount: 0,
        createdAt: now,
        updatedAt: now,
      },
    });
  });

  app.put('/api/founder/forms/:id', requireRole('founder'), (req, res) => {
    const id = String(req.params.id || '');
    const existing: any = db.prepare('SELECT * FROM custom_forms WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Form not found.' });

    const { title, description, category, targetRole, accentColor, fields, published } = req.body || {};
    const now = Date.now();
    db.prepare(
      `UPDATE custom_forms
       SET title = ?, description = ?, category = ?, target_role = ?, accent_color = ?, fields_json = ?, published = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      title !== undefined ? String(title).trim().slice(0, 140) : existing.title,
      description !== undefined ? String(description).slice(0, 600) : existing.description,
      category !== undefined ? String(category) : existing.category,
      targetRole !== undefined ? String(targetRole) : existing.target_role,
      accentColor !== undefined ? String(accentColor).slice(0, 20) : existing.accent_color,
      fields !== undefined ? JSON.stringify(fields) : existing.fields_json,
      published !== undefined ? (published ? 1 : 0) : existing.published,
      now,
      id
    );
    return res.json({ ok: true });
  });

  app.delete('/api/founder/forms/:id', requireRole('founder'), (req, res) => {
    const id = String(req.params.id || '');
    db.prepare('DELETE FROM custom_forms WHERE id = ?').run(id);
    db.prepare('DELETE FROM form_submissions WHERE form_id = ?').run(id);
    return res.json({ ok: true });
  });

  app.get('/api/founder/submissions', requireRole('founder'), enforceRoleDataFilter(), (req, res) => {
    const formId = req.query.formId ? String(req.query.formId) : null;
    const rows: any[] = formId
      ? db
          .prepare(
            `SELECT s.*, f.title as form_title, f.category as form_category, f.target_role
             FROM form_submissions s JOIN custom_forms f ON f.id = s.form_id
             WHERE s.form_id = ? ORDER BY s.created_at DESC`
          )
          .all(formId)
      : db
          .prepare(
            `SELECT s.*, f.title as form_title, f.category as form_category, f.target_role
             FROM form_submissions s JOIN custom_forms f ON f.id = s.form_id
             ORDER BY s.created_at DESC LIMIT 300`
          )
          .all();

    return res.json({
      submissions: rows.map((r) => ({
        id: r.id,
        formId: r.form_id,
        formTitle: r.form_title,
        formCategory: r.form_category,
        targetRole: r.target_role,
        applicantName: r.applicant_name,
        applicantEmail: r.applicant_email,
        answers: JSON.parse(r.answers_json || '{}'),
        files: JSON.parse(r.files_json || '[]'),
        status: r.status,
        reviewerNotes: r.reviewer_notes || '',
        inviteToken: r.invite_token || '',
        createdAt: Number(r.created_at),
      })),
    });
  });

  // Review submission: Approve (auto-creates account + invite setup link!), Reject, or Request Info
  app.patch('/api/founder/submissions/:id', requireRole('founder'), (req, res) => {
    const id = String(req.params.id || '');
    const sub: any = db
      .prepare(
        `SELECT s.*, f.target_role, f.title as form_title
         FROM form_submissions s JOIN custom_forms f ON f.id = s.form_id
         WHERE s.id = ?`
      )
      .get(id);
    if (!sub) return res.status(404).json({ error: 'Submission not found.' });

    const { status, reviewerNotes = '' } = req.body || {};
    if (!['approved', 'rejected', 'info_requested', 'pending'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status.' });
    }

    let inviteToken = sub.invite_token || '';
    if (
      status === 'approved' &&
      sub.target_role &&
      sub.target_role !== 'none' &&
      sub.applicant_email &&
      sub.applicant_email.includes('@')
    ) {
      const existingUser: any = db
        .prepare('SELECT * FROM users WHERE email = ?')
        .get(sub.applicant_email.toLowerCase());
      const now = Date.now();

      if (!existingUser) {
        inviteToken = `inv_${crypto.randomBytes(12).toString('hex')}`;
        const newUid = `usr_${crypto.randomBytes(6).toString('hex')}`;
        let instId: string | null = null;

        if (sub.target_role === 'institute') {
          instId = `inst_${crypto.randomBytes(6).toString('hex')}`;
          const answers = JSON.parse(sub.answers_json || '{}');
          const instName =
            answers.f_inst_name || sub.applicant_name || 'Approved Institute';
          db.prepare(
            `INSERT INTO institutes (id, name, admin_user_id, admin_name, admin_email, phone, address, plan, ai_daily_limit, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'academy', 250, 'approved', ?)`
          ).run(
            instId,
            String(instName).slice(0, 140),
            newUid,
            sub.applicant_name,
            sub.applicant_email.toLowerCase(),
            String(answers.f_phone || '').slice(0, 40),
            String(answers.f_address || '').slice(0, 240),
            now
          );
        }

        // Placeholder unguessable scrypt hash until user sets password via invite link
        const tempHash = hashPassword(crypto.randomBytes(24).toString('hex'));
        const parentKey = sub.target_role === 'student' ? generateUniqueParentKey() : null;
        db.prepare(
          `INSERT INTO users (id, name, email, password_hash, role, institute_id, status, invite_token, parent_access_key, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
        ).run(
          newUid,
          sub.applicant_name,
          sub.applicant_email.toLowerCase(),
          tempHash,
          sub.target_role,
          instId,
          inviteToken,
          parentKey,
          now
        );

        createNotification(
          newUid,
          'Registration Approved',
          `Your ${sub.form_title} submission was approved. Welcome to EDU by DeenJourney!`,
          'registration'
        );
      } else {
        db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(existingUser.id);
        createNotification(
          existingUser.id,
          'Application Approved',
          `Your ${sub.form_title} submission has been approved.`,
          'registration'
        );
      }
    }

    db.prepare(
      'UPDATE form_submissions SET status = ?, reviewer_notes = ?, invite_token = ? WHERE id = ?'
    ).run(status, String(reviewerNotes || '').slice(0, 500), inviteToken, id);

    return res.json({
      ok: true,
      inviteToken,
      inviteUrl: inviteToken ? `/?invite=${inviteToken}` : '',
    });
  });

  // =========================================================================
  // INSTITUTE MANAGEMENT ROUTES
  // =========================================================================
  app.get('/api/institute/overview', requireRole('institute', 'founder'), enforceRoleDataFilter(), (req: AuthedRequest, res) => {
    const instId =
      req.authUser!.role === 'founder' && req.query.instituteId
        ? String(req.query.instituteId)
        : req.authUser!.instituteId;
    if (!instId) return res.status(404).json({ error: 'No institute linked to this account.' });

    const inst: any = db.prepare('SELECT * FROM institutes WHERE id = ?').get(instId);
    if (!inst) return res.status(404).json({ error: 'Institute not found.' });

    const teachers: any[] = db
      .prepare(
        `SELECT id, name, email, status, created_at FROM users WHERE institute_id = ? AND role = 'teacher' ORDER BY created_at DESC`
      )
      .all(instId);
    const students: any[] = db
      .prepare(
        `SELECT id, name, email, status, parent_access_key as parentAccessKey, created_at FROM users WHERE institute_id = ? AND role = 'student' ORDER BY created_at DESC`
      )
      .all(instId);
    const classrooms: any[] = db
      .prepare('SELECT * FROM classrooms WHERE institute_id = ? ORDER BY created_at DESC')
      .all(instId);

    const teacherMetrics = teachers.map((t) => ({
      ...t,
      classroomCount: classrooms.filter((c) => c.owner_uid === t.id).length,
      homeworkCount:
        (db.prepare('SELECT COUNT(*) as c FROM homework WHERE teacher_uid = ?').get(t.id) as any)?.c || 0,
    }));

    const welcomeCredentials = ensureInstituteWelcomeCredentials(instId);

    return res.json({
      institute: {
        id: inst.id,
        name: inst.name,
        adminUserId: inst.admin_user_id,
        adminName: inst.admin_name,
        adminEmail: inst.admin_email,
        phone: inst.phone || '',
        address: inst.address || '',
        teachingMode: ['online', 'offline', 'both'].includes(inst.teaching_mode)
          ? inst.teaching_mode
          : 'both',
        campusRooms: inst.campus_rooms || '',
        campusTimings: inst.campus_timings || '',
        smartBoardEnabled:
          inst.smart_board_enabled !== undefined ? Boolean(inst.smart_board_enabled) : true,
        plan: inst.plan,
        aiDailyLimit: Number(inst.ai_daily_limit),
        status: inst.status,
        createdAt: Number(inst.created_at),
      },
      officialCertificate: welcomeCredentials.certificate,
      officialIdCard: welcomeCredentials.idCard,
      teachers: teacherMetrics,
      students,
      classrooms: classrooms.map(serializeClassroom),
    });
  });

  app.patch('/api/institute/details', requireRole('institute'), (req: AuthedRequest, res) => {
    const instId = req.authUser!.instituteId;
    if (!instId) return res.status(404).json({ error: 'No institute linked.' });
    const { name, phone, address, plan, teachingMode, campusRooms, campusTimings, smartBoardEnabled } =
      req.body || {};
    const inst: any = db.prepare('SELECT * FROM institutes WHERE id = ?').get(instId);
    if (!inst) return res.status(404).json({ error: 'Institute not found.' });

    const nextMode = ['online', 'offline', 'both'].includes(String(teachingMode))
      ? String(teachingMode)
      : inst.teaching_mode || 'both';
    const nextPhone = phone !== undefined ? String(phone).trim().slice(0, 40) : inst.phone || '';
    const nextAddress =
      address !== undefined ? String(address).trim().slice(0, 240) : inst.address || '';

    if ((nextMode === 'offline' || nextMode === 'both') && (!nextAddress || !nextPhone)) {
      return res.status(400).json({
        error: 'Physical Campus Address and Contact Phone are required for Offline or Hybrid mode.',
      });
    }

    // Only Founder Admin can upgrade an institution to a paid plan (academy/enterprise).
    // Institutions may keep or switch to the Free plan directly.
    if (plan && plan !== inst.plan && plan !== 'free') {
      return res.status(403).json({
        error:
          'Paid plans are activated directly by the Founder Admin after WhatsApp or Email confirmation. You may keep the Free plan or request an upgrade via WhatsApp/Email.',
      });
    }
    const nextPlan = plan === 'free' ? 'free' : inst.plan;

    db.prepare(
      `UPDATE institutes
       SET name = ?, phone = ?, address = ?, plan = ?,
           teaching_mode = ?, campus_rooms = ?, campus_timings = ?, smart_board_enabled = ?
       WHERE id = ?`
    ).run(
      name ? String(name).trim().slice(0, 140) : inst.name,
      nextPhone,
      nextAddress,
      nextPlan,
      nextMode,
      campusRooms !== undefined ? String(campusRooms).trim().slice(0, 240) : inst.campus_rooms || '',
      campusTimings !== undefined
        ? String(campusTimings).trim().slice(0, 120)
        : inst.campus_timings || '',
      smartBoardEnabled !== undefined
        ? smartBoardEnabled
          ? 1
          : 0
        : inst.smart_board_enabled ?? 1,
      instId
    );
    return res.json({ ok: true });
  });

  app.post('/api/institute/members', requireRole('institute'), (req: AuthedRequest, res) => {
    const instId = req.authUser!.instituteId;
    if (!instId) return res.status(404).json({ error: 'No institute linked.' });

    const { name, email, password, role } = req.body || {};
    if (!['teacher', 'student'].includes(role)) {
      return res.status(400).json({ error: 'Role must be teacher or student.' });
    }
    const cleanName = String(name || '').trim().slice(0, 120);
    const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 254);
    const cleanPass = String(password || '');
    if (!cleanName || !cleanEmail.includes('@') || cleanPass.length < 6) {
      return res.status(400).json({ error: 'Valid name, email, and password (min 6 chars) required.' });
    }

    const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (exists) return res.status(409).json({ error: 'Email already registered.' });

    const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    const parentKey = role === 'student' ? generateUniqueParentKey() : null;
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, institute_id, status, parent_access_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`
    ).run(id, cleanName, cleanEmail, hashPassword(cleanPass), role, instId, parentKey, now);

    createNotification(
      id,
      'Welcome to EDU by DeenJourney',
      `Your institute registered your ${role} account. You can now join classrooms.`,
      'registration'
    );

    return res.status(201).json({
      member: {
        id,
        name: cleanName,
        email: cleanEmail,
        role,
        parentAccessKey: parentKey || undefined,
        status: 'active',
        createdAt: now,
      },
    });
  });

  // Remove Student or Teacher from Institution (Automatically invalidates their Official ID Card!)
  app.delete('/api/institute/members/:id', requireRole('institute'), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const instId = u.instituteId;
    if (!instId) return res.status(404).json({ error: 'No institute linked.' });

    const targetId = String(req.params.id || '');
    const target: any = db
      .prepare("SELECT id, name, role, institute_id FROM users WHERE id = ? AND role IN ('student', 'teacher')")
      .get(targetId);

    if (!target || target.institute_id !== instId) {
      return res.status(404).json({ error: 'Student or teacher not found in your institution.' });
    }

    const removalReason =
      target.role === 'student'
        ? 'Removed as student by institution administration'
        : 'Removed as teacher by institution administration';

    db.prepare(
      "UPDATE users SET institute_id = NULL, status = 'suspended', suspension_reason = ? WHERE id = ?"
    ).run(removalReason, target.id);

    if (target.role === 'student') {
      db.prepare('DELETE FROM classroom_enrollments WHERE student_uid = ?').run(target.id);
    }

    const invalidatedCards = invalidateUserIdCards(target.id, removalReason);

    createNotification(
      target.id,
      `Removed from Institution — ID Card Invalidated`,
      `${removalReason}. Your Official EDU by DeenJourney ID Card is now marked INVALID.`,
      'announcement'
    );

    writeAuditLog(
      u.uid,
      u.role,
      'institute_member_removed',
      'user',
      target.id,
      JSON.stringify({ targetRole: target.role, instituteId: instId, invalidatedCards })
    );

    return res.json({
      ok: true,
      invalidatedCards,
      message: `${target.name} has been removed and their Official App ID Card is now INVALID.`,
    });
  });

  // =========================================================================
  // CLASSROOMS, BOARD HISTORY & TEMPLATES
  // =========================================================================
  app.get('/api/classrooms', optionalAuth, enforceRoleDataFilter(), (req: AuthedRequest, res) => {
    const u = req.authUser;
    let rows: any[];
    if (!u) {
      // Public visitors must not see room codes / owner ids of real classrooms.
      return res.json({ classrooms: [] });
    }
    if (u.role === 'parent' || u.role === 'fee_admin') {
      return res.json({ classrooms: [] });
    }
    if (u.role === 'founder') {
      rows = db.prepare('SELECT * FROM classrooms ORDER BY created_at DESC LIMIT 120').all();
    } else if (u.role === 'institute' && u.instituteId) {
      rows = db
        .prepare('SELECT * FROM classrooms WHERE institute_id = ? OR owner_uid = ? ORDER BY created_at DESC')
        .all(u.instituteId, u.uid);
    } else if (u.role === 'teacher') {
      rows = u.instituteId
        ? db
            .prepare('SELECT * FROM classrooms WHERE owner_uid = ? OR institute_id = ? ORDER BY created_at DESC')
            .all(u.uid, u.instituteId)
        : db.prepare('SELECT * FROM classrooms WHERE owner_uid = ? ORDER BY created_at DESC').all(u.uid);
    } else {
      // Student sees enrolled classrooms + institute classrooms
      rows = db
        .prepare(
          `SELECT DISTINCT c.* FROM classrooms c
           LEFT JOIN classroom_enrollments e ON e.classroom_id = c.id
           WHERE e.student_uid = ? OR (c.institute_id IS NOT NULL AND c.institute_id = ?)
           ORDER BY c.created_at DESC`
        )
        .all(u.uid, u.instituteId || '');
    }
    return res.json({ classrooms: rows.map(serializeClassroom) });
  });

  app.get('/api/classrooms/by-code/:code', requireAuth, enforceRoleDataFilter(), (req: AuthedRequest, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (req.authUser!.role === 'parent' || req.authUser!.role === 'fee_admin') {
      return res.status(403).json({ error: 'Parent and Fee Admin accounts cannot join live classrooms.' });
    }
    const row: any = db.prepare('SELECT * FROM classrooms WHERE room_code = ?').get(code);
    if (!row) return res.status(404).json({ error: 'No classroom found for that code.' });

    // Auto-enroll student when joining by code
    if (req.authUser!.role === 'student') {
      db.prepare(
        `INSERT OR IGNORE INTO classroom_enrollments (classroom_id, student_uid, enrolled_at) VALUES (?, ?, ?)`
      ).run(row.id, req.authUser!.uid, Date.now());
    }
    return res.json({ classroom: serializeClassroom(row) });
  });

  app.post('/api/classrooms', requireRole('founder', 'institute', 'teacher'), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const {
      title,
      subject = 'General',
      assignedTeacherId,
      classMode = 'online',
      roomLocation = '',
      batchTiming = '',
      smartBoardMode = true,
      scheduledAt = null,
      meetUri = '',
      meetSpaceName = '',
      defaultSurface = 'whiteboard',
      customBgColor = '#FFFFFF',
      allowStudentDrawing = true,
      lateThresholdMinutes = 10,
    } = req.body || {};

    const cleanTitle = String(title || '').trim().slice(0, 140);
    if (!cleanTitle) return res.status(400).json({ error: 'Classroom title is required.' });

    const cleanClassMode: 'online' | 'offline' = classMode === 'offline' ? 'offline' : 'online';
    const cleanRoomLocation = String(roomLocation || '').trim().slice(0, 120);
    const cleanBatchTiming = String(batchTiming || '').trim().slice(0, 120);
    const cleanSmartBoard = smartBoardMode !== false ? 1 : 0;

    if (cleanClassMode === 'offline' && !cleanRoomLocation) {
      return res.status(400).json({
        error: 'Physical Classroom / Room No. (e.g. Room 204 · Ground Floor) is required for Offline classes.',
      });
    }

    let ownerUid = u.uid;
    let hostName = u.name;
    if (assignedTeacherId && (u.role === 'institute' || u.role === 'founder')) {
      const teacher: any =
        u.role === 'founder'
          ? db.prepare("SELECT id, name FROM users WHERE id = ? AND role = 'teacher' AND status = 'active'").get(String(assignedTeacherId))
          : db
              .prepare(
                "SELECT id, name FROM users WHERE id = ? AND role = 'teacher' AND status = 'active' AND institute_id = ?"
              )
              .get(String(assignedTeacherId), u.instituteId || '');
      if (!teacher) {
        return res.status(403).json({ error: 'You can only assign active teachers belonging to your institution.' });
      }
      ownerUid = teacher.id;
      hostName = teacher.name;
    }

    const id = `cls_${crypto.randomBytes(6).toString('hex')}`;
    let roomCode = generateRoomCode();
    while (db.prepare('SELECT 1 FROM classrooms WHERE room_code = ?').get(roomCode)) {
      roomCode = generateRoomCode();
    }
    const now = Date.now();
    const safeMeetUri = cleanClassMode === 'online' ? sanitizeHttpUrl(meetUri) : '';
    const safeMeetSpace = cleanClassMode === 'online' ? String(meetSpaceName || '').slice(0, 256) : '';
    const schedTs = scheduledAt ? Number(scheduledAt) : null;

    db.prepare(
      `INSERT INTO classrooms (
        id, room_code, title, subject, owner_uid, host_name, institute_id,
        class_mode, room_location, batch_timing, smart_board_mode,
        scheduled_at, meet_uri, meet_space_name, default_surface, custom_bg_color,
        allow_student_drawing, chat_restricted, late_threshold_minutes, status, session_started_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
    ).run(
      id,
      roomCode,
      cleanTitle,
      String(subject || 'General').trim().slice(0, 80),
      ownerUid,
      hostName,
      u.instituteId || null,
      cleanClassMode,
      cleanRoomLocation,
      cleanBatchTiming,
      cleanSmartBoard,
      schedTs,
      safeMeetUri,
      safeMeetSpace,
      String(defaultSurface || 'whiteboard'),
      String(customBgColor || '#FFFFFF'),
      allowStudentDrawing ? 1 : 0,
      Math.max(0, Math.min(120, Number(lateThresholdMinutes) || 10)),
      schedTs && schedTs > now ? 'scheduled' : 'active',
      now,
      now
    );

    const row = getClassroomRow(id);
    loadRoomBoardState(id);
    return res.status(201).json({ classroom: serializeClassroom(row) });
  });

  app.patch('/api/classrooms/:id', requireRole('founder', 'institute', 'teacher'), (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    const existing = getClassroomRow(id);
    if (!existing) return res.status(404).json({ error: 'Classroom not found.' });
    const u = req.authUser!;
    if (u.role === 'teacher' && existing.owner_uid !== u.uid) {
      return res.status(403).json({ error: 'Only the classroom host can modify settings.' });
    }
    if (
      u.role === 'institute' &&
      existing.owner_uid !== u.uid &&
      (!u.instituteId || existing.institute_id !== u.instituteId)
    ) {
      return res.status(403).json({ error: 'You can only modify classrooms belonging to your own institution.' });
    }

    const {
      meetUri,
      meetSpaceName,
      allowStudentDrawing,
      chatRestricted,
      status,
      title,
      scheduledAt,
      classMode,
      roomLocation,
      batchTiming,
      smartBoardMode,
    } = req.body || {};

    const nextClassMode =
      classMode !== undefined
        ? classMode === 'offline'
          ? 'offline'
          : 'online'
        : existing.class_mode || 'online';
    const nextRoomLocation =
      roomLocation !== undefined
        ? String(roomLocation).trim().slice(0, 120)
        : existing.room_location || '';
    const nextBatchTiming =
      batchTiming !== undefined
        ? String(batchTiming).trim().slice(0, 120)
        : existing.batch_timing || '';
    const nextSmartBoard =
      smartBoardMode !== undefined ? (smartBoardMode ? 1 : 0) : existing.smart_board_mode ?? 1;
    const nextMeetUri = meetUri !== undefined ? sanitizeHttpUrl(meetUri) : existing.meet_uri;
    const nextMeetSpace =
      meetSpaceName !== undefined ? String(meetSpaceName).slice(0, 256) : existing.meet_space_name;
    const nextAllowDraw =
      allowStudentDrawing !== undefined ? (allowStudentDrawing ? 1 : 0) : existing.allow_student_drawing;
    const nextChatRestricted =
      chatRestricted !== undefined ? (chatRestricted ? 1 : 0) : existing.chat_restricted;
    const nextStatus = ['active', 'scheduled', 'ended'].includes(status) ? status : existing.status;
    const nextTitle = title !== undefined ? String(title).trim().slice(0, 140) : existing.title;
    const nextSched = scheduledAt !== undefined ? (scheduledAt ? Number(scheduledAt) : null) : existing.scheduled_at;

    db.prepare(
      `UPDATE classrooms
       SET title = ?, class_mode = ?, room_location = ?, batch_timing = ?, smart_board_mode = ?,
           meet_uri = ?, meet_space_name = ?, allow_student_drawing = ?, chat_restricted = ?, status = ?, scheduled_at = ?
       WHERE id = ?`
    ).run(
      nextTitle,
      nextClassMode,
      nextRoomLocation,
      nextBatchTiming,
      nextSmartBoard,
      nextMeetUri,
      nextMeetSpace,
      nextAllowDraw,
      nextChatRestricted,
      nextStatus,
      nextSched,
      id
    );

    const cached = roomBoardCache.get(id);
    if (cached) {
      cached.allowStudentDrawing = Boolean(nextAllowDraw);
      cached.chatRestricted = Boolean(nextChatRestricted);
    }

    const updated = serializeClassroom(getClassroomRow(id));
    broadcastToRoom(id, { type: 'classroom:updated', classroom: updated });
    return res.json({ classroom: updated });
  });

  app.delete('/api/classrooms/:id', requireRole('founder', 'institute', 'teacher'), (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    const existing = getClassroomRow(id);
    if (!existing) return res.status(404).json({ error: 'Classroom not found.' });
    const u = req.authUser!;
    if (u.role === 'teacher' && existing.owner_uid !== u.uid) {
      return res.status(403).json({ error: 'Only the host can delete this classroom.' });
    }
    if (
      u.role === 'institute' &&
      existing.owner_uid !== u.uid &&
      (!u.instituteId || existing.institute_id !== u.instituteId)
    ) {
      return res.status(403).json({ error: 'You can only delete classrooms belonging to your own institution.' });
    }
    db.prepare('DELETE FROM classrooms WHERE id = ?').run(id);
    db.prepare('DELETE FROM board_states WHERE classroom_id = ?').run(id);
    db.prepare('DELETE FROM attendance_records WHERE classroom_id = ?').run(id);
    db.prepare('DELETE FROM chat_messages WHERE classroom_id = ?').run(id);
    db.prepare('DELETE FROM classroom_enrollments WHERE classroom_id = ?').run(id);
    roomBoardCache.delete(id);
    return res.json({ ok: true });
  });

  // Board Snapshots (History) & Templates
  // Whiteboard pages for offline caching (used by Offline Classroom Mode)
  app.get('/api/classrooms/:id/board', requireAuth, (req: AuthedRequest, res) => {
    const cls = getClassroomRow(String(req.params.id));
    if (!cls || !canAccessClassroom(req.authUser!, cls)) {
      return res.status(404).json({ error: 'Classroom not found.' });
    }
    const state = loadRoomBoardState(cls.id);
    return res.json({
      pages: state.pages,
      surface: state.surface,
      customBgColor: state.customBgColor,
      updatedAt: Date.now(),
    });
  });

  app.get('/api/classrooms/:id/snapshots', requireAuth, (req: AuthedRequest, res) => {
    const cls = getClassroomRow(String(req.params.id));
    if (!cls || !canAccessClassroom(req.authUser!, cls)) {
      return res.status(404).json({ error: 'Classroom not found.' });
    }
    const rows: any[] = db
      .prepare(
        'SELECT id, classroom_id, label, created_by, created_at FROM board_snapshots WHERE classroom_id = ? ORDER BY created_at DESC LIMIT 30'
      )
      .all(String(req.params.id));
    return res.json({
      snapshots: rows.map((r) => ({
        id: r.id,
        classroomId: r.classroom_id,
        label: r.label,
        createdBy: r.created_by,
        createdAt: Number(r.created_at),
      })),
    });
  });

  app.post('/api/classrooms/:id/snapshots', requireRole('founder', 'institute', 'teacher'), (req: AuthedRequest, res) => {
    const classId = String(req.params.id);
    const clsRow = getClassroomRow(classId);
    if (!clsRow || !canAccessClassroom(req.authUser!, clsRow)) {
      return res.status(404).json({ error: 'Classroom not found.' });
    }
    const state = loadRoomBoardState(classId);
    const label = String(req.body?.label || `Snapshot ${new Date().toLocaleTimeString()}`).slice(0, 120);
    const id = `snp_${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    db.prepare(
      `INSERT INTO board_snapshots (id, classroom_id, label, pages_json, surface, custom_bg_color, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, classId, label, JSON.stringify(state.pages), state.surface, state.customBgColor, req.authUser!.name, now);
    return res.status(201).json({
      snapshot: { id, classroomId: classId, label, createdBy: req.authUser!.name, createdAt: now },
    });
  });

  app.post('/api/classrooms/:id/snapshots/:snapId/restore', requireRole('founder', 'institute', 'teacher'), (req: AuthedRequest, res) => {
    const classId = String(req.params.id);
    const clsRow = getClassroomRow(classId);
    if (!clsRow || !canAccessClassroom(req.authUser!, clsRow)) {
      return res.status(404).json({ error: 'Classroom not found.' });
    }
    const snap: any = db
      .prepare('SELECT * FROM board_snapshots WHERE id = ? AND classroom_id = ?')
      .get(String(req.params.snapId), classId);
    if (!snap) return res.status(404).json({ error: 'Snapshot not found.' });

    const state = loadRoomBoardState(classId);
    state.pages = JSON.parse(snap.pages_json || '[]');
    state.activePageIndex = 0;
    state.surface = snap.surface;
    state.customBgColor = snap.custom_bg_color;
    persistRoomBoardState(classId, state);

    broadcastToRoom(classId, {
      type: 'board:pages_sync',
      pages: state.pages,
      activePageIndex: 0,
    });
    broadcastToRoom(classId, {
      type: 'board:surface',
      surface: state.surface,
      customBgColor: state.customBgColor,
    });
    return res.json({ ok: true, boardState: state });
  });

  // =========================================================================
  // CLASSROOM LEARNING RESOURCES (Upload, Share Links & Study Notes)
  // =========================================================================
  const VALID_RESOURCE_CATEGORIES = new Set([
    'notes',
    'slides',
    'worksheet',
    'video',
    'link',
    'reference',
  ]);
  const VALID_RESOURCE_TYPES = new Set(['file', 'link', 'note']);

  const mapResourceRow = (r: any) => ({
    id: r.id,
    classroomId: r.classroom_id,
    classroomTitle: r.classroom_title || undefined,
    classroomSubject: r.classroom_subject || undefined,
    roomCode: r.room_code || undefined,
    instituteId: r.institute_id || null,
    uploadedByUid: r.uploaded_by_uid,
    uploadedByName: r.uploaded_by_name,
    title: r.title,
    description: r.description || '',
    category: r.category,
    resourceType: r.resource_type,
    fileUrl: r.file_url || '',
    fileName: r.file_name || '',
    fileMime: r.file_mime || '',
    fileSizeBytes: Number(r.file_size_bytes || 0),
    externalUrl: r.external_url || '',
    noteContent: r.note_content || '',
    pinned: Boolean(r.pinned),
    createdAt: Number(r.created_at),
  });

  app.get('/api/resources', requireAuth, enforceRoleDataFilter(), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    if (u.role === 'fee_admin') {
      return res.status(403).json({ error: 'Fee Admin access is restricted to fee collection only.' });
    }
    const filterClassroomId = String(req.query.classroomId || '').trim();
    const rows: any[] = filterClassroomId
      ? db
          .prepare(
            `SELECT r.*, c.title AS classroom_title, c.subject AS classroom_subject, c.room_code
             FROM classroom_resources r
             JOIN classrooms c ON c.id = r.classroom_id
             WHERE r.classroom_id = ?
             ORDER BY r.pinned DESC, r.created_at DESC
             LIMIT 200`
          )
          .all(filterClassroomId)
      : db
          .prepare(
            `SELECT r.*, c.title AS classroom_title, c.subject AS classroom_subject, c.room_code
             FROM classroom_resources r
             JOIN classrooms c ON c.id = r.classroom_id
             ORDER BY r.pinned DESC, r.created_at DESC
             LIMIT 250`
          )
          .all();

    const accessCache = new Map<string, boolean>();
    const visible = rows.filter((r) => {
      if (!accessCache.has(r.classroom_id)) {
        const clsRow = getClassroomRow(r.classroom_id);
        accessCache.set(r.classroom_id, Boolean(clsRow && canAccessClassroom(u, clsRow)));
      }
      return accessCache.get(r.classroom_id);
    });

    return res.json({ resources: visible.map(mapResourceRow) });
  });

  app.get('/api/classrooms/:id/resources', requireAuth, enforceRoleDataFilter(), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const classId = String(req.params.id);
    const clsRow = getClassroomRow(classId);
    if (!clsRow || !canAccessClassroom(u, clsRow)) {
      return res.status(404).json({ error: 'Classroom not found or access denied.' });
    }
    const rows: any[] = db
      .prepare(
        `SELECT r.*, c.title AS classroom_title, c.subject AS classroom_subject, c.room_code
         FROM classroom_resources r
         JOIN classrooms c ON c.id = r.classroom_id
         WHERE r.classroom_id = ?
         ORDER BY r.pinned DESC, r.created_at DESC
         LIMIT 200`
      )
      .all(classId);
    return res.json({ resources: rows.map(mapResourceRow) });
  });

  app.post(
    '/api/classrooms/:id/resources',
    requireRole('founder', 'institute', 'teacher'),
    (req: AuthedRequest, res) => {
      const u = req.authUser!;
      const classId = String(req.params.id);
      const clsRow = getClassroomRow(classId);
      if (!clsRow || !canAccessClassroom(u, clsRow)) {
        return res.status(404).json({ error: 'Classroom not found or access denied.' });
      }

      const {
        title,
        description,
        category,
        resourceType,
        fileName,
        dataBase64,
        fileMime,
        externalUrl,
        noteContent,
        pinned,
      } = req.body || {};

      const cleanTitle = String(title || '').trim().slice(0, 160);
      if (cleanTitle.length < 2) {
        return res.status(400).json({ error: 'Please enter a resource title (at least 2 characters).' });
      }
      const cleanDesc = String(description || '').trim().slice(0, 1000);
      const cleanCategory = VALID_RESOURCE_CATEGORIES.has(String(category))
        ? String(category)
        : 'notes';
      const cleanType = VALID_RESOURCE_TYPES.has(String(resourceType))
        ? String(resourceType)
        : 'file';

      let savedFileUrl = '';
      let savedFileName = '';
      let savedFileMime = String(fileMime || '').trim().slice(0, 120);
      let savedFileSize = 0;
      let cleanExternalUrl = '';
      let cleanNoteContent = '';

      if (cleanType === 'file') {
        if (!fileName || !dataBase64) {
          return res.status(400).json({ error: 'Please select a file to upload.' });
        }
        try {
          const uploaded = saveSafeUpload(String(fileName), String(dataBase64));
          savedFileUrl = uploaded.url;
          savedFileName = uploaded.safeName;
          savedFileSize = uploaded.sizeBytes;
        } catch (err: any) {
          return res.status(400).json({ error: err?.message || 'File upload failed.' });
        }
      } else if (cleanType === 'link') {
        cleanExternalUrl = sanitizeHttpUrl(String(externalUrl || '').trim());
        if (!cleanExternalUrl) {
          return res
            .status(400)
            .json({ error: 'Please enter a valid http:// or https:// resource link.' });
        }
      } else {
        cleanNoteContent = String(noteContent || '').trim().slice(0, 12000);
        if (cleanNoteContent.length < 5) {
          return res
            .status(400)
            .json({ error: 'Please enter study note content (at least 5 characters).' });
        }
      }

      const id = `res_${crypto.randomBytes(6).toString('hex')}`;
      const now = Date.now();
      const isPinned = pinned ? 1 : 0;

      db.prepare(
        `INSERT INTO classroom_resources (
          id, classroom_id, institute_id, uploaded_by_uid, uploaded_by_name,
          title, description, category, resource_type,
          file_url, file_name, file_mime, file_size_bytes,
          external_url, note_content, pinned, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        classId,
        clsRow.institute_id || u.instituteId || null,
        u.uid,
        u.name,
        cleanTitle,
        cleanDesc,
        cleanCategory,
        cleanType,
        savedFileUrl,
        savedFileName,
        savedFileMime,
        savedFileSize,
        cleanExternalUrl,
        cleanNoteContent,
        isPinned,
        now
      );

      const enrolled: any[] = db
        .prepare('SELECT student_uid FROM classroom_enrollments WHERE classroom_id = ?')
        .all(classId);
      for (const row of enrolled) {
        createNotification(
          row.student_uid,
          `New Learning Resource: ${cleanTitle}`,
          `${u.name} shared a new ${cleanCategory} resource in "${clsRow.title}". Access it anytime in Classroom Studio or Student Dashboard.`,
          'announcement'
        );
      }

      const createdRow: any = db
        .prepare(
          `SELECT r.*, c.title AS classroom_title, c.subject AS classroom_subject, c.room_code
           FROM classroom_resources r
           JOIN classrooms c ON c.id = r.classroom_id
           WHERE r.id = ?`
        )
        .get(id);
      const resource = mapResourceRow(createdRow);

      broadcastToRoom(classId, {
        type: 'resources:updated',
        classroomId: classId,
        resource,
      });

      writeAuditLog(
        u.uid,
        u.role,
        clsRow.institute_id || u.instituteId || null,
        'classroom_resource_shared',
        'classroom_resource',
        id,
        `${cleanTitle} (${cleanType}) in ${clsRow.title}`
      );

      return res.status(201).json({ resource });
    }
  );

  app.patch(
    '/api/classrooms/:id/resources/:resourceId',
    requireRole('founder', 'institute', 'teacher'),
    (req: AuthedRequest, res) => {
      const u = req.authUser!;
      const classId = String(req.params.id);
      const resourceId = String(req.params.resourceId);
      const clsRow = getClassroomRow(classId);
      if (!clsRow || !canAccessClassroom(u, clsRow)) {
        return res.status(404).json({ error: 'Classroom not found or access denied.' });
      }
      const existing: any = db
        .prepare('SELECT * FROM classroom_resources WHERE id = ? AND classroom_id = ?')
        .get(resourceId, classId);
      if (!existing) {
        return res.status(404).json({ error: 'Resource not found.' });
      }

      const nextTitle =
        req.body?.title !== undefined
          ? String(req.body.title).trim().slice(0, 160) || existing.title
          : existing.title;
      const nextDesc =
        req.body?.description !== undefined
          ? String(req.body.description).trim().slice(0, 1000)
          : existing.description;
      const nextPinned =
        req.body?.pinned !== undefined ? (req.body.pinned ? 1 : 0) : existing.pinned;

      db.prepare(
        'UPDATE classroom_resources SET title = ?, description = ?, pinned = ? WHERE id = ?'
      ).run(nextTitle, nextDesc, nextPinned, resourceId);

      broadcastToRoom(classId, { type: 'resources:updated', classroomId: classId });
      return res.json({ ok: true });
    }
  );

  app.delete(
    '/api/classrooms/:id/resources/:resourceId',
    requireRole('founder', 'institute', 'teacher'),
    (req: AuthedRequest, res) => {
      const u = req.authUser!;
      const classId = String(req.params.id);
      const resourceId = String(req.params.resourceId);
      const clsRow = getClassroomRow(classId);
      if (!clsRow || !canAccessClassroom(u, clsRow)) {
        return res.status(404).json({ error: 'Classroom not found or access denied.' });
      }
      const existing: any = db
        .prepare('SELECT * FROM classroom_resources WHERE id = ? AND classroom_id = ?')
        .get(resourceId, classId);
      if (!existing) {
        return res.status(404).json({ error: 'Resource not found.' });
      }

      db.prepare('DELETE FROM classroom_resources WHERE id = ?').run(resourceId);

      if (existing.file_url && String(existing.file_url).startsWith('/api/uploads/')) {
        const storedName = String(existing.file_url).replace('/api/uploads/', '');
        const safePath = resolveSafeFilePath(UPLOADS_DIR, storedName);
        if (safePath && fs.existsSync(safePath)) {
          try {
            fs.unlinkSync(safePath);
          } catch {
            // ignore cleanup errors
          }
        }
      }

      broadcastToRoom(classId, { type: 'resources:updated', classroomId: classId });
      writeAuditLog(
        u.uid,
        u.role,
        clsRow.institute_id || u.instituteId || null,
        'classroom_resource_deleted',
        'classroom_resource',
        resourceId,
        existing.title
      );
      return res.json({ ok: true });
    }
  );

  app.get('/api/board-templates', requireAuth, (_req, res) => {
    const rows: any[] = db.prepare('SELECT * FROM board_templates ORDER BY created_at DESC LIMIT 50').all();
    return res.json({
      templates: rows.map((r) => ({
        id: r.id,
        name: r.name,
        surface: r.surface,
        pages: JSON.parse(r.pages_json || '[]'),
        createdBy: r.created_by,
        createdAt: Number(r.created_at),
      })),
    });
  });

  app.post('/api/board-templates', requireAuth, (req: AuthedRequest, res) => {
    const { name, surface = 'whiteboard', pages = [] } = req.body || {};
    const cleanName = String(name || '').trim().slice(0, 120);
    if (!cleanName) return res.status(400).json({ error: 'Template name required.' });
    const id = `tpl_${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    db.prepare(
      `INSERT INTO board_templates (id, name, surface, pages_json, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, cleanName, String(surface), JSON.stringify(pages), req.authUser!.name, now);
    return res.status(201).json({
      template: { id, name: cleanName, surface, pages, createdBy: req.authUser!.name, createdAt: now },
    });
  });

  // =========================================================================
  // HOMEWORK & ASSIGNMENT MANAGEMENT (Manual + AI-Generated + Grading)
  // =========================================================================
  app.get('/api/homework', requireAuth, enforceRoleDataFilter(), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    if (u.role === 'fee_admin') {
      return res.status(403).json({ error: 'Fee Admins only have access to fee collection and receipts.' });
    }
    const classroomId = req.query.classroomId ? String(req.query.classroomId) : null;

    const canAccessHomeworkClassroom = (clsId: string): boolean => {
      const cls = getClassroomRow(clsId);
      if (!cls) return false;
      if (u.role === 'parent') {
        if (!u.studentUid) return false;
        const child: any = db.prepare('SELECT institute_id FROM users WHERE id = ?').get(u.studentUid);
        if (child?.institute_id && cls.institute_id && child.institute_id === cls.institute_id) return true;
        return Boolean(
          db.prepare('SELECT 1 FROM classroom_enrollments WHERE classroom_id = ? AND student_uid = ?').get(cls.id, u.studentUid)
        );
      }
      return canAccessClassroom(u, cls);
    };

    if (classroomId && !canAccessHomeworkClassroom(classroomId)) {
      return res.status(403).json({ error: 'You do not have access to homework for this classroom.' });
    }

    const rows: any[] = classroomId
      ? db
          .prepare(
            `SELECT h.*, c.title as class_title FROM homework h
             LEFT JOIN classrooms c ON c.id = h.classroom_id
             WHERE h.classroom_id = ? ORDER BY h.created_at DESC`
          )
          .all(classroomId)
      : db
          .prepare(
            `SELECT h.*, c.title as class_title FROM homework h
             LEFT JOIN classrooms c ON c.id = h.classroom_id
             ORDER BY h.created_at DESC LIMIT 300`
          )
          .all();

    const accessCache = new Map<string, boolean>();
    const filtered = rows.filter((h) => {
      if (!accessCache.has(h.classroom_id)) {
        accessCache.set(h.classroom_id, canAccessHomeworkClassroom(h.classroom_id));
      }
      if (!accessCache.get(h.classroom_id)) return false;
      if (u.role === 'student') {
        if (h.status !== 'published') return false;
        if (h.assigned_student_uid && h.assigned_student_uid !== u.uid) return false;
      } else if (u.role === 'parent') {
        if (h.status !== 'published') return false;
        if (h.assigned_student_uid && h.assigned_student_uid !== u.studentUid) return false;
      }
      return true;
    });

    const list = filtered.map((h) => {
      const subCount =
        (db.prepare('SELECT COUNT(*) as c FROM homework_submissions WHERE homework_id = ?').get(h.id) as any)?.c || 0;
      const mySub: any =
        u.role === 'student'
          ? db
              .prepare('SELECT * FROM homework_submissions WHERE homework_id = ? AND student_uid = ?')
              .get(h.id, u.uid)
          : u.role === 'parent' && u.studentUid
          ? db
              .prepare('SELECT * FROM homework_submissions WHERE homework_id = ? AND student_uid = ?')
              .get(h.id, u.studentUid)
          : null;

      return {
        id: h.id,
        classroomId: h.classroom_id,
        classTitle: h.class_title || '',
        teacherUid: h.teacher_uid,
        teacherName: h.teacher_name,
        title: h.title,
        description: h.description,
        questions: JSON.parse(h.questions_json || '[]'),
        dueDate: Number(h.due_date),
        maxMarks: Number(h.max_marks),
        attachmentUrl: h.attachment_url || '',
        attachmentName: h.attachment_name || '',
        assignedStudentUid: h.assigned_student_uid || null,
        source: h.source,
        status: h.status,
        submissionCount: subCount,
        mySubmission: mySub
          ? {
              id: mySub.id,
              homeworkId: mySub.homework_id,
              studentUid: mySub.student_uid,
              studentName: mySub.student_name,
              studentEmail: mySub.student_email,
              answerText: mySub.answer_text,
              attachmentUrl: mySub.attachment_url || '',
              attachmentName: mySub.attachment_name || '',
              marks: mySub.marks !== null ? Number(mySub.marks) : null,
              feedback: mySub.feedback || '',
              status: mySub.status,
              submittedAt: Number(mySub.submitted_at),
              gradedAt: mySub.graded_at ? Number(mySub.graded_at) : null,
            }
          : null,
        createdAt: Number(h.created_at),
      };
    });

    return res.json({ homework: list });
  });

  app.post('/api/homework', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const {
      classroomId,
      title,
      description = '',
      questions = [],
      dueDate,
      maxMarks = 100,
      attachmentUrl = '',
      attachmentName = '',
      assignedStudentUid = null,
      source = 'manual',
      status = 'published',
    } = req.body || {};

    if (!classroomId || !title) {
      return res.status(400).json({ error: 'Classroom and homework title are required.' });
    }
    const targetCls = getClassroomRow(String(classroomId));
    if (!targetCls || !canAccessClassroom(u, targetCls)) {
      return res.status(403).json({ error: 'You do not have permission to assign homework to this classroom.' });
    }
    const id = `hw_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    const dueTs = dueDate ? Number(dueDate) : now + 3 * 24 * 60 * 60 * 1000;

    db.prepare(
      `INSERT INTO homework (
        id, classroom_id, teacher_uid, teacher_name, title, description, questions_json,
        due_date, max_marks, attachment_url, attachment_name, assigned_student_uid, source, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      String(classroomId),
      u.uid,
      u.name,
      String(title).trim().slice(0, 160),
      String(description || '').slice(0, 2000),
      JSON.stringify(Array.isArray(questions) ? questions : []),
      dueTs,
      Math.max(1, Math.min(1000, Number(maxMarks) || 100)),
      String(attachmentUrl || '').slice(0, 300),
      String(attachmentName || '').slice(0, 120),
      assignedStudentUid ? String(assignedStudentUid) : null,
      source === 'ai_generated' ? 'ai_generated' : 'manual',
      status === 'draft' ? 'draft' : 'published',
      now
    );

    // Notify enrolled students if published
    if (status !== 'draft') {
      const targetStudents: any[] = assignedStudentUid
        ? [{ student_uid: String(assignedStudentUid) }]
        : db
            .prepare('SELECT student_uid FROM classroom_enrollments WHERE classroom_id = ?')
            .all(String(classroomId));

      for (const st of targetStudents) {
        createNotification(
          st.student_uid,
          `New Homework: ${String(title).slice(0, 80)}`,
          `Due ${new Date(dueTs).toLocaleDateString()} · Assigned by ${u.name}`,
          'homework'
        );
      }
    }

    return res.status(201).json({ ok: true, id });
  });

  app.post('/api/homework/:id/submit', requireRole('student'), (req: AuthedRequest, res) => {
    const hwId = String(req.params.id);
    const hw: any = db.prepare('SELECT * FROM homework WHERE id = ?').get(hwId);
    if (!hw) return res.status(404).json({ error: 'Homework not found.' });

    const u = req.authUser!;
    const { answerText = '', attachmentUrl = '', attachmentName = '' } = req.body || {};
    if (!String(answerText).trim() && !attachmentUrl) {
      return res.status(400).json({ error: 'Provide written answers or upload a file.' });
    }

    const id = `hws_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    db.prepare(
      `INSERT INTO homework_submissions (
        id, homework_id, student_uid, student_name, student_email, answer_text,
        attachment_url, attachment_name, marks, feedback, status, submitted_at, graded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, '', 'submitted', ?, NULL)
      ON CONFLICT(homework_id, student_uid) DO UPDATE SET
        answer_text = excluded.answer_text,
        attachment_url = excluded.attachment_url,
        attachment_name = excluded.attachment_name,
        status = 'submitted',
        submitted_at = excluded.submitted_at`
    ).run(
      id,
      hwId,
      u.uid,
      u.name,
      u.email,
      String(answerText || '').slice(0, 5000),
      String(attachmentUrl || '').slice(0, 300),
      String(attachmentName || '').slice(0, 120),
      now
    );

    createNotification(
      hw.teacher_uid,
      `Homework Submitted: ${hw.title}`,
      `${u.name} submitted their work for review.`,
      'homework'
    );

    return res.status(201).json({ ok: true });
  });

  app.get('/api/homework/:id/submissions', requireRole('teacher', 'institute', 'founder'), enforceRoleDataFilter(), (req: AuthedRequest, res) => {
    const hw: any = db.prepare('SELECT * FROM homework WHERE id = ?').get(String(req.params.id));
    if (!hw) return res.status(404).json({ error: 'Homework not found.' });
    if (!canAccessClassroom(req.authUser!, getClassroomRow(hw.classroom_id))) {
      return res.status(403).json({ error: 'You do not have access to submissions for this classroom.' });
    }
    const rows: any[] = db
      .prepare('SELECT * FROM homework_submissions WHERE homework_id = ? ORDER BY submitted_at DESC')
      .all(String(req.params.id));
    return res.json({
      submissions: rows.map((r) => ({
        id: r.id,
        homeworkId: r.homework_id,
        studentUid: r.student_uid,
        studentName: r.student_name,
        studentEmail: r.student_email,
        answerText: r.answer_text,
        attachmentUrl: r.attachment_url || '',
        attachmentName: r.attachment_name || '',
        marks: r.marks !== null ? Number(r.marks) : null,
        feedback: r.feedback || '',
        status: r.status,
        submittedAt: Number(r.submitted_at),
        gradedAt: r.graded_at ? Number(r.graded_at) : null,
      })),
    });
  });

  app.patch('/api/homework/submissions/:subId/grade', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
    const subId = String(req.params.subId);
    const sub: any = db.prepare('SELECT * FROM homework_submissions WHERE id = ?').get(subId);
    if (!sub) return res.status(404).json({ error: 'Submission not found.' });

    const hw: any = db.prepare('SELECT * FROM homework WHERE id = ?').get(sub.homework_id);
    if (!hw || !canAccessClassroom(req.authUser!, getClassroomRow(hw.classroom_id))) {
      return res.status(403).json({ error: 'You do not have permission to grade submissions for this classroom.' });
    }

    const { marks, feedback = '' } = req.body || {};
    const numMarks = Math.max(0, Math.min(1000, Number(marks) || 0));
    const now = Date.now();
    db.prepare(
      `UPDATE homework_submissions SET marks = ?, feedback = ?, status = 'graded', graded_at = ? WHERE id = ?`
    ).run(numMarks, String(feedback || '').slice(0, 1500), now, subId);

    createNotification(
      sub.student_uid,
      `Homework Graded: ${hw?.title || 'Assignment'}`,
      `You scored ${numMarks}/${hw?.max_marks || 100}. ${String(feedback || '').slice(0, 120)}`,
      'homework'
    );

    return res.json({ ok: true });
  });

  // =========================================================================
  // ATTENDANCE MANAGEMENT (Manual Marking, Edits, Live Studio Tracking, Monthly Reports)
  // =========================================================================
  app.get('/api/attendance', requireAuth, enforceRoleDataFilter(), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    if (u.role === 'fee_admin') {
      return res.status(403).json({ error: 'Fee Admins only have access to fee collection and receipts.' });
    }
    const classroomId = req.query.classroomId ? String(req.query.classroomId) : null;
    if (classroomId) {
      const cls = getClassroomRow(classroomId);
      if (u.role === 'parent') {
        if (!u.studentUid) return res.json({ records: [] });
        const child: any = db.prepare('SELECT institute_id FROM users WHERE id = ?').get(u.studentUid);
        const enrolled = Boolean(
          db.prepare('SELECT 1 FROM classroom_enrollments WHERE classroom_id = ? AND student_uid = ?').get(classroomId, u.studentUid)
        );
        const sameInst = Boolean(child?.institute_id && cls?.institute_id && child.institute_id === cls.institute_id);
        if (!enrolled && !sameInst) {
          return res.status(403).json({ error: 'You do not have access to this classroom attendance.' });
        }
        const records = getRoomAttendance(classroomId).filter((r) => r.participantUid === u.studentUid);
        return res.json({ records });
      }
      if (!cls || !canAccessClassroom(u, cls)) {
        return res.status(403).json({ error: 'You do not have access to attendance for this classroom.' });
      }
      const records = getRoomAttendance(classroomId);
      return res.json({
        records: u.role === 'student' ? records.filter((r) => r.participantUid === u.uid) : records,
      });
    }

    let rows: any[];
    if (u.role === 'student') {
      rows = db
        .prepare(
          `SELECT a.*, c.title as class_title FROM attendance_records a
           LEFT JOIN classrooms c ON c.id = a.classroom_id
           LEFT JOIN users u ON u.id = a.participant_uid
           WHERE a.participant_uid = ? AND COALESCE(u.role, a.role) = 'student'
           ORDER BY a.joined_at DESC LIMIT 300`
        )
        .all(u.uid);
    } else if (u.role === 'parent') {
      rows = u.studentUid
        ? db
            .prepare(
              `SELECT a.*, c.title as class_title FROM attendance_records a
               LEFT JOIN classrooms c ON c.id = a.classroom_id
               LEFT JOIN users u ON u.id = a.participant_uid
               WHERE a.participant_uid = ? AND COALESCE(u.role, a.role) = 'student'
               ORDER BY a.joined_at DESC LIMIT 300`
            )
            .all(u.studentUid)
        : [];
    } else if (u.role === 'institute') {
      rows = u.instituteId
        ? db
            .prepare(
              `SELECT a.*, c.title as class_title FROM attendance_records a
               JOIN classrooms c ON c.id = a.classroom_id
               LEFT JOIN users u ON u.id = a.participant_uid
               WHERE c.institute_id = ? AND COALESCE(u.role, a.role) = 'student'
               ORDER BY a.joined_at DESC LIMIT 500`
            )
            .all(u.instituteId)
        : [];
    } else if (u.role === 'teacher') {
      rows = u.instituteId
        ? db
            .prepare(
              `SELECT a.*, c.title as class_title FROM attendance_records a
               JOIN classrooms c ON c.id = a.classroom_id
               LEFT JOIN users u ON u.id = a.participant_uid
               WHERE (c.owner_uid = ? OR c.institute_id = ?) AND COALESCE(u.role, a.role) = 'student'
               ORDER BY a.joined_at DESC LIMIT 500`
            )
            .all(u.uid, u.instituteId)
        : db
            .prepare(
              `SELECT a.*, c.title as class_title FROM attendance_records a
               JOIN classrooms c ON c.id = a.classroom_id
               LEFT JOIN users u ON u.id = a.participant_uid
               WHERE c.owner_uid = ? AND COALESCE(u.role, a.role) = 'student'
               ORDER BY a.joined_at DESC LIMIT 500`
            )
            .all(u.uid);
    } else {
      // Founder oversees student attendance across the platform (never counting staff/founder as students)
      rows = db
        .prepare(
          `SELECT a.*, c.title as class_title FROM attendance_records a
           LEFT JOIN classrooms c ON c.id = a.classroom_id
           LEFT JOIN users u ON u.id = a.participant_uid
           WHERE COALESCE(u.role, a.role) = 'student'
           ORDER BY a.joined_at DESC LIMIT 500`
        )
        .all();
    }

    return res.json({
      records: rows.map((r) => ({
        id: r.id,
        classroomId: r.classroom_id,
        classTitle: r.class_title || 'Class',
        sessionDate: r.session_date || new Date(Number(r.joined_at)).toISOString().slice(0, 10),
        participantUid: r.participant_uid,
        participantName: r.participant_name,
        participantEmail: r.participant_email || '',
        role: 'student',
        status: r.status,
        source: r.source || 'studio_live',
        joinedAt: Number(r.joined_at),
        leftAt: r.left_at ? Number(r.left_at) : null,
        durationSeconds: Number(r.duration_seconds || 0),
        isOnline: Boolean(r.is_online),
        notes: r.notes || '',
      })),
    });
  });

  // Teacher manually marks or corrects attendance (NEVER auto-marked just from clicking Meet link!)
  app.post('/api/attendance/manual', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
    const {
      classroomId,
      participantName,
      participantEmail = '',
      participantUid = '',
      sessionDate = new Date().toISOString().slice(0, 10),
      status = 'present',
      notes = '',
    } = req.body || {};

    if (!classroomId || !participantName) {
      return res.status(400).json({ error: 'Classroom and student name are required.' });
    }
    const cls = getClassroomRow(String(classroomId));
    if (!cls || !canAccessClassroom(req.authUser!, cls)) {
      return res.status(403).json({ error: 'You do not have permission to mark attendance for this classroom.' });
    }
    if (!['present', 'absent', 'late', 'excused'].includes(status)) {
      return res.status(400).json({ error: 'Invalid attendance status.' });
    }
    if (participantUid) {
      const targetUser: any = db.prepare('SELECT role FROM users WHERE id = ?').get(String(participantUid));
      if (targetUser && targetUser.role !== 'student') {
        return res.status(400).json({ error: 'Only student accounts can be marked in class attendance.' });
      }
    }

    const id = `att_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    const uid = participantUid || `manual_${crypto.randomBytes(4).toString('hex')}`;

    db.prepare(
      `INSERT INTO attendance_records (
        id, classroom_id, session_date, participant_uid, participant_name, participant_email,
        role, status, source, joined_at, left_at, duration_seconds, is_online, notes
      ) VALUES (?, ?, ?, ?, ?, ?, 'student', ?, 'manual', ?, NULL, 0, 0, ?)`
    ).run(
      id,
      String(classroomId),
      String(sessionDate).slice(0, 20),
      uid,
      String(participantName).trim().slice(0, 120),
      String(participantEmail || '').trim().slice(0, 254),
      status,
      now,
      String(notes || '').slice(0, 300)
    );

    if (participantUid) {
      createNotification(
        String(participantUid),
        'Attendance Updated',
        `Your attendance for ${sessionDate} was marked as ${status}.`,
        'attendance'
      );
    }

    return res.status(201).json({ ok: true, id });
  });

  app.patch('/api/attendance/:id', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const rec: any = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(id);
    if (!rec) return res.status(404).json({ error: 'Attendance record not found.' });
    if (!canAccessClassroom(req.authUser!, getClassroomRow(rec.classroom_id))) {
      return res.status(403).json({ error: 'You do not have permission to edit attendance for this classroom.' });
    }

    const { status, notes } = req.body || {};
    const nextStatus = ['present', 'absent', 'late', 'excused', 'left_early'].includes(status)
      ? status
      : rec.status;
    db.prepare('UPDATE attendance_records SET status = ?, notes = ? WHERE id = ?').run(
      nextStatus,
      notes !== undefined ? String(notes).slice(0, 300) : rec.notes,
      id
    );
    return res.json({ ok: true });
  });

  // =========================================================================
  // RECORDINGS LIBRARY
  // =========================================================================
  app.get('/api/recordings', requireAuth, enforceRoleDataFilter(), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const classroomId = req.query.classroomId ? String(req.query.classroomId) : null;
    const allRows: any[] = classroomId
      ? db.prepare('SELECT * FROM recordings WHERE classroom_id = ? ORDER BY created_at DESC').all(classroomId)
      : db.prepare('SELECT * FROM recordings ORDER BY created_at DESC LIMIT 500').all();
    // Only recordings of classrooms this user may access (previously every user saw every recording).
    const accessCache = new Map<string, boolean>();
    const rows = allRows
      .filter((r) => {
        if (!accessCache.has(r.classroom_id)) {
          accessCache.set(r.classroom_id, canAccessClassroom(u, getClassroomRow(r.classroom_id)));
        }
        return accessCache.get(r.classroom_id) || r.owner_uid === u.uid || u.role === 'founder';
      })
      .slice(0, 200);

    return res.json({
      recordings: rows.map((r) => ({
        id: r.id,
        classroomId: r.classroom_id,
        classTitle: r.class_title,
        ownerUid: r.owner_uid,
        recordedByName: r.recorded_by_name,
        title: r.title,
        durationSeconds: Number(r.duration_seconds || 0),
        fileSizeBytes: Number(r.file_size_bytes || 0),
        driveFileId: r.drive_file_id || '',
        webViewLink: r.web_view_link || '',
        playbackUrl: r.local_file_name
          ? `/api/recordings/${r.id}/stream?t=${encodeURIComponent(signMediaToken(`rec:${r.id}`))}`
          : '',
        storageType: r.storage_type || 'google_drive',
        thumbnailDataUrl: r.thumbnail_data_url || '',
        createdAt: Number(r.created_at),
      })),
    });
  });

  app.post('/api/recordings', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const {
      classroomId,
      classTitle,
      title,
      durationSeconds = 0,
      fileSizeBytes = 0,
      driveFileId = '',
      webViewLink = '',
      storageType = 'google_drive',
      thumbnailDataUrl = '',
      videoBase64 = '',
    } = req.body || {};

    if (!classroomId || !title) {
      return res.status(400).json({ error: 'Recording metadata is incomplete.' });
    }
    const recClass = getClassroomRow(String(classroomId));
    if (!recClass || !canAccessClassroom(u, recClass)) {
      return res.status(404).json({ error: 'Classroom not found.' });
    }
    const id = `rec_${crypto.randomBytes(6).toString('hex')}`;
    let localFileName = '';
    let computedSize = Number(fileSizeBytes || 0);

    if (typeof videoBase64 === 'string' && videoBase64.length > 0) {
      const cleaned = videoBase64.replace(/^data:[^;]+;base64,/, '');
      const buffer = Buffer.from(cleaned, 'base64');
      localFileName = `${id}.webm`;
      const targetPath = resolveSafeFilePath(RECORDINGS_DIR, localFileName);
      if (targetPath) {
        fs.writeFileSync(targetPath, buffer);
        if (!computedSize) computedSize = buffer.byteLength;
      }
    }

    const now = Date.now();
    db.prepare(
      `INSERT INTO recordings (
        id, classroom_id, class_title, owner_uid, recorded_by_name,
        title, duration_seconds, file_size_bytes, drive_file_id, web_view_link,
        local_file_name, storage_type, thumbnail_data_url, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      String(classroomId),
      String(classTitle || 'Class Session').slice(0, 140),
      u.uid,
      u.name,
      String(title).trim().slice(0, 160),
      Math.max(0, Math.round(Number(durationSeconds) || 0)),
      Math.max(0, Math.round(computedSize)),
      String(driveFileId || '').slice(0, 256),
      sanitizeHttpUrl(webViewLink),
      localFileName,
      driveFileId ? 'google_drive' : storageType,
      String(thumbnailDataUrl || '').slice(0, 250000),
      now
    );

    return res.status(201).json({ ok: true, id });
  });

  app.get('/api/recordings/:id/stream', (req, res) => {
    if (!verifyMediaToken(`rec:${String(req.params.id)}`, req.query.t)) {
      return res.status(401).json({ error: 'Playback link expired. Reload the recordings list.' });
    }
    const row: any = db
      .prepare('SELECT local_file_name FROM recordings WHERE id = ?')
      .get(String(req.params.id));
    if (!row?.local_file_name) return res.status(404).json({ error: 'Recording not found.' });
    const filePath = resolveSafeFilePath(RECORDINGS_DIR, row.local_file_name);
    if (!filePath || !fs.existsSync(filePath)) return res.status(404).json({ error: 'Missing file.' });

    const stat = fs.statSync(filePath);
    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      let start = parseInt(parts[0], 10);
      let end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      if (Number.isNaN(start)) {
        // suffix range "bytes=-N" = last N bytes
        const n = Number.isNaN(end) ? 0 : end;
        start = Math.max(0, stat.size - n);
        end = stat.size - 1;
      }
      if (Number.isNaN(end) || end >= stat.size) end = stat.size - 1;
      if (start < 0 || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        return res.end();
      }
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': 'video/webm',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { 'Content-Length': stat.size, 'Content-Type': 'video/webm' });
      fs.createReadStream(filePath).pipe(res);
    }
  });

  app.delete('/api/recordings/:id', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const row: any = db.prepare('SELECT * FROM recordings WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Recording not found.' });
    const u = req.authUser!;
    if (u.role === 'teacher' && row.owner_uid !== u.uid) {
      return res.status(403).json({ error: 'Only the recording owner can delete it.' });
    }
    if (u.role === 'institute' && row.owner_uid !== u.uid) {
      const recCls = getClassroomRow(row.classroom_id);
      if (!recCls || !u.instituteId || recCls.institute_id !== u.instituteId) {
        return res.status(403).json({ error: 'You can only delete recordings belonging to your own institution.' });
      }
    }
    if (row.local_file_name) {
      const filePath = resolveSafeFilePath(RECORDINGS_DIR, row.local_file_name);
      if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
    db.prepare('DELETE FROM recordings WHERE id = ?').run(id);
    return res.json({ ok: true });
  });

  // =========================================================================
  // NOTIFICATIONS & ANNOUNCEMENTS
  // =========================================================================
  app.get('/api/notifications', requireAuth, enforceRoleDataFilter(), (req: AuthedRequest, res) => {
    const rows: any[] = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60')
      .all(req.authUser!.uid);
    const mapped = rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      title: r.title,
      body: r.body,
      kind: r.kind,
      isRead: Boolean(r.is_read),
      createdAt: Number(r.created_at),
    }));
    return res.json({
      notifications: filterNotificationsByRole(req.authUser!, mapped),
    });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.authUser!.uid);
    return res.json({ ok: true });
  });

  app.post('/api/announcements', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const { title, body, classroomId } = req.body || {};
    if (!title || !body) return res.status(400).json({ error: 'Title and message are required.' });
    let targets: any[] = [];
    if (classroomId) {
      const cls = getClassroomRow(String(classroomId));
      if (!cls || !canAccessClassroom(u, cls)) {
        return res.status(403).json({ error: 'You do not have permission to announce to this classroom.' });
      }
      targets = db
        .prepare('SELECT student_uid as id FROM classroom_enrollments WHERE classroom_id = ?')
        .all(String(classroomId));
    } else if (u.role === 'founder') {
      targets = db.prepare("SELECT id FROM users WHERE role = 'student' LIMIT 200").all();
    } else if (u.role === 'institute' && u.instituteId) {
      targets = db
        .prepare("SELECT id FROM users WHERE institute_id = ? AND role IN ('student', 'teacher')")
        .all(u.instituteId);
    } else if (u.role === 'teacher') {
      targets = u.instituteId
        ? db
            .prepare(
              `SELECT DISTINCT u.id FROM users u
               LEFT JOIN classroom_enrollments ce ON ce.student_uid = u.id
               LEFT JOIN classrooms c ON c.id = ce.classroom_id
               WHERE u.role = 'student' AND (u.institute_id = ? OR c.owner_uid = ?)`
            )
            .all(u.instituteId, u.uid)
        : db
            .prepare(
              `SELECT DISTINCT ce.student_uid as id
               FROM classroom_enrollments ce
               JOIN classrooms c ON c.id = ce.classroom_id
               WHERE c.owner_uid = ?`
            )
            .all(u.uid);
    }

    for (const t of targets) {
      createNotification(t.id, String(title), String(body), 'announcement');
    }
    return res.status(201).json({ ok: true, notifiedCount: targets.length });
  });

  // =========================================================================
  // WEBSOCKET SERVER (Real-time Whiteboard, Live Cursors, Chat & Presence)
  // =========================================================================
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2 * 1024 * 1024 });

  wss.on('connection', (ws: WebSocket) => {
    let activeClient: ConnectedClient | null = null;

    ws.on('message', (rawData) => {
      let msg: any;
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }

      if (msg.type === 'room:join') {
        if (activeClient) return; // already joined on this socket
        const classroomId = String(msg.classroomId || '').trim();
        // SECURITY: identity and role come ONLY from a verified session token. Previously a client
        // could send any uid (e.g. the teacher's, which the classroom list exposes) and be granted
        // the teacher role, then erase boards and chat.
        const tokenPayload = msg.token ? verifySessionToken(String(msg.token)) : null;
        const accountOk = tokenPayload ? isAccountActive(tokenPayload) : false;
        if (!tokenPayload || !accountOk) {
          ws.send(JSON.stringify({ type: 'error', message: 'Please sign in again to join this classroom.' }));
          return;
        }
        const uid = tokenPayload.uid;
        const name = tokenPayload.name;
        const email = tokenPayload.email;

        const classRow = getClassroomRow(classroomId);
        if (!classRow) {
          ws.send(JSON.stringify({ type: 'error', message: 'Classroom does not exist.' }));
          return;
        }
        if (!canAccessClassroom(tokenPayload, classRow)) {
          ws.send(JSON.stringify({ type: 'error', message: 'You do not have access to this classroom.' }));
          return;
        }

        const role: UserRole = tokenPayload.role;
        const now = Date.now();
        const todayStr = new Date(now).toISOString().slice(0, 10);

        let attendanceId = '';
        let baseDurationSeconds = 0;

        // Only track students in attendance_records — Founder, Institute Admins, and Teachers are hosts/staff, never students.
        if (role === 'student') {
          const existingAtt: any = db
            .prepare(
              "SELECT * FROM attendance_records WHERE classroom_id = ? AND participant_uid = ? AND session_date = ? AND source = 'studio_live'"
            )
            .get(classroomId, uid, todayStr);

          if (existingAtt) {
            attendanceId = existingAtt.id;
            baseDurationSeconds = Number(existingAtt.duration_seconds || 0);
            db.prepare(
              `UPDATE attendance_records SET is_online = 1, left_at = NULL, participant_name = ?, participant_email = ?, role = 'student' WHERE id = ?`
            ).run(name, email, attendanceId);
          } else {
            attendanceId = `att_${crypto.randomBytes(6).toString('hex')}`;
            const lateMs = Number(classRow.late_threshold_minutes ?? 10) * 60 * 1000;
            const elapsed = now - Number(classRow.session_started_at || now);
            const status = elapsed <= lateMs ? 'present' : 'late';

            db.prepare(
              `INSERT INTO attendance_records (
                id, classroom_id, session_date, participant_uid, participant_name, participant_email,
                role, status, source, joined_at, left_at, duration_seconds, is_online, notes
              ) VALUES (?, ?, ?, ?, ?, ?, 'student', ?, 'studio_live', ?, NULL, 0, 1, '')`
            ).run(attendanceId, classroomId, todayStr, uid, name, email, status, now);
          }
        }

        activeClient = {
          ws,
          classroomId,
          uid,
          name,
          email,
          role,
          color: colorForUid(uid),
          joinedAt: now,
          attendanceId,
          baseDurationSeconds,
        };

        if (!roomClients.has(classroomId)) roomClients.set(classroomId, new Set());
        roomClients.get(classroomId)!.add(activeClient);

        const boardState = loadRoomBoardState(classroomId);
        ws.send(
          JSON.stringify({
            type: 'room:init',
            classroom: serializeClassroom(classRow),
            boardState,
            participants: getRoomParticipants(classroomId),
            attendance: getRoomAttendance(classroomId),
            messages: getRoomMessages(classroomId).filter((m) => canSeeMessage(m, uid, role)),
          })
        );

        broadcastToRoom(classroomId, {
          type: 'presence:update',
          participants: getRoomParticipants(classroomId),
          attendance: getRoomAttendance(classroomId),
        });
        return;
      }

      if (!activeClient) return;
      const { classroomId, uid, role, name } = activeClient;
      const boardState = loadRoomBoardState(classroomId);
      const isInstructor = isInstructorRole(role);
      const canDraw = isInstructor || boardState.allowStudentDrawing;

      switch (msg.type) {
        case 'element:add': {
          if (!canDraw) {
            ws.send(JSON.stringify({ type: 'permission:denied', message: 'Teacher has paused student drawing.' }));
            return;
          }
          const pageIndex = typeof msg.pageIndex === 'number' ? msg.pageIndex : boardState.activePageIndex;
          const page = boardState.pages[pageIndex];
          if (!page || !msg.element?.id) return;
          if (page.elements.some((el) => el.id === msg.element.id)) return;
          page.elements.push(msg.element);
          persistRoomBoardState(classroomId, boardState);
          const addLabel =
            msg.element.type === 'text' || msg.element.type === 'sticky'
              ? `Text: ${String(msg.element.text || '').slice(0, 60)}`
              : msg.element.type === 'graph_plot'
                ? `Graph: ${String(msg.element.expression || '')}`
                : msg.element.type === 'ai_note'
                  ? `AI Note: ${String(msg.element.title || '').slice(0, 60)}`
                  : `Added ${String(msg.element.type || 'element')}`;
          recordTimelineEvent(classroomId, uid, name, 'element:add', pageIndex, addLabel, {
            element: msg.element,
          });
          broadcastToRoom(classroomId, { type: 'element:add', pageIndex, element: msg.element });
          break;
        }

        case 'element:update': {
          if (!canDraw) return;
          const pageIndex = typeof msg.pageIndex === 'number' ? msg.pageIndex : boardState.activePageIndex;
          const page = boardState.pages[pageIndex];
          if (!page || !msg.element?.id) return;
          const idx = page.elements.findIndex((el) => el.id === msg.element.id);
          if (idx === -1) page.elements.push(msg.element);
          else page.elements[idx] = msg.element;
          persistRoomBoardState(classroomId, boardState);
          recordTimelineEvent(
            classroomId,
            uid,
            name,
            'element:update',
            pageIndex,
            `Moved/Edited ${String(msg.element.type || 'object')}`,
            { element: msg.element }
          );
          broadcastToRoom(classroomId, { type: 'element:update', pageIndex, element: msg.element });
          break;
        }

        case 'element:delete': {
          if (!canDraw) return;
          const pageIndex = typeof msg.pageIndex === 'number' ? msg.pageIndex : boardState.activePageIndex;
          const page = boardState.pages[pageIndex];
          if (!page || !msg.elementId) return;
          page.elements = page.elements.filter((el) => el.id !== msg.elementId);
          persistRoomBoardState(classroomId, boardState);
          recordTimelineEvent(
            classroomId,
            uid,
            name,
            'element:delete',
            pageIndex,
            'Erased object',
            { elementId: msg.elementId }
          );
          broadcastToRoom(classroomId, { type: 'element:delete', pageIndex, elementId: msg.elementId });
          break;
        }

        case 'board:clear': {
          if (!canDraw) return;
          const pageIndex = typeof msg.pageIndex === 'number' ? msg.pageIndex : boardState.activePageIndex;
          const page = boardState.pages[pageIndex];
          if (!page) return;
          page.elements = [];
          persistRoomBoardState(classroomId, boardState);
          recordTimelineEvent(classroomId, uid, name, 'board:clear', pageIndex, 'Cleared board page', {});
          broadcastToRoom(classroomId, { type: 'board:clear', pageIndex });
          break;
        }

        case 'board:restore': {
          if (!isInstructor) return;
          if (Array.isArray(msg.pages) && msg.pages.length > 0) {
            boardState.pages = msg.pages;
            boardState.activePageIndex = Math.min(
              Math.max(0, Number(msg.activePageIndex || 0)),
              msg.pages.length - 1
            );
            if (msg.surface) boardState.surface = String(msg.surface);
            if (msg.customBgColor) boardState.customBgColor = String(msg.customBgColor);
            persistRoomBoardState(classroomId, boardState);
            broadcastToRoom(classroomId, {
              type: 'board:pages_sync',
              pages: boardState.pages,
              activePageIndex: boardState.activePageIndex,
            });
          }
          break;
        }

        case 'board:surface': {
          if (!isInstructor) return;
          if (msg.surface) boardState.surface = String(msg.surface);
          if (msg.customBgColor) boardState.customBgColor = String(msg.customBgColor);
          persistRoomBoardState(classroomId, boardState);
          recordTimelineEvent(
            classroomId,
            uid,
            name,
            'board:surface',
            boardState.activePageIndex,
            `Switched board to ${boardState.surface}`,
            { surface: boardState.surface, customBgColor: boardState.customBgColor }
          );
          db.prepare('UPDATE classrooms SET default_surface = ?, custom_bg_color = ? WHERE id = ?').run(
            boardState.surface,
            boardState.customBgColor,
            classroomId
          );
          broadcastToRoom(classroomId, {
            type: 'board:surface',
            surface: boardState.surface,
            customBgColor: boardState.customBgColor,
          });
          break;
        }

        case 'board:page_add': {
          if (!isInstructor) return;
          const newIndex = boardState.pages.length;
          boardState.pages.push({
            id: `page_${crypto.randomBytes(4).toString('hex')}`,
            title: `Page ${newIndex + 1}`,
            elements: [],
          });
          boardState.activePageIndex = newIndex;
          persistRoomBoardState(classroomId, boardState);
          broadcastToRoom(classroomId, {
            type: 'board:pages_sync',
            pages: boardState.pages,
            activePageIndex: newIndex,
          });
          break;
        }

        case 'board:page_switch': {
          if (!isInstructor) return;
          const nextIdx = Number(msg.pageIndex);
          if (nextIdx >= 0 && nextIdx < boardState.pages.length) {
            boardState.activePageIndex = nextIdx;
            persistRoomBoardState(classroomId, boardState);
            broadcastToRoom(classroomId, { type: 'board:page_switch', activePageIndex: nextIdx });
          }
          break;
        }

        case 'board:permissions': {
          if (!isInstructor) return;
          if (msg.allowStudentDrawing !== undefined) {
            boardState.allowStudentDrawing = Boolean(msg.allowStudentDrawing);
            db.prepare('UPDATE classrooms SET allow_student_drawing = ? WHERE id = ?').run(
              boardState.allowStudentDrawing ? 1 : 0,
              classroomId
            );
          }
          if (msg.chatRestricted !== undefined) {
            boardState.chatRestricted = Boolean(msg.chatRestricted);
            db.prepare('UPDATE classrooms SET chat_restricted = ? WHERE id = ?').run(
              boardState.chatRestricted ? 1 : 0,
              classroomId
            );
          }
          broadcastToRoom(classroomId, {
            type: 'board:permissions',
            allowStudentDrawing: boardState.allowStudentDrawing,
            chatRestricted: boardState.chatRestricted,
          });
          break;
        }

        case 'cursor:move': {
          if (typeof msg.x !== 'number' || typeof msg.y !== 'number') return;
          broadcastToRoom(
            classroomId,
            { type: 'cursor:move', uid, name, role, color: activeClient.color, x: msg.x, y: msg.y },
            ws
          );
          break;
        }

        case 'laser:point': {
          if (typeof msg.x !== 'number' || typeof msg.y !== 'number') return;
          broadcastToRoom(classroomId, {
            type: 'laser:point',
            id: msg.id || `las_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            authorUid: uid,
            color: msg.color || '#DC2626',
            x: msg.x,
            y: msg.y,
            createdAt: Date.now(),
          });
          break;
        }

        case 'chat:send': {
          if (!isInstructor && boardState.chatRestricted) {
            ws.send(JSON.stringify({ type: 'permission:denied', message: 'Student messaging is currently restricted by the teacher.' }));
            return;
          }
          const text = String(msg.text || '').trim().slice(0, 1000);
          const rawAttachmentUrl = String(msg.attachmentUrl || '').trim().slice(0, 300);
          const attachmentUrl = /^\/api\/uploads\/[A-Za-z0-9._-]+$/.test(rawAttachmentUrl)
            ? rawAttachmentUrl
            : '';
          const attachmentName = String(msg.attachmentName || '').slice(0, 120);
          const attachmentType = String(msg.attachmentType || '').slice(0, 60);
          if (!text && !attachmentUrl) return;

          const messageObj = {
            id: `msg_${crypto.randomBytes(6).toString('hex')}`,
            classroomId,
            senderUid: uid,
            senderName: name,
            role,
            recipientUid: msg.recipientUid ? String(msg.recipientUid) : null,
            text,
            attachmentUrl,
            attachmentName,
            attachmentType,
            isQuestion: Boolean(msg.isQuestion),
            isAnswered: false,
            createdAt: Date.now(),
          };
          db.prepare(
            `INSERT INTO chat_messages (
              id, classroom_id, sender_uid, sender_name, role, recipient_uid,
              text, attachment_url, attachment_name, attachment_type, is_question, is_answered, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
          ).run(
            messageObj.id,
            classroomId,
            uid,
            name,
            role,
            messageObj.recipientUid,
            text,
            attachmentUrl,
            attachmentName,
            attachmentType,
            messageObj.isQuestion ? 1 : 0,
            messageObj.createdAt
          );
          if (messageObj.recipientUid) {
            // Private message: deliver only to sender, recipient and instructors.
            roomClients.get(classroomId)?.forEach((c) => {
              if (c.ws.readyState === WebSocket.OPEN && canSeeMessage(messageObj, c.uid, c.role)) {
                c.ws.send(JSON.stringify({ type: 'chat:new', message: messageObj }));
              }
            });
          } else {
            broadcastToRoom(classroomId, { type: 'chat:new', message: messageObj });
          }
          break;
        }

        case 'chat:mark_answered': {
          if (!isInstructor || !msg.messageId) return;
          db.prepare('UPDATE chat_messages SET is_answered = 1 WHERE id = ? AND classroom_id = ?').run(
            String(msg.messageId),
            classroomId
          );
          broadcastToRoom(classroomId, { type: 'chat:answered', messageId: String(msg.messageId) });
          break;
        }

        case 'chat:delete': {
          if (!isInstructor || !msg.messageId) return;
          db.prepare('DELETE FROM chat_messages WHERE id = ? AND classroom_id = ?').run(
            String(msg.messageId),
            classroomId
          );
          broadcastToRoom(classroomId, { type: 'chat:deleted', messageId: String(msg.messageId) });
          break;
        }
      }
    });

    ws.on('close', () => {
      if (!activeClient) return;
      const { classroomId, uid, attendanceId, joinedAt, baseDurationSeconds, role } = activeClient;
      const clients = roomClients.get(classroomId);
      if (clients) {
        clients.delete(activeClient);
        if (clients.size === 0) roomClients.delete(classroomId);
      }
      let stillConnected = false;
      roomClients.get(classroomId)?.forEach((c) => {
        if (c.uid === uid) stillConnected = true;
      });
      if (!stillConnected && role === 'student' && attendanceId) {
        const now = Date.now();
        const totalDuration = baseDurationSeconds + Math.max(0, Math.floor((now - joinedAt) / 1000));
        const attRow: any = db.prepare('SELECT status FROM attendance_records WHERE id = ?').get(attendanceId);
        let nextStatus = attRow?.status || 'present';
        const classRow = getClassroomRow(classroomId);
        if (classRow?.status === 'active' && totalDuration < 120) {
          nextStatus = 'left_early';
        }
        db.prepare(
          `UPDATE attendance_records SET is_online = 0, left_at = ?, duration_seconds = ?, status = ? WHERE id = ?`
        ).run(now, totalDuration, nextStatus, attendanceId);
      }

      broadcastToRoom(classroomId, {
        type: 'presence:update',
        participants: getRoomParticipants(classroomId),
        attendance: getRoomAttendance(classroomId),
      });
    });
  });

  // Unknown API paths must return JSON 404, not the SPA page (which breaks client error handling).
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true, hmr: false }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`EDU by DeenJourney platform listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start EDU by DeenJourney server:', err);
  process.exit(1);
});
