import { Router } from 'express';
import express from 'express';
import crypto from 'crypto';
import { Type, ThinkingLevel } from '@google/genai';
import {
  db,
  createNotification,
  logAiUsage,
  writeAuditLog,
} from './database';
import {
  requireAuth,
  requireRole,
  optionalAuth,
  createRateLimiter,
  sanitizeHttpUrl,
  type AuthedRequest,
} from './auth';
import { formatGeminiError, generateFreeContent, isGeminiConfigured } from './geminiClient';
import {
  filterDirectoryByRole,
  filterFeeResponseByRole,
  filterSensitiveDataByRole,
} from './roleDataFilter';

const suiteRouter = Router();
const aiSuiteLimiter = createRateLimiter({ windowMs: 60_000, max: 25, keyPrefix: 'suite_ai' });

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getEffectiveStudentUid(u: AuthedRequest['authUser']): string | null {
  if (!u) return null;
  if (u.role === 'student') return u.uid;
  if (u.role === 'parent') return u.studentUid || null;
  return null;
}

function timeToMinutes(hhmm: string): number {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return -1;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return -1;
  return h * 60 + min;
}

function getPricingOfferConfig(): {
  offerEnabled: boolean;
  offerCode: string;
  offerBannerText: string;
  discountPercent: number;
} {
  const row: any = db
    .prepare("SELECT value FROM platform_settings WHERE key = 'pricingConfig'")
    .get();
  const parsed = parseJsonSafe<any>(row?.value, null);
  const offerEnabled = Boolean(parsed?.offerEnabled);
  const offerCode = String(parsed?.offerCode || '').trim().toUpperCase();
  const offerBannerText = String(parsed?.offerBannerText || '').trim();

  // Derive realistic discount % from banner text (e.g. "40% OFF") or promo code digits (e.g. "DESK40")
  let discountPercent = 0;
  const pctMatch = offerBannerText.match(/(\d{1,2})\s*%/);
  const codeMatch = offerCode.match(/(\d{1,2})$/);
  if (pctMatch) {
    discountPercent = Math.min(80, Math.max(5, Number(pctMatch[1])));
  } else if (codeMatch) {
    discountPercent = Math.min(80, Math.max(5, Number(codeMatch[1])));
  } else if (offerEnabled && offerCode) {
    discountPercent = 15;
  }

  return { offerEnabled, offerCode, offerBannerText, discountPercent };
}

function getAuthorizedStudentList(u: NonNullable<AuthedRequest['authUser']>) {
  if (u.role === 'founder') {
    return db
      .prepare("SELECT id, name, email, institute_id FROM users WHERE role = 'student' ORDER BY name ASC LIMIT 300")
      .all() as any[];
  }
  if ((u.role === 'institute' || u.role === 'fee_admin') && u.instituteId) {
    return db
      .prepare("SELECT id, name, email, institute_id FROM users WHERE role = 'student' AND institute_id = ? ORDER BY name ASC")
      .all(u.instituteId) as any[];
  }
  if (u.role === 'teacher') {
    if (u.instituteId) {
      return db
        .prepare("SELECT id, name, email, institute_id FROM users WHERE role = 'student' AND institute_id = ? ORDER BY name ASC")
        .all(u.instituteId) as any[];
    }
    return db
      .prepare(
        `SELECT DISTINCT u.id, u.name, u.email, u.institute_id
         FROM users u
         INNER JOIN classroom_enrollments ce ON ce.student_uid = u.id
         INNER JOIN classrooms c ON c.id = ce.classroom_id
         WHERE u.role = 'student' AND c.owner_uid = ?
         ORDER BY u.name ASC LIMIT 200`
      )
      .all(u.uid) as any[];
  }
  const targetUid = getEffectiveStudentUid(u);
  if (!targetUid) return [];
  return db
    .prepare("SELECT id, name, email, institute_id FROM users WHERE id = ? AND role = 'student'")
    .all(targetUid) as any[];
}

function canAccessStudent(u: NonNullable<AuthedRequest['authUser']>, targetStudentUid: string): boolean {
  const st: any = db
    .prepare("SELECT id, institute_id FROM users WHERE id = ? AND role = 'student'")
    .get(targetStudentUid);
  if (!st) return false;
  if (u.role === 'founder') return true;
  if (u.role === 'student') return u.uid === targetStudentUid;
  if (u.role === 'parent') return u.studentUid === targetStudentUid;
  if (u.role === 'fee_admin') {
    return Boolean(u.instituteId && st.institute_id && u.instituteId === st.institute_id);
  }
  if (u.role === 'institute') {
    return Boolean(u.instituteId && st.institute_id && u.instituteId === st.institute_id);
  }
  if (u.role === 'teacher') {
    if (u.instituteId) {
      return Boolean(st.institute_id && u.instituteId === st.institute_id);
    }
    const enrolled = db
      .prepare(
        `SELECT 1 FROM classroom_enrollments ce
         INNER JOIN classrooms c ON c.id = ce.classroom_id
         WHERE ce.student_uid = ? AND c.owner_uid = ? LIMIT 1`
      )
      .get(targetStudentUid, u.uid);
    return Boolean(enrolled);
  }
  return false;
}

// =========================================================================
// 0. AUTHORIZED DIRECTORY HELPER (for dropdowns in Fees, Grader, Certs, Alerts)
// =========================================================================
suiteRouter.get('/directory', requireAuth, (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const students = getAuthorizedStudentList(u).map((s) => ({
    uid: s.id,
    name: s.name,
    email: s.email,
    instituteId: s.institute_id || null,
  }));

  if (u.role === 'fee_admin') {
    return res.json({ students, teachers: [], classrooms: [] });
  }

  let classrooms: any[] = [];
  if (u.role === 'founder') {
    classrooms = db
      .prepare('SELECT id, title, subject, room_code, owner_uid, host_name, meet_uri FROM classrooms ORDER BY created_at DESC LIMIT 150')
      .all() as any[];
  } else if (u.role === 'institute' && u.instituteId) {
    classrooms = db
      .prepare('SELECT id, title, subject, room_code, owner_uid, host_name, meet_uri FROM classrooms WHERE institute_id = ? ORDER BY created_at DESC')
      .all(u.instituteId) as any[];
  } else if (u.role === 'teacher') {
    classrooms = db
      .prepare('SELECT id, title, subject, room_code, owner_uid, host_name, meet_uri FROM classrooms WHERE owner_uid = ? OR (institute_id IS NOT NULL AND institute_id = ?) ORDER BY created_at DESC')
      .all(u.uid, u.instituteId || '') as any[];
  } else {
    const stUid = getEffectiveStudentUid(u);
    if (stUid) {
      classrooms = db
        .prepare(
          `SELECT c.id, c.title, c.subject, c.room_code, c.owner_uid, c.host_name, c.meet_uri
           FROM classrooms c
           INNER JOIN classroom_enrollments ce ON ce.classroom_id = c.id
           WHERE ce.student_uid = ?
           ORDER BY c.created_at DESC`
        )
        .all(stUid) as any[];
    }
  }

  let teachers: any[] = [];
  if (u.role === 'founder') {
    teachers = db.prepare("SELECT id, name, email FROM users WHERE role = 'teacher' ORDER BY name ASC LIMIT 150").all() as any[];
  } else if (u.instituteId) {
    teachers = db
      .prepare("SELECT id, name, email FROM users WHERE role = 'teacher' AND institute_id = ? ORDER BY name ASC")
      .all(u.instituteId) as any[];
  } else if (u.role === 'teacher') {
    teachers = [{ id: u.uid, name: u.name, email: u.email }];
  }

  return res.json(
    filterDirectoryByRole(u, {
      students,
      teachers: teachers.map((t) => ({ uid: t.id, name: t.name, email: t.email })),
      classrooms: classrooms.map((c) => ({
        id: c.id,
        title: c.title,
        subject: c.subject,
        roomCode: c.room_code,
        ownerUid: c.owner_uid,
        hostName: c.host_name,
        meetUri: c.meet_uri || '',
      })),
    })
  );
});

// =========================================================================
// 1. FEE MANAGEMENT, INVOICES & FOUNDER PROMO CODE CHECKOUT
// =========================================================================
suiteRouter.post(
  '/fees/validate-promo',
  requireRole('founder', 'institute', 'fee_admin', 'student', 'parent'),
  (req: AuthedRequest, res) => {
    const { code, amount } = req.body || {};
    const cleaned = String(code || '').trim().toUpperCase();
    const baseAmount = Math.max(0, Number(amount) || 0);
    if (!cleaned) {
      return res.status(400).json({ error: 'Please enter a promo code.' });
    }

    const offer = getPricingOfferConfig();
    if (offer.offerEnabled && offer.offerCode && cleaned === offer.offerCode) {
      const discountAmount = Math.round((baseAmount * offer.discountPercent) / 100);
      return res.json({
        valid: true,
        code: offer.offerCode,
        discountPercent: offer.discountPercent,
        discountAmount,
        finalAmount: Math.max(0, baseAmount - discountAmount),
        message: `${offer.offerCode} applied (${offer.discountPercent}% off — ${offer.offerBannerText || 'Founder Offer'})`,
      });
    }

    return res.json({
      valid: false,
      code: cleaned,
      discountPercent: 0,
      discountAmount: 0,
      finalAmount: baseAmount,
      message: offer.offerEnabled && offer.offerCode
        ? `Invalid code. Active platform offer code is managed by Founder Pricing.`
        : 'No active promo offer code is currently enabled.',
    });
  }
);

suiteRouter.get(
  '/fees',
  requireRole('founder', 'institute', 'fee_admin', 'student', 'parent'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    let rows: any[] = [];
    if (u.role === 'founder') {
      rows = db.prepare('SELECT * FROM fee_invoices ORDER BY created_at DESC LIMIT 300').all() as any[];
    } else if ((u.role === 'institute' || u.role === 'fee_admin') && u.instituteId) {
      rows = db
        .prepare('SELECT * FROM fee_invoices WHERE institute_id = ? ORDER BY created_at DESC LIMIT 200')
        .all(u.instituteId) as any[];
    } else if (u.role === 'student' || u.role === 'parent') {
      const stUid = getEffectiveStudentUid(u);
      if (stUid) {
        rows = db
          .prepare('SELECT * FROM fee_invoices WHERE student_uid = ? ORDER BY created_at DESC LIMIT 100')
          .all(stUid) as any[];
      }
    }

  const invoices = rows.map((r) => ({
    id: r.id,
    instituteId: r.institute_id || null,
    studentUid: r.student_uid || null,
    studentName: r.student_name,
    studentEmail: r.student_email || '',
    title: r.title,
    amount: Math.round(Number(r.amount_cents || 0) / 100),
    discount: Math.round(Number(r.discount_cents || 0) / 100),
    promoCode: r.promo_code || '',
    finalAmount: Math.round(Number(r.final_amount_cents || 0) / 100),
    currency: r.currency || 'INR',
    dueDate: r.due_date || '',
    status: r.status,
    paidAmount: Math.round(Number(r.paid_amount_cents || 0) / 100),
    receiptNo: r.receipt_no || '',
    notes: r.notes || '',
    createdBy: r.created_by,
    createdAt: Number(r.created_at),
    paidAt: r.paid_at ? Number(r.paid_at) : null,
  }));

  const activeOffer = getPricingOfferConfig();
  const offerDto = activeOffer.offerEnabled
    ? {
        code: activeOffer.offerCode,
        bannerText: activeOffer.offerBannerText,
        discountPercent: activeOffer.discountPercent,
      }
    : null;

  return res.json(filterFeeResponseByRole(u, invoices, offerDto));
});

suiteRouter.post('/fees', requireRole('founder', 'institute', 'fee_admin'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const {
    studentUid = '',
    studentName = '',
    studentEmail = '',
    title = '',
    amount = 0,
    promoCode = '',
    currency = 'INR',
    dueDate = '',
    notes = '',
  } = req.body || {};

  let resolvedName = String(studentName || '').trim().slice(0, 120);
  let resolvedEmail = String(studentEmail || '').trim().slice(0, 200);
  let resolvedInstituteId = u.instituteId || null;

  if (studentUid) {
    if (!canAccessStudent(u, String(studentUid))) {
      return res.status(403).json({ error: 'Student is outside your institute scope.' });
    }
    const st: any = db.prepare('SELECT id, name, email, institute_id FROM users WHERE id = ?').get(String(studentUid));
    if (st) {
      resolvedName = resolvedName || st.name;
      resolvedEmail = resolvedEmail || st.email;
      resolvedInstituteId = resolvedInstituteId || st.institute_id || null;
    }
  }

  const numericAmount = Math.round(Number(amount) || 0);
  if (!resolvedName || !String(title).trim() || numericAmount <= 0) {
    return res.status(400).json({ error: 'Student name, invoice title, and positive fee amount are required.' });
  }

  let discountAmount = 0;
  let appliedPromo = '';
  const cleanedPromo = String(promoCode || '').trim().toUpperCase();
  if (cleanedPromo) {
    const offer = getPricingOfferConfig();
    if (offer.offerEnabled && offer.offerCode && cleanedPromo === offer.offerCode) {
      discountAmount = Math.round((numericAmount * offer.discountPercent) / 100);
      appliedPromo = offer.offerCode;
    }
  }

  const finalAmount = Math.max(0, numericAmount - discountAmount);
  const id = `inv_${crypto.randomBytes(6).toString('hex')}`;
  const now = Date.now();
  const safeCurrency = ['INR', 'USD', 'EUR', 'GBP'].includes(String(currency).toUpperCase())
    ? String(currency).toUpperCase()
    : 'INR';

  db.prepare(
    `INSERT INTO fee_invoices (
      id, institute_id, student_uid, student_name, student_email, title,
      amount_cents, discount_cents, promo_code, final_amount_cents, currency,
      due_date, status, paid_amount_cents, receipt_no, notes, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unpaid', 0, '', ?, ?, ?)`
  ).run(
    id,
    resolvedInstituteId,
    studentUid ? String(studentUid) : null,
    resolvedName,
    resolvedEmail,
    String(title).trim().slice(0, 140),
    numericAmount * 100,
    discountAmount * 100,
    appliedPromo,
    finalAmount * 100,
    safeCurrency,
    String(dueDate || '').slice(0, 20),
    String(notes || '').slice(0, 400),
    u.uid,
    now
  );

  if (studentUid) {
    createNotification(
      String(studentUid),
      `New Fee Invoice: ${String(title).trim().slice(0, 80)}`,
      `Amount due: ${safeCurrency} ${finalAmount}${dueDate ? ` by ${dueDate}` : ''}.${appliedPromo ? ` Promo ${appliedPromo} applied.` : ''}`,
      'announcement'
    );
  }
  writeAuditLog(u.uid, u.role, resolvedInstituteId, 'fee_invoice_created', 'fee_invoice', id, `${resolvedName}: ${safeCurrency} ${finalAmount}`);

  return res.status(201).json({ ok: true, id, finalAmount, discountAmount, appliedPromo });
});

suiteRouter.patch(
  '/fees/:id/pay',
  requireRole('founder', 'institute', 'fee_admin', 'student', 'parent'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const id = String(req.params.id);
    const row: any = db.prepare('SELECT * FROM fee_invoices WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Invoice not found.' });

    // Founder or same-institute Admin/Fee Admin can record payment; linked student/parent can pay their own invoice. Teachers have zero fee access.
    const stUid = getEffectiveStudentUid(u);
    const isOwnerStudent = Boolean(stUid && row.student_uid === stUid);
    const isAuthorizedStaff =
      u.role === 'founder' ||
      ((u.role === 'fee_admin' || u.role === 'institute') &&
        Boolean(u.instituteId && row.institute_id && u.instituteId === row.institute_id));

    if (!isAuthorizedStaff && !isOwnerStudent) {
      return res.status(403).json({ error: 'Not authorized to update this invoice.' });
    }

  let finalCents = Number(row.final_amount_cents || 0);
  let discountCents = Number(row.discount_cents || 0);
  let appliedPromo = String(row.promo_code || '');

  // Optional promo code applied at checkout before paying
  const incomingPromo = String(req.body?.promoCode || '').trim().toUpperCase();
  if (incomingPromo && !appliedPromo && row.status !== 'paid') {
    const offer = getPricingOfferConfig();
    if (offer.offerEnabled && offer.offerCode && incomingPromo === offer.offerCode) {
      const baseCents = Number(row.amount_cents || 0);
      discountCents = Math.round((baseCents * offer.discountPercent) / 100);
      finalCents = Math.max(0, baseCents - discountCents);
      appliedPromo = offer.offerCode;
    }
  }

  const paidAmountInput = req.body?.paidAmount !== undefined ? Math.round(Number(req.body.paidAmount) * 100) : finalCents;
  const newPaidCents = Math.min(finalCents, Math.max(0, paidAmountInput));
  const status = newPaidCents >= finalCents ? 'paid' : newPaidCents > 0 ? 'partial' : 'unpaid';
  const receiptNo =
    row.receipt_no ||
    (newPaidCents > 0
      ? `RCPT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
      : '');
  const paidAt = newPaidCents > 0 ? Date.now() : null;

  db.prepare(
    `UPDATE fee_invoices
     SET discount_cents = ?, promo_code = ?, final_amount_cents = ?, paid_amount_cents = ?, status = ?, receipt_no = ?, paid_at = ?
     WHERE id = ?`
  ).run(discountCents, appliedPromo, finalCents, newPaidCents, status, receiptNo, paidAt, id);

  if (row.student_uid && status === 'paid') {
    createNotification(
      row.student_uid,
      `Fee Receipt Ready (${receiptNo})`,
      `Payment confirmed for "${row.title}". Download your receipt from Fees & Receipts.`,
      'announcement'
    );
  }
  writeAuditLog(u.uid, u.role, row.institute_id, 'fee_invoice_paid', 'fee_invoice', id, `${status} (${receiptNo})`);

  return res.json({ ok: true, status, receiptNo, paidAmount: Math.round(newPaidCents / 100) });
});

suiteRouter.delete('/fees/:id', requireRole('founder', 'institute'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const id = String(req.params.id);
  const row: any = db.prepare('SELECT * FROM fee_invoices WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Invoice not found.' });
  if (u.role === 'institute' && (!u.instituteId || row.institute_id !== u.instituteId)) {
    return res.status(403).json({ error: 'Outside your institute scope.' });
  }
  db.prepare('DELETE FROM fee_invoices WHERE id = ?').run(id);
  return res.json({ ok: true });
});

// =========================================================================
// 2. SMART TIMETABLE & CLASS REMINDER BELL (with Teacher Clash Detection)
// =========================================================================
suiteRouter.get(
  '/timetable',
  requireRole('founder', 'institute', 'teacher', 'student', 'parent'),
  (req: AuthedRequest, res) => {
  const u = req.authUser!;
  let rows: any[] = [];
  if (u.role === 'founder') {
    rows = db.prepare('SELECT * FROM timetable_slots ORDER BY day_of_week ASC, start_time ASC').all() as any[];
  } else if (u.role === 'institute' && u.instituteId) {
    rows = db
      .prepare('SELECT * FROM timetable_slots WHERE institute_id = ? ORDER BY day_of_week ASC, start_time ASC')
      .all(u.instituteId) as any[];
  } else if (u.role === 'teacher') {
    rows = db
      .prepare(
        `SELECT * FROM timetable_slots
         WHERE teacher_uid = ? OR (institute_id IS NOT NULL AND institute_id = ?)
         ORDER BY day_of_week ASC, start_time ASC`
      )
      .all(u.uid, u.instituteId || '') as any[];
  } else {
    const stUid = getEffectiveStudentUid(u);
    if (stUid) {
      const st: any = db.prepare('SELECT institute_id FROM users WHERE id = ?').get(stUid);
      rows = db
        .prepare(
          `SELECT DISTINCT t.*
           FROM timetable_slots t
           LEFT JOIN classroom_enrollments ce ON ce.classroom_id = t.classroom_id
           WHERE ce.student_uid = ? OR (t.institute_id IS NOT NULL AND t.institute_id = ?)
           ORDER BY t.day_of_week ASC, t.start_time ASC`
        )
        .all(stUid, st?.institute_id || '') as any[];
    }
  }

  return res.json({
    slots: rows.map((r) => ({
      id: r.id,
      instituteId: r.institute_id || null,
      classroomId: r.classroom_id || null,
      title: r.title,
      subject: r.subject || '',
      teacherUid: r.teacher_uid,
      teacherName: r.teacher_name || '',
      dayOfWeek: Number(r.day_of_week),
      startTime: r.start_time,
      endTime: r.end_time,
      roomLabel: r.room_label || '',
      meetUri: r.meet_uri || '',
      createdAt: Number(r.created_at),
    })),
  });
});

suiteRouter.post('/timetable', requireRole('founder', 'institute', 'teacher'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const {
    classroomId = '',
    title = '',
    subject = '',
    teacherUid = '',
    teacherName = '',
    dayOfWeek = 1,
    startTime = '',
    endTime = '',
    roomLabel = '',
    meetUri = '',
  } = req.body || {};

  const day = Number(dayOfWeek);
  const startMin = timeToMinutes(startTime);
  const endMin = timeToMinutes(endTime);
  if (!String(title).trim() || !Number.isInteger(day) || day < 0 || day > 6 || startMin < 0 || endMin <= startMin) {
    return res.status(400).json({ error: 'Valid class title, day of week, and start/end times (end after start) are required.' });
  }

  const resolvedTeacherUid = teacherUid ? String(teacherUid) : u.uid;
  let resolvedTeacherName = String(teacherName || '').trim();
  if (!resolvedTeacherName) {
    const tRow: any = db.prepare('SELECT name FROM users WHERE id = ?').get(resolvedTeacherUid);
    resolvedTeacherName = tRow?.name || u.name;
  }

  let resolvedMeet = sanitizeHttpUrl(meetUri);
  let resolvedSubject = String(subject || '').trim().slice(0, 80);
  if (classroomId) {
    const cls: any = db.prepare('SELECT meet_uri, subject FROM classrooms WHERE id = ?').get(String(classroomId));
    if (cls) {
      if (!resolvedMeet && cls.meet_uri) resolvedMeet = cls.meet_uri;
      if (!resolvedSubject && cls.subject) resolvedSubject = cls.subject;
    }
  }

  // Real Server-Side Teacher Clash Detection!
  const existingSlots: any[] = db
    .prepare('SELECT id, title, start_time, end_time FROM timetable_slots WHERE teacher_uid = ? AND day_of_week = ?')
    .all(resolvedTeacherUid, day);

  for (const slot of existingSlots) {
    const exStart = timeToMinutes(slot.start_time);
    const exEnd = timeToMinutes(slot.end_time);
    if (startMin < exEnd && endMin > exStart) {
      return res.status(409).json({
        error: `Schedule clash detected! ${resolvedTeacherName} already teaches "${slot.title}" from ${slot.start_time} to ${slot.end_time} on this day.`,
        clashSlot: slot,
      });
    }
  }

  const id = `tt_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO timetable_slots (
      id, institute_id, classroom_id, title, subject, teacher_uid, teacher_name,
      day_of_week, start_time, end_time, room_label, meet_uri, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    u.instituteId || null,
    classroomId ? String(classroomId) : null,
    String(title).trim().slice(0, 120),
    resolvedSubject || 'General',
    resolvedTeacherUid,
    resolvedTeacherName.slice(0, 100),
    day,
    String(startTime).trim(),
    String(endTime).trim(),
    String(roomLabel || '').trim().slice(0, 60),
    resolvedMeet,
    Date.now()
  );

  return res.status(201).json({ ok: true, id });
});

suiteRouter.delete('/timetable/:id', requireRole('founder', 'institute', 'teacher'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const id = String(req.params.id);
  const row: any = db.prepare('SELECT * FROM timetable_slots WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Timetable slot not found.' });
  if (u.role === 'teacher' && row.teacher_uid !== u.uid) {
    return res.status(403).json({ error: 'You can only remove your own timetable slots.' });
  }
  if (u.role === 'institute' && (!u.instituteId || row.institute_id !== u.instituteId)) {
    return res.status(403).json({ error: 'Slot is outside your institute.' });
  }
  db.prepare('DELETE FROM timetable_slots WHERE id = ?').run(id);
  return res.json({ ok: true });
});

// =========================================================================
// 3. AI HANDWRITTEN ANSWER SHEET & OMR GRADER (Multimodal Gemini)
// =========================================================================
suiteRouter.get(
  '/graded-sheets',
  requireRole('founder', 'institute', 'teacher', 'student', 'parent'),
  (req: AuthedRequest, res) => {
  const u = req.authUser!;
  let rows: any[] = [];
  if (u.role === 'founder') {
    rows = db.prepare('SELECT * FROM graded_sheets ORDER BY created_at DESC LIMIT 200').all() as any[];
  } else if (u.role === 'institute' && u.instituteId) {
    rows = db
      .prepare('SELECT * FROM graded_sheets WHERE institute_id = ? ORDER BY created_at DESC LIMIT 200')
      .all(u.instituteId) as any[];
  } else if (u.role === 'teacher') {
    rows = db
      .prepare('SELECT * FROM graded_sheets WHERE teacher_uid = ? ORDER BY created_at DESC LIMIT 200')
      .all(u.uid) as any[];
  } else {
    const stUid = getEffectiveStudentUid(u);
    if (stUid) {
      rows = db
        .prepare("SELECT * FROM graded_sheets WHERE student_uid = ? AND status = 'published' ORDER BY created_at DESC LIMIT 100")
        .all(stUid) as any[];
    }
  }

  return res.json({
    sheets: rows.map((r) => ({
      id: r.id,
      instituteId: r.institute_id || null,
      classroomId: r.classroom_id || null,
      teacherUid: r.teacher_uid,
      studentUid: r.student_uid || null,
      studentName: r.student_name,
      examTitle: r.exam_title,
      subject: r.subject || '',
      sheetType: r.sheet_type,
      totalMarks: Number(r.total_marks || 0),
      awardedMarks: Number(r.awarded_marks || 0),
      extractedAnswers: parseJsonSafe(r.extracted_answers_json, []),
      feedback: r.feedback || '',
      status: r.status,
      createdAt: Number(r.created_at),
    })),
  });
});

suiteRouter.post(
  '/graded-sheets/analyze',
  express.json({ limit: '15mb' }),
  requireRole('teacher', 'institute', 'founder'),
  aiSuiteLimiter,
  async (req: AuthedRequest, res) => {
    try {
      if (!isGeminiConfigured()) {
        return res.status(503).json({ error: 'AI service is currently unavailable.' });
      }
      const {
        imageBase64 = '',
        mimeType = 'image/jpeg',
        sheetType = 'handwritten',
        examTitle = 'Class Test',
        subject = 'General',
        totalMarks = 50,
        answerKey = '',
      } = req.body || {};

      if (!imageBase64 || typeof imageBase64 !== 'string' || imageBase64.length < 100) {
        return res.status(400).json({ error: 'Please upload a clear photo or scan of the student answer sheet.' });
      }

      const cleanedImg = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      const safeMime = ['image/png', 'image/jpeg', 'image/webp'].includes(mimeType) ? mimeType : 'image/jpeg';

      const prompt = [
        `You are an expert, fair, strict academic examiner assisting a teacher with grading a ${sheetType === 'omr' ? 'bubble/OMR objective' : 'handwritten subjective/numerical'} answer sheet.`,
        `Exam: ${String(examTitle).slice(0, 120)} | Subject: ${String(subject).slice(0, 80)} | Total Marks: ${Number(totalMarks) || 50}`,
        answerKey
          ? `Teacher Answer Key / Marking Rubric:\n${String(answerKey).slice(0, 4000)}`
          : 'No answer key was supplied — evaluate each visible student answer carefully for mathematical/conceptual correctness and award fair step-by-step partial marks.',
        `Instructions:
1. Read EVERY visible question number and student response from the uploaded sheet image accurately. Do NOT invent answers that are not written on the sheet.
2. If handwriting or bubbles are partially unclear, mention it honestly in the reason so the teacher can double-check.
3. Award partial credit for correct method/steps on subjective or math questions.
4. Keep sum of maxMarks aligned with Total Marks (${Number(totalMarks) || 50}) or visible questions.
5. Remember the teacher will review and edit your suggested marks before publishing.`,
      ].join('\n\n');

      const response = await generateFreeContent({
        contents: {
          parts: [
            { inlineData: { mimeType: safeMime, data: cleanedImg } },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedStudentName: { type: Type.STRING },
              overallFeedback: { type: Type.STRING },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    questionNo: { type: Type.STRING },
                    studentAnswer: { type: Type.STRING },
                    expectedAnswer: { type: Type.STRING },
                    maxMarks: { type: Type.NUMBER },
                    suggestedMarks: { type: Type.NUMBER },
                    reason: { type: Type.STRING },
                  },
                  required: ['questionNo', 'studentAnswer', 'expectedAnswer', 'maxMarks', 'suggestedMarks', 'reason'],
                },
              },
            },
            required: ['detectedStudentName', 'overallFeedback', 'questions'],
          },
        },
      });

      const parsed = parseJsonSafe<any>(response.text, { detectedStudentName: '', overallFeedback: '', questions: [] });
      const questions = Array.isArray(parsed.questions) ? parsed.questions : [];
      const suggestedTotal = questions.reduce((sum: number, q: any) => sum + (Number(q.suggestedMarks) || 0), 0);

      logAiUsage(req.authUser!.uid, req.authUser!.role, 'ai_sheet_grader');

      return res.json({
        detectedStudentName: parsed.detectedStudentName || '',
        overallFeedback: parsed.overallFeedback || '',
        questions,
        suggestedTotal: Math.round(suggestedTotal * 10) / 10,
      });
    } catch (err: any) {
      return res.status(500).json({ error: formatGeminiError(err, 'AI answer sheet analysis failed.') });
    }
  }
);

suiteRouter.post('/graded-sheets', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const {
    classroomId = '',
    studentUid = '',
    studentName = '',
    examTitle = '',
    subject = 'General',
    sheetType = 'handwritten',
    totalMarks = 50,
    awardedMarks = 0,
    extractedAnswers = [],
    feedback = '',
    publish = false,
  } = req.body || {};

  let resolvedName = String(studentName || '').trim().slice(0, 120);
  if (studentUid) {
    if (!canAccessStudent(u, String(studentUid))) {
      return res.status(403).json({ error: 'Student is outside your institute scope.' });
    }
    const st: any = db.prepare('SELECT name FROM users WHERE id = ?').get(String(studentUid));
    if (st && !resolvedName) resolvedName = st.name;
  }
  if (!resolvedName || !String(examTitle).trim()) {
    return res.status(400).json({ error: 'Student name and exam title are required.' });
  }

  const id = `grd_${crypto.randomBytes(6).toString('hex')}`;
  const status = publish ? 'published' : 'draft';
  const safeTotal = Math.max(1, Number(totalMarks) || 50);
  const safeAwarded = Math.min(safeTotal, Math.max(0, Number(awardedMarks) || 0));
  const now = Date.now();

  db.prepare(
    `INSERT INTO graded_sheets (
      id, institute_id, classroom_id, teacher_uid, student_uid, student_name,
      exam_title, subject, sheet_type, total_marks, awarded_marks,
      extracted_answers_json, feedback, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    u.instituteId || null,
    classroomId ? String(classroomId) : null,
    u.uid,
    studentUid ? String(studentUid) : null,
    resolvedName,
    String(examTitle).trim().slice(0, 140),
    String(subject || 'General').trim().slice(0, 80),
    sheetType === 'omr' ? 'omr' : 'handwritten',
    safeTotal,
    safeAwarded,
    JSON.stringify(Array.isArray(extractedAnswers) ? extractedAnswers : []),
    String(feedback || '').slice(0, 1500),
    status,
    now
  );

  if (publish && studentUid) {
    const pct = Math.round((safeAwarded / safeTotal) * 100);
    createNotification(
      String(studentUid),
      `Graded Sheet Published: ${String(examTitle).trim().slice(0, 80)}`,
      `You scored ${safeAwarded}/${safeTotal} (${pct}%) in ${subject}. View question-by-question feedback in Report Cards.`,
      'homework'
    );
  }
  writeAuditLog(u.uid, u.role, u.instituteId, 'graded_sheet_saved', 'graded_sheet', id, `${resolvedName}: ${safeAwarded}/${safeTotal} (${status})`);

  return res.status(201).json({ ok: true, id, status });
});

suiteRouter.patch('/graded-sheets/:id/publish', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const id = String(req.params.id);
  const row: any = db.prepare('SELECT * FROM graded_sheets WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Graded sheet not found.' });
  if (u.role === 'teacher' && row.teacher_uid !== u.uid) {
    return res.status(403).json({ error: 'Only the grading teacher can publish this sheet.' });
  }
  if (u.role === 'institute' && (!u.instituteId || row.institute_id !== u.instituteId)) {
    return res.status(403).json({ error: 'Graded sheet is outside your institute scope.' });
  }
  db.prepare("UPDATE graded_sheets SET status = 'published' WHERE id = ?").run(id);
  if (row.student_uid) {
    createNotification(
      row.student_uid,
      `Test Result Published: ${row.exam_title}`,
      `Score: ${row.awarded_marks}/${row.total_marks} in ${row.subject}.`,
      'homework'
    );
  }
  return res.json({ ok: true });
});

// =========================================================================
// 4. AUTOMATED REPORT CARDS & COMPLETION CERTIFICATES
// =========================================================================
suiteRouter.get(
  '/report-card/:studentUid',
  requireRole('founder', 'institute', 'teacher', 'student', 'parent'),
  (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const targetUid = String(req.params.studentUid || '').trim();
  if (!targetUid || !canAccessStudent(u, targetUid)) {
    return res.status(403).json({ error: 'You are not authorized to view this student report card.' });
  }

  const student: any = db
    .prepare('SELECT id, name, email, institute_id, created_at FROM users WHERE id = ?')
    .get(targetUid);
  if (!student) return res.status(404).json({ error: 'Student not found.' });

  const institute: any = student.institute_id
    ? db.prepare('SELECT name, address, phone FROM institutes WHERE id = ?').get(student.institute_id)
    : null;

  const attendanceRows: any[] = db
    .prepare('SELECT status, duration_seconds, session_date FROM attendance_records WHERE participant_uid = ? ORDER BY joined_at DESC LIMIT 120')
    .all(targetUid);

  const presentCount = attendanceRows.filter((a) => a.status === 'present' || a.status === 'late').length;
  const attendancePct = attendanceRows.length > 0 ? Math.round((presentCount / attendanceRows.length) * 100) : null;

  const hwRows: any[] = db
    .prepare(
      `SELECT hs.marks, hs.status, hs.feedback, h.title, h.max_marks, c.subject
       FROM homework_submissions hs
       INNER JOIN homework h ON h.id = hs.homework_id
       LEFT JOIN classrooms c ON c.id = h.classroom_id
       WHERE hs.student_uid = ?
       ORDER BY hs.submitted_at DESC LIMIT 80`
    )
    .all(targetUid);

  const examRows: any[] = db
    .prepare(
      `SELECT es.total_score, es.status, es.teacher_feedback, e.title, e.subject, e.total_marks
       FROM exam_submissions es
       INNER JOIN exams e ON e.id = es.exam_id
       WHERE es.student_uid = ? AND es.status = 'published'
       ORDER BY es.submitted_at DESC LIMIT 60`
    )
    .all(targetUid);

  const sheetRows: any[] = db
    .prepare(
      `SELECT exam_title, subject, total_marks, awarded_marks, feedback, created_at
       FROM graded_sheets
       WHERE student_uid = ? AND status = 'published'
       ORDER BY created_at DESC LIMIT 60`
    )
    .all(targetUid);

  const arenaRows: any[] = db
    .prepare(
      `SELECT a.score, a.max_score, a.points, g.title, g.subject
       FROM arena_submissions a
       INNER JOIN arena_games g ON g.id = a.game_id
       WHERE a.student_uid = ?
       ORDER BY a.submitted_at DESC LIMIT 40`
    )
    .all(targetUid);

  // Aggregate subject-wise breakdown from real evidence only
  const subjectMap = new Map<string, { earned: number; max: number; assessments: number }>();
  const addScore = (subj: string, earned: number, max: number) => {
    if (max <= 0) return;
    const key = (subj || 'General').trim();
    const cur = subjectMap.get(key) || { earned: 0, max: 0, assessments: 0 };
    cur.earned += earned;
    cur.max += max;
    cur.assessments += 1;
    subjectMap.set(key, cur);
  };

  for (const h of hwRows) {
    if (h.marks !== null && h.marks !== undefined) {
      addScore(h.subject || 'General', Number(h.marks), Number(h.max_marks || 100));
    }
  }
  for (const e of examRows) {
    addScore(e.subject || 'General', Number(e.total_score || 0), Number(e.total_marks || 100));
  }
  for (const s of sheetRows) {
    addScore(s.subject || 'General', Number(s.awarded_marks || 0), Number(s.total_marks || 100));
  }
  for (const ar of arenaRows) {
    addScore(ar.subject || 'General', Number(ar.score || 0), Number(ar.max_score || 1));
  }

  const subjects = Array.from(subjectMap.entries()).map(([subject, stat]) => {
    const pct = Math.round((stat.earned / stat.max) * 100);
    const grade =
      pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B+' : pct >= 60 ? 'B' : pct >= 50 ? 'C' : 'D';
    return {
      subject,
      earned: Math.round(stat.earned * 10) / 10,
      max: Math.round(stat.max * 10) / 10,
      percentage: pct,
      grade,
      assessments: stat.assessments,
    };
  });

  const overallEarned = subjects.reduce((s, x) => s + x.earned, 0);
  const overallMax = subjects.reduce((s, x) => s + x.max, 0);
  const overallPercentage = overallMax > 0 ? Math.round((overallEarned / overallMax) * 100) : null;
  const overallGrade =
    overallPercentage === null
      ? 'N/A'
      : overallPercentage >= 90
      ? 'A+'
      : overallPercentage >= 80
      ? 'A'
      : overallPercentage >= 70
      ? 'B+'
      : overallPercentage >= 60
      ? 'B'
      : overallPercentage >= 50
      ? 'C'
      : 'Needs Support';

  const strengths = subjects.filter((s) => s.percentage >= 75).map((s) => `${s.subject} (${s.percentage}%)`);
  const focusAreas = subjects.filter((s) => s.percentage < 65).map((s) => `${s.subject} (${s.percentage}%)`);

  return res.json({
    generatedAt: Date.now(),
    institute: {
      name: institute?.name || 'EDU by DeenJourney Academy',
      address: institute?.address || '',
      phone: institute?.phone || '',
    },
    student: {
      uid: student.id,
      name: student.name,
      email: student.email,
    },
    attendance: {
      totalSessions: attendanceRows.length,
      presentSessions: presentCount,
      percentage: attendancePct,
    },
    overall: {
      percentage: overallPercentage,
      grade: overallGrade,
      totalAssessments: subjects.reduce((s, x) => s + x.assessments, 0),
    },
    subjects,
    gradedSheets: sheetRows.map((s) => ({
      examTitle: s.exam_title,
      subject: s.subject,
      awardedMarks: Number(s.awarded_marks),
      totalMarks: Number(s.total_marks),
      feedback: s.feedback,
      createdAt: Number(s.created_at),
    })),
    strengths,
    focusAreas,
    evidenceSummary: `Compiled from ${attendanceRows.length} attendance logs, ${hwRows.length} homework submissions, ${examRows.length} published exams, ${sheetRows.length} graded answer sheets, and ${arenaRows.length} Live Arena quizzes.`,
  });
});

suiteRouter.get(
  '/certificates',
  requireRole('founder', 'institute', 'teacher', 'student', 'parent'),
  (req: AuthedRequest, res) => {
  const u = req.authUser!;
  let rows: any[] = [];
  if (u.role === 'founder') {
    rows = db.prepare('SELECT * FROM certificates ORDER BY issued_at DESC LIMIT 200').all() as any[];
  } else if (u.role === 'institute' && u.instituteId) {
    rows = db
      .prepare('SELECT * FROM certificates WHERE institute_id = ? ORDER BY issued_at DESC LIMIT 200')
      .all(u.instituteId) as any[];
  } else if (u.role === 'teacher') {
    rows = db
      .prepare('SELECT * FROM certificates WHERE institute_id = ? OR issued_by_name = ? ORDER BY issued_at DESC LIMIT 200')
      .all(u.instituteId || '', u.name) as any[];
  } else {
    const stUid = getEffectiveStudentUid(u);
    if (stUid) {
      rows = db
        .prepare('SELECT * FROM certificates WHERE student_uid = ? ORDER BY issued_at DESC LIMIT 100')
        .all(stUid) as any[];
    }
  }

  return res.json({
    certificates: rows.map((r) => ({
      id: r.id,
      instituteId: r.institute_id || null,
      studentUid: r.student_uid || null,
      studentName: r.student_name,
      title: r.title,
      category: r.category,
      description: r.description,
      issuedByName: r.issued_by_name,
      verificationCode: r.verification_code,
      issuedAt: Number(r.issued_at),
    })),
  });
});

suiteRouter.post('/certificates', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const {
    studentUid = '',
    studentName = '',
    title = '',
    category = 'Course Completion',
    description = '',
  } = req.body || {};

  let resolvedName = String(studentName || '').trim().slice(0, 120);
  let resolvedInstituteId = u.instituteId || null;
  if (studentUid) {
    if (!canAccessStudent(u, String(studentUid))) {
      return res.status(403).json({ error: 'Student is outside your institute scope.' });
    }
    const st: any = db.prepare('SELECT name, institute_id FROM users WHERE id = ?').get(String(studentUid));
    if (st) {
      resolvedName = resolvedName || st.name;
      resolvedInstituteId = resolvedInstituteId || st.institute_id || null;
    }
  }

  if (!resolvedName || !String(title).trim()) {
    return res.status(400).json({ error: 'Student name and certificate title are required.' });
  }

  const id = `crt_${crypto.randomBytes(6).toString('hex')}`;
  const verificationCode = `DB-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = Date.now();

  db.prepare(
    `INSERT INTO certificates (
      id, institute_id, student_uid, student_name, title, category,
      description, issued_by_name, verification_code, issued_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    resolvedInstituteId,
    studentUid ? String(studentUid) : null,
    resolvedName,
    String(title).trim().slice(0, 140),
    String(category || 'Course Completion').trim().slice(0, 60),
    String(description || 'In recognition of outstanding dedication, learning mastery, and achievement.').trim().slice(0, 400),
    u.name,
    verificationCode,
    now
  );

  if (studentUid) {
    createNotification(
      String(studentUid),
      `New Certificate Earned: ${String(title).trim().slice(0, 80)}`,
      `Awarded by ${u.name}. Verification ID: ${verificationCode}. Download it anytime from Report Cards & Certificates.`,
      'announcement'
    );
  }
  writeAuditLog(u.uid, u.role, resolvedInstituteId, 'certificate_issued', 'certificate', id, `${resolvedName} (${verificationCode})`);

  return res.status(201).json({ ok: true, id, verificationCode });
});

// =========================================================================
// 5. VOICE-TO-WHITEBOARD AI STRUCTURER (Bullets | Formulas | Flowchart)
// =========================================================================
const voiceGuestLimiter = createRateLimiter({ windowMs: 10 * 60_000, max: 8, keyPrefix: 'voice_guest' });

suiteRouter.post(
  '/voice-to-board',
  optionalAuth,
  (req: AuthedRequest, res, next) => {
    if (!req.authUser) return voiceGuestLimiter(req, res, next);
    return aiSuiteLimiter(req, res, next);
  },
  async (req: AuthedRequest, res) => {
    try {
      if (!isGeminiConfigured()) {
        return res.status(503).json({ error: 'AI service is currently unavailable.' });
      }
      const { transcript = '', mode = 'bullets', subject = '' } = req.body || {};
      const cleaned = String(transcript || '').trim();
      if (cleaned.length < 4) {
        return res.status(400).json({ error: 'Please speak or type at least a short sentence for the board.' });
      }

      const modeInstructions: Record<string, string> = {
        bullets:
          'Convert the spoken teaching explanation into a crisp whiteboard summary note: a short clear Title and 4–6 clean, concise bullet lines ready for students to copy.',
        formulas:
          'Extract and format the spoken mathematics/science explanation into clean step-by-step equations, Unicode math formulas (e.g., x², √, π, Δ, →), variable definitions, and final result lines.',
        flowchart:
          'Convert the spoken concept into a clear visual diagram flowchart with 4–6 concise nodes (label <= 32 chars) and directed edges connecting them in logical order, plus a brief title and 3 takeaway lines.',
      };

      const prompt = [
        `Mode: ${mode}`,
        subject ? `Subject: ${String(subject).slice(0, 60)}` : '',
        `Teacher Spoken Transcript:\n"${cleaned.slice(0, 2500)}"`,
        `Task:\n${modeInstructions[mode] || modeInstructions.bullets}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const response = await generateFreeContent({
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              lines: { type: Type.ARRAY, items: { type: Type.STRING } },
              nodes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    label: { type: Type.STRING },
                  },
                  required: ['id', 'label'],
                },
              },
              edges: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    from: { type: Type.STRING },
                    to: { type: Type.STRING },
                    label: { type: Type.STRING },
                  },
                  required: ['from', 'to'],
                },
              },
            },
            required: ['title', 'lines'],
          },
        },
      });

      const parsed = parseJsonSafe<any>(response.text, { title: 'Board Notes', lines: [cleaned] });
      if (req.authUser?.uid) {
        logAiUsage(req.authUser.uid, req.authUser.role, `voice_to_board_${mode}`);
      }

      return res.json({
        title: parsed.title || 'Lesson Notes',
        lines: Array.isArray(parsed.lines) && parsed.lines.length > 0 ? parsed.lines : [cleaned],
        nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
        edges: Array.isArray(parsed.edges) ? parsed.edges : [],
      });
    } catch (err: any) {
      return res.status(500).json({ error: formatGeminiError(err, 'Voice-to-whiteboard conversion failed.') });
    }
  }
);

// =========================================================================
// 6. WHATSAPP / EMAIL INSTANT PARENT ALERTS & AI WEEKLY DIGEST
// =========================================================================
suiteRouter.get(
  '/parent-alerts',
  requireRole('founder', 'institute', 'teacher', 'student', 'parent'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    let rows: any[] = [];
    if (u.role === 'founder') {
      rows = db.prepare('SELECT * FROM parent_alerts ORDER BY created_at DESC LIMIT 200').all() as any[];
    } else if (u.role === 'institute' && u.instituteId) {
      rows = db
        .prepare('SELECT * FROM parent_alerts WHERE institute_id = ? ORDER BY created_at DESC LIMIT 200')
        .all(u.instituteId) as any[];
    } else if (u.role === 'teacher') {
      rows = db
        .prepare(
          "SELECT * FROM parent_alerts WHERE teacher_uid = ? AND alert_type != 'fee_due' ORDER BY created_at DESC LIMIT 200"
        )
        .all(u.uid) as any[];
  } else {
    const stUid = getEffectiveStudentUid(u);
    if (stUid) {
      rows = db
        .prepare('SELECT * FROM parent_alerts WHERE student_uid = ? ORDER BY created_at DESC LIMIT 100')
        .all(stUid) as any[];
    }
  }

  return res.json(
    filterSensitiveDataByRole(u, {
      alerts: rows.map((r) => ({
        id: r.id,
        studentUid: r.student_uid,
        studentName: r.student_name,
        teacherUid: r.teacher_uid,
        teacherName: r.teacher_name,
        alertType: r.alert_type,
        title: r.title,
        message: r.message,
        whatsappText: r.whatsapp_text,
        createdAt: Number(r.created_at),
      })),
    })
  );
});

suiteRouter.post(
  '/parent-alerts/generate-digest',
  requireRole('teacher', 'institute', 'founder'),
  aiSuiteLimiter,
  async (req: AuthedRequest, res) => {
    try {
      const u = req.authUser!;
      const { studentUid, alertType = 'weekly_digest', teacherNote = '' } = req.body || {};
      if (!studentUid || !canAccessStudent(u, String(studentUid))) {
        return res.status(403).json({ error: 'Authorized student selection is required.' });
      }

      const student: any = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(String(studentUid));
      if (!student) return res.status(404).json({ error: 'Student not found.' });

      const attRows: any[] = db
        .prepare('SELECT status, session_date FROM attendance_records WHERE participant_uid = ? ORDER BY joined_at DESC LIMIT 14')
        .all(student.id);
      const presentCnt = attRows.filter((a) => a.status === 'present' || a.status === 'late').length;

      const hwRows: any[] = db
        .prepare(
          `SELECT hs.marks, h.title, h.max_marks
           FROM homework_submissions hs
           INNER JOIN homework h ON h.id = hs.homework_id
           WHERE hs.student_uid = ?
           ORDER BY hs.submitted_at DESC LIMIT 6`
        )
        .all(student.id);

      const sheetRows: any[] = db
        .prepare(
          `SELECT exam_title, subject, awarded_marks, total_marks
           FROM graded_sheets WHERE student_uid = ? AND status = 'published'
           ORDER BY created_at DESC LIMIT 5`
        )
        .all(student.id);

      // Fee details are strictly private and NEVER exposed to teachers
      const canSeeFees = u.role === 'founder' || u.role === 'institute';
      if (!canSeeFees && String(alertType) === 'fee_due') {
        return res.status(403).json({ error: 'Fee alerts can only be drafted by Institution Admins or Founder.' });
      }
      const unpaidFees: any[] = canSeeFees
        ? (db
            .prepare("SELECT title, final_amount_cents, paid_amount_cents, currency, due_date FROM fee_invoices WHERE student_uid = ? AND status != 'paid' LIMIT 5")
            .all(student.id) as any[])
        : [];

      const facts = [
        `Student: ${student.name}`,
        `Alert Type: ${alertType}`,
        `Recent Attendance: ${presentCnt}/${attRows.length} sessions attended`,
        hwRows.length > 0
          ? `Recent Homework: ${hwRows.map((h) => `${h.title} (${h.marks !== null ? `${h.marks}/${h.max_marks}` : 'Submitted'})`).join('; ')}`
          : 'Recent Homework: No submissions recorded yet',
        sheetRows.length > 0
          ? `Recent Graded Tests: ${sheetRows.map((s) => `${s.exam_title} (${s.subject}): ${s.awarded_marks}/${s.total_marks}`).join('; ')}`
          : 'Recent Graded Tests: None published yet',
        canSeeFees
          ? unpaidFees.length > 0
            ? `Pending Fees: ${unpaidFees.map((f) => `${f.title} (${f.currency} ${Math.round((Number(f.final_amount_cents) - Number(f.paid_amount_cents)) / 100)}${f.due_date ? `, due ${f.due_date}` : ''})`).join('; ')}`
            : 'Pending Fees: All clear'
          : '',
        teacherNote ? `Teacher Additional Remark: ${String(teacherNote).slice(0, 400)}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      if (!isGeminiConfigured()) {
        const fallbackTitle = `EDU by DeenJourney Update for ${student.name}`;
        const fallbackBody = `Hello Parent,\n\nHere is the latest update for ${student.name}:\n${facts}\n\nRegards,\n${u.name} (EDU by DeenJourney)`;
        return res.json({ title: fallbackTitle, message: fallbackBody, whatsappText: fallbackBody });
      }

      const response = await generateFreeContent({
        contents: `Write a respectful, warm, factual parent communication based ONLY on these real student records (never invent marks or attendance):\n\n${facts}\n\nProvide:\n1. title: short subject line\n2. message: clean email/portal parent report (5-8 lines)\n3. whatsappText: concise WhatsApp-friendly formatted version with *bold* labels and clear bullet points signed by ${u.name}.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              message: { type: Type.STRING },
              whatsappText: { type: Type.STRING },
            },
            required: ['title', 'message', 'whatsappText'],
          },
        },
      });

      const parsed = parseJsonSafe<any>(response.text, {});
      logAiUsage(u.uid, u.role, 'parent_digest_draft');

      return res.json({
        title: parsed.title || `Weekly Progress Update — ${student.name}`,
        message: parsed.message || facts,
        whatsappText: parsed.whatsappText || parsed.message || facts,
      });
    } catch (err: any) {
      return res.status(500).json({ error: formatGeminiError(err, 'Failed to generate parent digest.') });
    }
  }
);

suiteRouter.post('/parent-alerts', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const {
    studentUid = '',
    alertType = 'weekly_digest',
    title = '',
    message = '',
    whatsappText = '',
  } = req.body || {};

  if (!studentUid || !canAccessStudent(u, String(studentUid))) {
    return res.status(403).json({ error: 'Authorized student is required.' });
  }
  if (u.role === 'teacher' && String(alertType) === 'fee_due') {
    return res.status(403).json({ error: 'Fee due alerts can only be sent by Institution Admins or Founder.' });
  }
  if (!String(title).trim() || !String(message).trim()) {
    return res.status(400).json({ error: 'Alert title and message are required.' });
  }

  const student: any = db
    .prepare("SELECT id, name, institute_id FROM users WHERE id = ? AND role = 'student'")
    .get(String(studentUid));
  if (!student) return res.status(404).json({ error: 'Student not found.' });

  const allowedTypes = new Set(
    u.role === 'teacher'
      ? ['weekly_digest', 'absence', 'homework', 'marks']
      : ['weekly_digest', 'absence', 'homework', 'marks', 'fee_due']
  );
  const safeType = allowedTypes.has(String(alertType)) ? String(alertType) : 'weekly_digest';
  const id = `pal_${crypto.randomBytes(6).toString('hex')}`;
  const now = Date.now();

  db.prepare(
    `INSERT INTO parent_alerts (
      id, institute_id, student_uid, student_name, teacher_uid, teacher_name,
      alert_type, title, message, whatsapp_text, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    u.instituteId || student.institute_id || null,
    student.id,
    student.name,
    u.uid,
    u.name,
    safeType,
    String(title).trim().slice(0, 140),
    String(message).trim().slice(0, 3000),
    String(whatsappText || message).trim().slice(0, 3000),
    now
  );

  createNotification(
    student.id,
    `Parent Update: ${String(title).trim().slice(0, 80)}`,
    String(message).trim().slice(0, 220),
    'announcement'
  );
  writeAuditLog(u.uid, u.role, u.instituteId, 'parent_alert_sent', 'parent_alert', id, `${student.name} (${safeType})`);

  return res.status(201).json({ ok: true, id });
});

// =========================================================================
// TEACHER VISUAL ANALYTICS (Quiz Scores & Participation Over Time)
// =========================================================================
function getAuthorizedClassroomRows(u: NonNullable<AuthedRequest['authUser']>) {
  if (u.role === 'founder') {
    return db
      .prepare('SELECT id, title, subject, institute_id, owner_uid FROM classrooms ORDER BY created_at DESC LIMIT 200')
      .all() as any[];
  }
  if (u.role === 'institute' && u.instituteId) {
    return db
      .prepare('SELECT id, title, subject, institute_id, owner_uid FROM classrooms WHERE institute_id = ? OR owner_uid = ? ORDER BY created_at DESC')
      .all(u.instituteId, u.uid) as any[];
  }
  if (u.instituteId) {
    return db
      .prepare('SELECT id, title, subject, institute_id, owner_uid FROM classrooms WHERE owner_uid = ? OR institute_id = ? ORDER BY created_at DESC')
      .all(u.uid, u.instituteId) as any[];
  }
  return db
    .prepare('SELECT id, title, subject, institute_id, owner_uid FROM classrooms WHERE owner_uid = ? ORDER BY created_at DESC')
    .all(u.uid) as any[];
}

function toIsoDate(ts: number): string {
  const d = new Date(Number(ts) || Date.now());
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function formatShortDateLabel(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const dt = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

suiteRouter.get('/teacher-analytics', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const classroomIdParam = String(req.query.classroomId || 'all').trim();
  const studentUidParam = String(req.query.studentUid || 'all').trim();
  const rawRange = Number(req.query.rangeDays || 30);
  const rangeDays = [14, 30, 90, 365].includes(rawRange) ? rawRange : 30;
  const cutoffTs = Date.now() - rangeDays * 24 * 60 * 60 * 1000;
  const cutoffIso = toIsoDate(cutoffTs);

  const authorizedClassrooms = getAuthorizedClassroomRows(u);
  const classroomMap = new Map<string, { id: string; title: string; subject: string }>();
  for (const c of authorizedClassrooms) {
    classroomMap.set(c.id, { id: c.id, title: c.title, subject: c.subject || 'General' });
  }

  let scopedClassIds: string[];
  if (classroomIdParam && classroomIdParam !== 'all') {
    if (!classroomMap.has(classroomIdParam)) {
      return res.status(404).json({ error: 'Classroom not found.' });
    }
    scopedClassIds = [classroomIdParam];
  } else {
    scopedClassIds = Array.from(classroomMap.keys());
  }

  const authorizedStudents = getAuthorizedStudentList(u);
  const studentNameMap = new Map<string, string>();
  for (const s of authorizedStudents) {
    studentNameMap.set(s.id, s.name);
  }

  type ScoreEvent = {
    date: string;
    ts: number;
    studentKey: string;
    studentUid: string | null;
    studentName: string;
    subject: string;
    kind: 'quiz' | 'exam' | 'homework';
    pct: number;
  };

  const scoreEvents: ScoreEvent[] = [];
  const attendanceRows: {
    date: string;
    ts: number;
    studentKey: string;
    studentUid: string;
    studentName: string;
    status: string;
    durationSeconds: number;
  }[] = [];
  const chatRows: { date: string; studentKey: string; studentUid: string; studentName: string; isQuestion: boolean }[] = [];
  const submissionDates: { date: string; studentKey: string }[] = [];

  if (scopedClassIds.length > 0) {
    const placeholders = scopedClassIds.map(() => '?').join(', ');

    // 1. Live Learning Arena Quiz Submissions
    const arenaRows: any[] = db
      .prepare(
        `SELECT s.student_uid, s.student_name, s.score, s.max_score, s.submitted_at, g.subject, g.classroom_id
         FROM arena_submissions s
         INNER JOIN arena_games g ON g.id = s.game_id
         WHERE g.classroom_id IN (${placeholders}) AND s.submitted_at >= ?
         ORDER BY s.submitted_at ASC`
      )
      .all(...scopedClassIds, cutoffTs);

    for (const r of arenaRows) {
      const max = Number(r.max_score || 0);
      if (max <= 0) continue;
      const pct = Math.max(0, Math.min(100, Math.round((Number(r.score || 0) / max) * 100)));
      const sKey = r.student_uid || `name:${String(r.student_name || '').toLowerCase()}`;
      const sName = r.student_name || studentNameMap.get(r.student_uid) || 'Student';
      if (r.student_uid && !studentNameMap.has(r.student_uid)) studentNameMap.set(r.student_uid, sName);
      scoreEvents.push({
        date: toIsoDate(Number(r.submitted_at)),
        ts: Number(r.submitted_at),
        studentKey: sKey,
        studentUid: r.student_uid || null,
        studentName: sName,
        subject: r.subject || classroomMap.get(r.classroom_id)?.subject || 'General',
        kind: 'quiz',
        pct,
      });
      submissionDates.push({ date: toIsoDate(Number(r.submitted_at)), studentKey: sKey });
    }

    // 2. Exam Submissions
    const examRows: any[] = db
      .prepare(
        `SELECT s.student_uid, s.student_name, s.total_score, s.submitted_at, e.total_marks, e.subject, e.classroom_id
         FROM exam_submissions s
         INNER JOIN exams e ON e.id = s.exam_id
         WHERE e.classroom_id IN (${placeholders}) AND s.submitted_at >= ?
         ORDER BY s.submitted_at ASC`
      )
      .all(...scopedClassIds, cutoffTs);

    for (const r of examRows) {
      const max = Number(r.total_marks || 0);
      if (max <= 0) continue;
      const pct = Math.max(0, Math.min(100, Math.round((Number(r.total_score || 0) / max) * 100)));
      const sKey = r.student_uid || `name:${String(r.student_name || '').toLowerCase()}`;
      const sName = r.student_name || studentNameMap.get(r.student_uid) || 'Student';
      if (r.student_uid && !studentNameMap.has(r.student_uid)) studentNameMap.set(r.student_uid, sName);
      scoreEvents.push({
        date: toIsoDate(Number(r.submitted_at)),
        ts: Number(r.submitted_at),
        studentKey: sKey,
        studentUid: r.student_uid || null,
        studentName: sName,
        subject: r.subject || classroomMap.get(r.classroom_id)?.subject || 'General',
        kind: 'exam',
        pct,
      });
      submissionDates.push({ date: toIsoDate(Number(r.submitted_at)), studentKey: sKey });
    }

    // 3. Homework Submissions (scores + participation submissions)
    const hwRows: any[] = db
      .prepare(
        `SELECT s.student_uid, s.student_name, s.marks, s.submitted_at, s.graded_at, h.max_marks, h.classroom_id
         FROM homework_submissions s
         INNER JOIN homework h ON h.id = s.homework_id
         WHERE h.classroom_id IN (${placeholders}) AND s.submitted_at >= ?
         ORDER BY s.submitted_at ASC`
      )
      .all(...scopedClassIds, cutoffTs);

    for (const r of hwRows) {
      const sKey = r.student_uid || `name:${String(r.student_name || '').toLowerCase()}`;
      const sName = r.student_name || studentNameMap.get(r.student_uid) || 'Student';
      if (r.student_uid && !studentNameMap.has(r.student_uid)) studentNameMap.set(r.student_uid, sName);
      const subDate = toIsoDate(Number(r.submitted_at));
      submissionDates.push({ date: subDate, studentKey: sKey });

      if (r.marks !== null && r.marks !== undefined) {
        const max = Number(r.max_marks || 100);
        if (max > 0) {
          const ts = Number(r.graded_at || r.submitted_at);
          scoreEvents.push({
            date: toIsoDate(ts),
            ts,
            studentKey: sKey,
            studentUid: r.student_uid || null,
            studentName: sName,
            subject: classroomMap.get(r.classroom_id)?.subject || 'General',
            kind: 'homework',
            pct: Math.max(0, Math.min(100, Math.round((Number(r.marks) / max) * 100))),
          });
        }
      }
    }

    // 4. Attendance Records (student participation)
    const attRows: any[] = db
      .prepare(
        `SELECT session_date, joined_at, participant_uid, participant_name, status, duration_seconds
         FROM attendance_records
         WHERE classroom_id IN (${placeholders}) AND role = 'student' AND (joined_at >= ? OR session_date >= ?)
         ORDER BY joined_at ASC`
      )
      .all(...scopedClassIds, cutoffTs, cutoffIso);

    for (const r of attRows) {
      const dt = r.session_date && /^\d{4}-\d{2}-\d{2}$/.test(r.session_date)
        ? r.session_date
        : toIsoDate(Number(r.joined_at));
      const sName = r.participant_name || studentNameMap.get(r.participant_uid) || 'Student';
      if (r.participant_uid && !studentNameMap.has(r.participant_uid)) studentNameMap.set(r.participant_uid, sName);
      attendanceRows.push({
        date: dt,
        ts: Number(r.joined_at || Date.now()),
        studentKey: r.participant_uid,
        studentUid: r.participant_uid,
        studentName: sName,
        status: String(r.status || 'present'),
        durationSeconds: Number(r.duration_seconds || 0),
      });
    }

    // 5. Classroom Chat Messages & Anonymous Doubts (participation)
    const msgs: any[] = db
      .prepare(
        `SELECT sender_uid, sender_name, is_question, created_at
         FROM chat_messages
         WHERE classroom_id IN (${placeholders}) AND role = 'student' AND created_at >= ?
         ORDER BY created_at ASC`
      )
      .all(...scopedClassIds, cutoffTs);

    for (const m of msgs) {
      const sName = m.sender_name || studentNameMap.get(m.sender_uid) || 'Student';
      if (m.sender_uid && !studentNameMap.has(m.sender_uid)) studentNameMap.set(m.sender_uid, sName);
      chatRows.push({
        date: toIsoDate(Number(m.created_at)),
        studentKey: m.sender_uid,
        studentUid: m.sender_uid,
        studentName: sName,
        isQuestion: Boolean(m.is_question),
      });
    }

    const doubts: any[] = db
      .prepare(
        `SELECT student_uid, created_at
         FROM anonymous_doubts
         WHERE classroom_id IN (${placeholders}) AND created_at >= ?
         ORDER BY created_at ASC`
      )
      .all(...scopedClassIds, cutoffTs);

    for (const d of doubts) {
      const sName = studentNameMap.get(d.student_uid) || 'Student';
      chatRows.push({
        date: toIsoDate(Number(d.created_at)),
        studentKey: d.student_uid,
        studentUid: d.student_uid,
        studentName: sName,
        isQuestion: true,
      });
    }
  }

  // 6. Graded Answer Sheets & Quick Quiz Logs (can belong to classroom OR teacher directly)
  const sheetRows: any[] =
    classroomIdParam && classroomIdParam !== 'all'
      ? db
          .prepare(
            `SELECT student_uid, student_name, subject, sheet_type, total_marks, awarded_marks, created_at, classroom_id
             FROM graded_sheets
             WHERE classroom_id = ? AND created_at >= ?
             ORDER BY created_at ASC`
          )
          .all(classroomIdParam, cutoffTs)
      : u.role === 'founder'
        ? db
            .prepare(
              `SELECT student_uid, student_name, subject, sheet_type, total_marks, awarded_marks, created_at, classroom_id
               FROM graded_sheets
               WHERE created_at >= ?
               ORDER BY created_at ASC`
            )
            .all(cutoffTs)
        : u.instituteId
          ? db
              .prepare(
                `SELECT student_uid, student_name, subject, sheet_type, total_marks, awarded_marks, created_at, classroom_id
                 FROM graded_sheets
                 WHERE (teacher_uid = ? OR institute_id = ?) AND created_at >= ?
                 ORDER BY created_at ASC`
              )
              .all(u.uid, u.instituteId, cutoffTs)
          : db
              .prepare(
                `SELECT student_uid, student_name, subject, sheet_type, total_marks, awarded_marks, created_at, classroom_id
                 FROM graded_sheets
                 WHERE teacher_uid = ? AND created_at >= ?
                 ORDER BY created_at ASC`
              )
              .all(u.uid, cutoffTs);

  for (const r of sheetRows) {
    const max = Number(r.total_marks || 0);
    if (max <= 0) continue;
    const pct = Math.max(0, Math.min(100, Math.round((Number(r.awarded_marks || 0) / max) * 100)));
    const sKey = r.student_uid || `name:${String(r.student_name || '').trim().toLowerCase()}`;
    const sName = r.student_name || (r.student_uid ? studentNameMap.get(r.student_uid) : '') || 'Student';
    if (r.student_uid && !studentNameMap.has(r.student_uid)) studentNameMap.set(r.student_uid, sName);
    scoreEvents.push({
      date: toIsoDate(Number(r.created_at)),
      ts: Number(r.created_at),
      studentKey: sKey,
      studentUid: r.student_uid || null,
      studentName: sName,
      subject: r.subject || (r.classroom_id ? classroomMap.get(r.classroom_id)?.subject : '') || 'General',
      kind: r.sheet_type === 'omr' ? 'quiz' : 'exam',
      pct,
    });
    submissionDates.push({ date: toIsoDate(Number(r.created_at)), studentKey: sKey });
  }

  // Build full student roster (before optional student filter) for student dropdown + student progress table
  const studentAgg = new Map<
    string,
    {
      uid: string;
      name: string;
      scores: { ts: number; pct: number }[];
      sessionsTotal: number;
      sessionsPresent: number;
      chatMessages: number;
    }
  >();

  const ensureStudent = (key: string, name: string) => {
    let entry = studentAgg.get(key);
    if (!entry) {
      entry = { uid: key, name: name || 'Student', scores: [], sessionsTotal: 0, sessionsPresent: 0, chatMessages: 0 };
      studentAgg.set(key, entry);
    } else if (entry.name === 'Student' && name) {
      entry.name = name;
    }
    return entry;
  };

  for (const s of authorizedStudents) {
    ensureStudent(s.id, s.name);
  }
  for (const ev of scoreEvents) {
    ensureStudent(ev.studentKey, ev.studentName).scores.push({ ts: ev.ts, pct: ev.pct });
  }
  for (const a of attendanceRows) {
    const st = ensureStudent(a.studentKey, a.studentName);
    st.sessionsTotal += 1;
    if (a.status === 'present' || a.status === 'late') st.sessionsPresent += 1;
  }
  for (const c of chatRows) {
    ensureStudent(c.studentKey, c.studentName).chatMessages += 1;
  }

  const studentProgress = Array.from(studentAgg.values())
    .filter((s) => s.scores.length > 0 || s.sessionsTotal > 0 || s.chatMessages > 0)
    .map((s) => {
      const sorted = [...s.scores].sort((a, b) => a.ts - b.ts);
      const avgScorePct =
        sorted.length > 0 ? Math.round(sorted.reduce((sum, x) => sum + x.pct, 0) / sorted.length) : null;
      let trendDeltaPct: number | null = null;
      if (sorted.length >= 2) {
        const mid = Math.floor(sorted.length / 2);
        const firstAvg = sorted.slice(0, mid).reduce((sum, x) => sum + x.pct, 0) / mid;
        const secondAvg = sorted.slice(mid).reduce((sum, x) => sum + x.pct, 0) / (sorted.length - mid);
        trendDeltaPct = Math.round(secondAvg - firstAvg);
      }
      const attendancePct =
        s.sessionsTotal > 0 ? Math.round((s.sessionsPresent / s.sessionsTotal) * 100) : null;
      return {
        uid: s.uid,
        name: s.name,
        avgScorePct,
        assessments: sorted.length,
        attendancePct,
        sessionsAttended: s.sessionsPresent,
        sessionsTotal: s.sessionsTotal,
        chatMessages: s.chatMessages,
        trendDeltaPct,
      };
    })
    .sort((a, b) => (b.avgScorePct ?? -1) - (a.avgScorePct ?? -1) || b.sessionsAttended - a.sessionsAttended);

  const studentsList = Array.from(studentAgg.values())
    .map((s) => ({ uid: s.uid, name: s.name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Apply optional student filter to chart datasets
  const matchesStudent = (key: string) => !studentUidParam || studentUidParam === 'all' || key === studentUidParam;
  const filteredScores = scoreEvents.filter((e) => matchesStudent(e.studentKey)).sort((a, b) => a.ts - b.ts);
  const filteredAttendance = attendanceRows.filter((a) => matchesStudent(a.studentKey));
  const filteredChats = chatRows.filter((c) => matchesStudent(c.studentKey));
  const filteredSubmissions = submissionDates.filter((s) => matchesStudent(s.studentKey));

  // Aggregate Score Trend by Date
  const scoreByDate = new Map<
    string,
    { all: number[]; quiz: number[]; exam: number[]; homework: number[] }
  >();
  for (const ev of filteredScores) {
    let bucket = scoreByDate.get(ev.date);
    if (!bucket) {
      bucket = { all: [], quiz: [], exam: [], homework: [] };
      scoreByDate.set(ev.date, bucket);
    }
    bucket.all.push(ev.pct);
    bucket[ev.kind].push(ev.pct);
  }

  const avgOf = (arr: number[]) =>
    arr.length > 0 ? Math.round(arr.reduce((sum, v) => sum + v, 0) / arr.length) : null;

  const scoreTrend = Array.from(scoreByDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, b]) => ({
      date,
      label: formatShortDateLabel(date),
      avgScorePct: avgOf(b.all) ?? 0,
      quizPct: avgOf(b.quiz),
      examPct: avgOf(b.exam),
      homeworkPct: avgOf(b.homework),
      assessmentCount: b.all.length,
    }));

  // Aggregate Participation Trend by Date
  const partByDate = new Map<
    string,
    { present: number; total: number; durationSum: number; chatCount: number; submissionCount: number }
  >();
  const ensurePartDate = (date: string) => {
    let b = partByDate.get(date);
    if (!b) {
      b = { present: 0, total: 0, durationSum: 0, chatCount: 0, submissionCount: 0 };
      partByDate.set(date, b);
    }
    return b;
  };

  for (const a of filteredAttendance) {
    const b = ensurePartDate(a.date);
    b.total += 1;
    if (a.status === 'present' || a.status === 'late') b.present += 1;
    b.durationSum += a.durationSeconds;
  }
  for (const c of filteredChats) {
    ensurePartDate(c.date).chatCount += 1;
  }
  for (const s of filteredSubmissions) {
    ensurePartDate(s.date).submissionCount += 1;
  }

  const participationTrend = Array.from(partByDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, b]) => ({
      date,
      label: formatShortDateLabel(date),
      attendancePct: b.total > 0 ? Math.round((b.present / b.total) * 100) : null,
      presentCount: b.present,
      totalSessions: b.total,
      chatMessages: b.chatCount,
      submissions: b.submissionCount,
      avgMinutes: b.total > 0 ? Math.round(b.durationSum / b.total / 60) : 0,
    }));

  // Subject Breakdown
  const subjectMap = new Map<string, number[]>();
  for (const ev of filteredScores) {
    const key = ev.subject || 'General';
    if (!subjectMap.has(key)) subjectMap.set(key, []);
    subjectMap.get(key)!.push(ev.pct);
  }
  const subjectBreakdown = Array.from(subjectMap.entries())
    .map(([subject, vals]) => ({
      subject,
      avgScorePct: Math.round(vals.reduce((s, v) => s + v, 0) / vals.length),
      assessments: vals.length,
    }))
    .sort((a, b) => b.avgScorePct - a.avgScorePct)
    .slice(0, 8);

  // Score Distribution Bands
  const bands = [
    { band: '90–100%', min: 90, max: 100, count: 0, tone: '#059669' },
    { band: '75–89%', min: 75, max: 89, count: 0, tone: '#2563EB' },
    { band: '60–74%', min: 60, max: 74, count: 0, tone: '#D97706' },
    { band: 'Below 60%', min: 0, max: 59, count: 0, tone: '#DC2626' },
  ];
  for (const ev of filteredScores) {
    const match = bands.find((b) => ev.pct >= b.min && ev.pct <= b.max);
    if (match) match.count += 1;
  }

  // Summary KPIs
  const avgQuizScorePct = avgOf(filteredScores.map((e) => e.pct));
  let scoreDeltaPct: number | null = null;
  if (filteredScores.length >= 2) {
    const mid = Math.floor(filteredScores.length / 2);
    const first = filteredScores.slice(0, mid).reduce((s, x) => s + x.pct, 0) / mid;
    const second = filteredScores.slice(mid).reduce((s, x) => s + x.pct, 0) / (filteredScores.length - mid);
    scoreDeltaPct = Math.round(second - first);
  }
  const totalPresent = filteredAttendance.filter((a) => a.status === 'present' || a.status === 'late').length;
  const participationRatePct =
    filteredAttendance.length > 0 ? Math.round((totalPresent / filteredAttendance.length) * 100) : null;

  const activeStudentKeys = new Set<string>([
    ...filteredScores.map((e) => e.studentKey),
    ...filteredAttendance.map((a) => a.studentKey),
    ...filteredChats.map((c) => c.studentKey),
  ]);

  return res.json({
    rangeDays,
    summary: {
      avgQuizScorePct,
      scoreDeltaPct,
      participationRatePct,
      totalAssessmentsGraded: filteredScores.length,
      totalParticipationEvents: filteredAttendance.length + filteredChats.length + filteredSubmissions.length,
      activeStudentsCount: activeStudentKeys.size,
    },
    scoreTrend,
    participationTrend,
    subjectBreakdown,
    scoreDistribution: bands.map(({ band, count, tone }) => ({ band, count, tone })),
    studentProgress,
    students: studentsList,
  });
});

// Log an in-class quiz or participation assessment directly into graded_sheets
suiteRouter.post(
  '/teacher-analytics/log-quiz',
  requireRole('teacher', 'institute', 'founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const {
      classroomId = null,
      studentUid = null,
      studentName = '',
      quizTitle = '',
      subject = 'General',
      awardedMarks,
      totalMarks = 100,
      date = '',
    } = req.body || {};

    const cleanTitle = String(quizTitle || '').trim().slice(0, 140);
    const cleanSubject = String(subject || 'General').trim().slice(0, 80);
    const maxM = Math.max(1, Math.min(1000, Number(totalMarks) || 100));
    const earnedM = Math.max(0, Math.min(maxM, Number(awardedMarks)));

    if (!cleanTitle || Number.isNaN(earnedM)) {
      return res.status(400).json({ error: 'Quiz title and valid numeric score are required.' });
    }

    let resolvedUid: string | null = studentUid ? String(studentUid).trim() : null;
    let resolvedName = String(studentName || '').trim().slice(0, 120);

    if (resolvedUid) {
      if (!canAccessStudent(u, resolvedUid)) {
        return res.status(403).json({ error: 'Student not found in your authorized roster.' });
      }
      const st: any = db.prepare('SELECT id, name FROM users WHERE id = ?').get(resolvedUid);
      if (st) resolvedName = st.name;
    }

    if (!resolvedName) {
      return res.status(400).json({ error: 'Student name is required.' });
    }

    let safeClassId: string | null = null;
    if (classroomId) {
      const authClasses = getAuthorizedClassroomRows(u);
      if (!authClasses.some((c) => c.id === String(classroomId))) {
        return res.status(404).json({ error: 'Classroom not found.' });
      }
      safeClassId = String(classroomId);
    }

    let createdAt = Date.now();
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      const parsed = Date.parse(`${date}T12:00:00Z`);
      if (Number.isFinite(parsed)) createdAt = parsed;
    }

    const id = `grd_${crypto.randomBytes(6).toString('hex')}`;
    db.prepare(
      `INSERT INTO graded_sheets (
        id, institute_id, classroom_id, teacher_uid, student_uid, student_name,
        exam_title, subject, sheet_type, total_marks, awarded_marks,
        extracted_answers_json, feedback, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'omr', ?, ?, '[]', 'Logged via Teacher Analytics', 'published', ?)`
    ).run(
      id,
      u.instituteId || null,
      safeClassId,
      u.uid,
      resolvedUid,
      resolvedName,
      cleanTitle,
      cleanSubject,
      maxM,
      earnedM,
      createdAt
    );

    writeAuditLog(
      u.uid,
      u.role,
      u.instituteId,
      'quiz_score_logged',
      'graded_sheet',
      id,
      `${resolvedName}: ${earnedM}/${maxM} (${cleanTitle})`
    );

    return res.status(201).json({ ok: true, id });
  }
);

export { suiteRouter };
