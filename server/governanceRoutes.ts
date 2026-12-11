import { Router } from 'express';
import crypto from 'crypto';
import { db, createNotification, invalidateUserIdCards, writeAuditLog } from './database';
import { hashPassword, requireRole, type AuthedRequest } from './auth';

export const governanceRouter = Router();

const MAX_FEE_ADMINS_PER_INSTITUTE = 5;

function getFounderUserId(): string | null {
  const row: any = db.prepare("SELECT id FROM users WHERE role = 'founder' LIMIT 1").get();
  return row?.id || null;
}

function getInstituteAdminUserId(instituteId: string | null | undefined): string | null {
  if (!instituteId) return null;
  const row: any = db.prepare('SELECT admin_user_id FROM institutes WHERE id = ?').get(instituteId);
  return row?.admin_user_id || null;
}

function serializeFeeAdmin(row: any) {
  return {
    id: row.id,
    instituteId: row.institute_id,
    name: row.name,
    email: row.email,
    status: row.status as 'active' | 'suspended',
    createdBy: row.created_by,
    createdAt: Number(row.created_at),
  };
}

function serializeConductReport(row: any) {
  return {
    id: row.id,
    reporterUid: row.reporter_uid,
    reporterName: row.reporter_name,
    reporterRole: row.reporter_role,
    targetType: row.target_type as 'teacher' | 'institute',
    targetId: row.target_id,
    targetName: row.target_name,
    instituteId: row.institute_id || null,
    classroomId: row.classroom_id || null,
    category: row.category,
    severity: row.severity,
    description: row.description,
    status: row.status,
    resolutionNotes: row.resolution_notes || '',
    reviewedByUid: row.reviewed_by_uid || null,
    reviewedByName: row.reviewed_by_name || '',
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function serializeParentWarning(row: any) {
  return {
    id: row.id,
    studentUid: row.student_uid,
    studentName: row.student_name,
    instituteId: row.institute_id || null,
    daysUnchecked: Number(row.days_unchecked || 0),
    warningMessage: row.warning_message,
    status: row.status as 'warned' | 'acknowledged' | 'student_suspended',
    createdAt: Number(row.created_at),
    resolvedAt: row.resolved_at ? Number(row.resolved_at) : null,
  };
}

// =========================================================================
// 1. INSTITUTE FEE-COLLECTOR ADMINS (MAX 5 PER INSTITUTE — FEES ONLY!)
// =========================================================================
governanceRouter.get('/fee-admins', requireRole('institute', 'founder'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const requestedInstId =
    u.role === 'founder' ? String(req.query.instituteId || '').trim() : u.instituteId || '';

  if (u.role === 'institute' && !requestedInstId) {
    return res.status(400).json({ error: 'No approved institution linked to this account.' });
  }

  const rows: any[] = requestedInstId
    ? (db
        .prepare('SELECT * FROM institute_fee_admins WHERE institute_id = ? ORDER BY created_at DESC')
        .all(requestedInstId) as any[])
    : (db
        .prepare('SELECT * FROM institute_fee_admins ORDER BY created_at DESC LIMIT 200')
        .all() as any[]);

  return res.json({
    feeAdmins: rows.map(serializeFeeAdmin),
    maxAllowed: MAX_FEE_ADMINS_PER_INSTITUTE,
    remainingSlots: requestedInstId
      ? Math.max(0, MAX_FEE_ADMINS_PER_INSTITUTE - rows.length)
      : MAX_FEE_ADMINS_PER_INSTITUTE,
  });
});

governanceRouter.post('/fee-admins', requireRole('institute'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const instituteId = u.instituteId;
  if (!instituteId) {
    return res.status(400).json({ error: 'No approved institution linked to this account.' });
  }

  const { name, email, password } = req.body || {};
  const cleanName = String(name || '').trim().slice(0, 120);
  const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 254);
  const cleanPass = String(password || '');

  if (!cleanName || !cleanEmail.includes('@') || cleanPass.length < 6) {
    return res.status(400).json({
      error: 'Valid name, email address, and password (at least 6 characters) are required.',
    });
  }

  const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  const existingFeeAdmin = db
    .prepare('SELECT id FROM institute_fee_admins WHERE email = ?')
    .get(cleanEmail);
  if (existingUser || existingFeeAdmin) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const createTx = db.transaction(() => {
    const countRow: any = db
      .prepare('SELECT COUNT(*) AS cnt FROM institute_fee_admins WHERE institute_id = ?')
      .get(instituteId);
    const currentCount = Number(countRow?.cnt || 0);
    if (currentCount >= MAX_FEE_ADMINS_PER_INSTITUTE) {
      throw new Error('MAX_LIMIT_REACHED');
    }

    const id = `feeadm_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    db.prepare(
      `INSERT INTO institute_fee_admins (id, institute_id, name, email, password_hash, status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`
    ).run(id, instituteId, cleanName, cleanEmail, hashPassword(cleanPass), u.uid, now);

    writeAuditLog(
      u.uid,
      u.role,
      instituteId,
      'fee_admin_created',
      'institute_fee_admin',
      id,
      `Created fee-only admin ${cleanName} (${cleanEmail})`
    );

    return db.prepare('SELECT * FROM institute_fee_admins WHERE id = ?').get(id);
  });

  try {
    const created = createTx();
    return res.status(201).json({ feeAdmin: serializeFeeAdmin(created) });
  } catch (err: any) {
    if (err?.message === 'MAX_LIMIT_REACHED') {
      return res.status(400).json({
        error: `Maximum limit reached: each institution can create up to ${MAX_FEE_ADMINS_PER_INSTITUTE} Fee Admins only.`,
      });
    }
    if (String(err?.message || '').includes('UNIQUE')) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    return res.status(500).json({ error: 'Unable to create Fee Admin.' });
  }
});

governanceRouter.patch('/fee-admins/:id', requireRole('institute', 'founder'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const id = String(req.params.id);
  const row: any = db.prepare('SELECT * FROM institute_fee_admins WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Fee Admin not found.' });

  if (u.role === 'institute' && row.institute_id !== u.instituteId) {
    return res.status(403).json({ error: 'Not authorized to manage Fee Admins of another institution.' });
  }

  const { status, password } = req.body || {};
  if (status && ['active', 'suspended'].includes(status)) {
    db.prepare('UPDATE institute_fee_admins SET status = ? WHERE id = ?').run(status, id);
    writeAuditLog(
      u.uid,
      u.role,
      row.institute_id,
      `fee_admin_${status}`,
      'institute_fee_admin',
      id,
      `${row.name} (${row.email}) set to ${status}`
    );
  }
  if (typeof password === 'string' && password.length >= 6) {
    db.prepare('UPDATE institute_fee_admins SET password_hash = ? WHERE id = ?').run(
      hashPassword(password),
      id
    );
  }

  const updated = db.prepare('SELECT * FROM institute_fee_admins WHERE id = ?').get(id);
  return res.json({ feeAdmin: serializeFeeAdmin(updated) });
});

governanceRouter.delete('/fee-admins/:id', requireRole('institute', 'founder'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const id = String(req.params.id);
  const row: any = db.prepare('SELECT * FROM institute_fee_admins WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Fee Admin not found.' });

  if (u.role === 'institute' && row.institute_id !== u.instituteId) {
    return res.status(403).json({ error: 'Not authorized to remove Fee Admins of another institution.' });
  }

  db.prepare('DELETE FROM institute_fee_admins WHERE id = ?').run(id);
  writeAuditLog(
    u.uid,
    u.role,
    row.institute_id,
    'fee_admin_deleted',
    'institute_fee_admin',
    id,
    `Removed fee-only admin ${row.name} (${row.email})`
  );
  return res.json({ ok: true });
});

// =========================================================================
// 2. CONDUCT REPORTING (STUDENTS/PARENTS -> ADMIN & FOUNDER -> SUSPENSIONS)
// =========================================================================
governanceRouter.get('/report-targets', requireRole('student', 'parent'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const studentUid = u.role === 'parent' ? u.studentUid : u.uid;
  if (!studentUid) return res.json({ teachers: [], institutes: [] });

  const student: any = db
    .prepare('SELECT id, institute_id FROM users WHERE id = ?')
    .get(studentUid);
  const instId = student?.institute_id || null;

  // Teachers from student's enrolled classrooms OR same institution
  const teacherRows: any[] = db
    .prepare(
      `SELECT DISTINCT t.id, t.name, t.email, t.institute_id, t.status
       FROM users t
       LEFT JOIN classrooms c ON c.owner_uid = t.id
       LEFT JOIN classroom_enrollments ce ON ce.classroom_id = c.id
       WHERE t.role = 'teacher'
         AND (ce.student_uid = ? OR (? IS NOT NULL AND t.institute_id = ?))
       ORDER BY t.name ASC`
    )
    .all(studentUid, instId, instId) as any[];

  // Fallback ONLY for independent students not affiliated with an institution and not yet enrolled in any class
  const finalTeachers =
    teacherRows.length > 0 || instId
      ? teacherRows
      : (db
          .prepare("SELECT id, name, email, institute_id, status FROM users WHERE role = 'teacher' AND institute_id IS NULL AND status = 'active' ORDER BY name ASC LIMIT 50")
          .all() as any[]);

  const instituteRows: any[] = instId
    ? (db.prepare('SELECT id, name, status, COALESCE(is_suspended, 0) AS is_suspended FROM institutes WHERE id = ?').all(instId) as any[])
    : [];

  return res.json({
    teachers: finalTeachers.map((t) => ({
      id: t.id,
      name: t.name,
      instituteId: t.institute_id || null,
      status: t.status,
    })),
    institutes: instituteRows.map((i) => ({
      id: i.id,
      name: i.name,
      status: Number(i.is_suspended) === 1 ? 'suspended' : i.status,
    })),
  });
});

governanceRouter.post('/conduct-reports', requireRole('student', 'parent'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const {
    targetType,
    targetId,
    classroomId = '',
    category = 'poor_teaching',
    severity = 'medium',
    description = '',
  } = req.body || {};

  if (!['teacher', 'institute'].includes(targetType)) {
    return res.status(400).json({ error: 'Target must be either a teacher or an institution.' });
  }
  const cleanTargetId = String(targetId || '').trim();
  const cleanDesc = String(description || '').trim().slice(0, 2000);
  if (!cleanTargetId || cleanDesc.length < 10) {
    return res.status(400).json({
      error: 'Please select who you are reporting and describe the issue in at least 10 characters.',
    });
  }

  const allowedCategories = [
    'poor_teaching',
    'missed_classes',
    'abnormal_behavior',
    'student_mistreatment',
    'other',
  ];
  const safeCategory = allowedCategories.includes(category) ? category : 'other';
  const safeSeverity = ['low', 'medium', 'high', 'critical'].includes(severity) ? severity : 'medium';

  let targetName = '';
  let resolvedInstituteId: string | null = null;

  if (targetType === 'teacher') {
    const teacher: any = db
      .prepare("SELECT id, name, institute_id FROM users WHERE id = ? AND role = 'teacher'")
      .get(cleanTargetId);
    if (!teacher) return res.status(404).json({ error: 'Selected teacher was not found.' });
    targetName = teacher.name;
    resolvedInstituteId = teacher.institute_id || null;
  } else {
    const inst: any = db.prepare('SELECT id, name FROM institutes WHERE id = ?').get(cleanTargetId);
    if (!inst) return res.status(404).json({ error: 'Selected institution was not found.' });
    targetName = inst.name;
    resolvedInstituteId = inst.id;
  }

  const id = `crep_${crypto.randomBytes(6).toString('hex')}`;
  const now = Date.now();
  db.prepare(
    `INSERT INTO conduct_reports (
      id, reporter_uid, reporter_name, reporter_role, target_type, target_id, target_name,
      institute_id, classroom_id, category, severity, description, status, resolution_notes,
      reviewed_by_uid, reviewed_by_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', '', NULL, '', ?, ?)`
  ).run(
    id,
    u.uid,
    u.name,
    u.role,
    targetType,
    cleanTargetId,
    targetName,
    resolvedInstituteId,
    classroomId ? String(classroomId).slice(0, 80) : null,
    safeCategory,
    safeSeverity,
    cleanDesc,
    now,
    now
  );

  // Notify Founder ALWAYS
  const founderId = getFounderUserId();
  if (founderId) {
    createNotification(
      founderId,
      `Conduct Report (${safeSeverity.toUpperCase()}): ${targetName}`,
      `${u.name} (${u.role}) reported ${targetType} "${targetName}" for ${safeCategory.replace(/_/g, ' ')}. Review in Conduct & Suspensions.`,
      'announcement'
    );
  }

  // Notify Institute Admin when a teacher at their institute is reported
  if (targetType === 'teacher' && resolvedInstituteId) {
    const instAdminUid = getInstituteAdminUserId(resolvedInstituteId);
    if (instAdminUid) {
      createNotification(
        instAdminUid,
        `Student Conduct Report Against Teacher: ${targetName}`,
        `${u.name} reported ${targetName} for ${safeCategory.replace(/_/g, ' ')}. Review and take action if teaching standards were violated.`,
        'announcement'
      );
    }
  }

  writeAuditLog(
    u.uid,
    u.role,
    resolvedInstituteId,
    'conduct_report_filed',
    'conduct_report',
    id,
    `Reported ${targetType} ${targetName} (${safeCategory})`
  );

  const created = db.prepare('SELECT * FROM conduct_reports WHERE id = ?').get(id);
  return res.status(201).json({ report: serializeConductReport(created) });
});

governanceRouter.get(
  '/conduct-reports',
  requireRole('student', 'parent', 'institute', 'founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    let rows: any[] = [];
    if (u.role === 'founder') {
      rows = db
        .prepare('SELECT * FROM conduct_reports ORDER BY created_at DESC LIMIT 200')
        .all() as any[];
    } else if (u.role === 'institute' && u.instituteId) {
      rows = db
        .prepare(
          "SELECT * FROM conduct_reports WHERE institute_id = ? AND target_type = 'teacher' ORDER BY created_at DESC LIMIT 150"
        )
        .all(u.instituteId) as any[];
    } else {
      rows = db
        .prepare('SELECT * FROM conduct_reports WHERE reporter_uid = ? ORDER BY created_at DESC LIMIT 100')
        .all(u.uid) as any[];
    }
    return res.json({ reports: rows.map(serializeConductReport) });
  }
);

governanceRouter.patch(
  '/conduct-reports/:id/action',
  requireRole('institute', 'founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const id = String(req.params.id);
    const report: any = db.prepare('SELECT * FROM conduct_reports WHERE id = ?').get(id);
    if (!report) return res.status(404).json({ error: 'Conduct report not found.' });

    if (u.role === 'institute') {
      if (report.target_type !== 'teacher' || report.institute_id !== u.instituteId) {
        return res.status(403).json({
          error: 'Institutions can only moderate reports for teachers belonging to their own institution.',
        });
      }
    }

    const { action, resolutionNotes = '' } = req.body || {};
    const cleanNotes = String(resolutionNotes || '').trim().slice(0, 1000);
    const now = Date.now();

    if (!['under_review', 'suspend_target', 'resolved', 'dismissed'].includes(action)) {
      return res.status(400).json({ error: 'Invalid moderation action.' });
    }

    let nextStatus = action === 'suspend_target' ? 'suspended_target' : action;
    const reasonText =
      cleanNotes ||
      `Suspended following verified student conduct report (${String(report.category).replace(/_/g, ' ')}).`;

    if (action === 'suspend_target') {
      if (report.target_type === 'teacher') {
        db.prepare("UPDATE users SET status = 'suspended', suspension_reason = ? WHERE id = ?").run(
          reasonText,
          report.target_id
        );
        invalidateUserIdCards(report.target_id, `Teacher suspended: ${reasonText}`);
        createNotification(
          report.target_id,
          'Account Suspended — Conduct Violation',
          `Your Teacher account has been suspended by ${u.name}: ${reasonText}`,
          'announcement'
        );
      } else if (report.target_type === 'institute') {
        if (u.role !== 'founder') {
          return res.status(403).json({ error: 'Only the Founder can suspend an institution.' });
        }
        db.prepare('UPDATE institutes SET is_suspended = 1, suspension_reason = ? WHERE id = ?').run(
          reasonText,
          report.target_id
        );
        const instAdminUid = getInstituteAdminUserId(report.target_id);
        if (instAdminUid) {
          db.prepare("UPDATE users SET status = 'suspended', suspension_reason = ? WHERE id = ?").run(
            reasonText,
            instAdminUid
          );
          createNotification(
            instAdminUid,
            'Institution Suspended — Policy Violation',
            `Your Institution "${report.target_name}" has been suspended by the Founder: ${reasonText}`,
            'announcement'
          );
        }
      }
    }

    db.prepare(
      `UPDATE conduct_reports
       SET status = ?, resolution_notes = ?, reviewed_by_uid = ?, reviewed_by_name = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextStatus, cleanNotes || reasonText, u.uid, u.name, now, id);

    // Notify reporter of the outcome
    if (report.reporter_uid) {
      createNotification(
        report.reporter_uid,
        `Conduct Report Update: ${report.target_name}`,
        action === 'suspend_target'
          ? `Action taken: ${report.target_name} has been suspended after reviewing your report.`
          : `Your report regarding ${report.target_name} is now marked "${nextStatus.replace(/_/g, ' ')}".`,
        'announcement'
      );
    }

    writeAuditLog(
      u.uid,
      u.role,
      report.institute_id || null,
      `conduct_report_${action}`,
      'conduct_report',
      id,
      `${report.target_type} ${report.target_name}: ${reasonText}`
    );

    const updated = db.prepare('SELECT * FROM conduct_reports WHERE id = ?').get(id);
    return res.json({ report: serializeConductReport(updated) });
  }
);

governanceRouter.post('/unsuspend', requireRole('founder', 'institute'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  const { targetType, targetId } = req.body || {};
  const cleanId = String(targetId || '').trim();
  if (!cleanId) return res.status(400).json({ error: 'targetId is required.' });

  if (targetType === 'institute') {
    if (u.role !== 'founder') {
      return res.status(403).json({ error: 'Only the Founder can restore a suspended institution.' });
    }
    const inst: any = db.prepare('SELECT * FROM institutes WHERE id = ?').get(cleanId);
    if (!inst) return res.status(404).json({ error: 'Institution not found.' });
    db.prepare("UPDATE institutes SET is_suspended = 0, suspension_reason = '' WHERE id = ?").run(cleanId);
    if (inst.admin_user_id) {
      db.prepare("UPDATE users SET status = 'active', suspension_reason = '' WHERE id = ?").run(
        inst.admin_user_id
      );
    }
    writeAuditLog(u.uid, u.role, cleanId, 'institute_unsuspended', 'institute', cleanId, inst.name);
    return res.json({ ok: true });
  }

  const targetUser: any = db.prepare('SELECT * FROM users WHERE id = ?').get(cleanId);
  if (!targetUser) return res.status(404).json({ error: 'User not found.' });
  if (u.role === 'institute' && targetUser.institute_id !== u.instituteId) {
    return res.status(403).json({ error: 'Not authorized to restore users outside your institution.' });
  }

  db.prepare("UPDATE users SET status = 'active', suspension_reason = '' WHERE id = ?").run(cleanId);
  createNotification(
    cleanId,
    'Account Reactivated',
    `Your account has been reactivated by ${u.name}. You may now sign in again.`,
    'announcement'
  );
  writeAuditLog(u.uid, u.role, targetUser.institute_id || null, 'user_unsuspended', 'user', cleanId, targetUser.name);
  return res.json({ ok: true });
});

// =========================================================================
// 3. PARENT REPORT REVIEW TRACKING & UNCHECKED-REPORT SUSPENSION WARNINGS
// =========================================================================
governanceRouter.post(
  '/parent-report/acknowledge',
  requireRole('parent'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const studentUid = u.studentUid;
    if (!studentUid) {
      return res.status(403).json({ error: 'Parent session is not linked to a student.' });
    }

    const student: any = db
      .prepare("SELECT id, name, institute_id, status FROM users WHERE id = ? AND role = 'student'")
      .get(studentUid);
    if (!student) return res.status(404).json({ error: 'Student account not found.' });

    const note = String(req.body?.note || '').trim().slice(0, 400);
    const now = Date.now();
    const id = `prv_${crypto.randomBytes(6).toString('hex')}`;

    db.prepare(
      `INSERT INTO parent_report_reviews (id, student_uid, institute_id, parent_label, acknowledged_note, reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, student.id, student.institute_id || null, u.name || 'Parent / Guardian', note, now);

    // Clear active warnings as acknowledged
    db.prepare(
      `UPDATE parent_report_warnings
       SET status = 'acknowledged', resolved_at = ?
       WHERE student_uid = ? AND status = 'warned'`
    ).run(now, student.id);

    // Notify student, Institute Admin, and Founder that parent checked the report
    createNotification(
      student.id,
      'Parent Checked Your Report',
      'Your parent/guardian reviewed and acknowledged your progress report.',
      'announcement'
    );
    const instAdminUid = getInstituteAdminUserId(student.institute_id);
    if (instAdminUid) {
      createNotification(
        instAdminUid,
        `Parent Report Confirmed: ${student.name}`,
        `Parent of ${student.name} reviewed and confirmed the student progress report.${student.status === 'suspended' ? ' Student account is currently suspended and ready for review/reactivation.' : ''}`,
        'announcement'
      );
    }
    const founderId = getFounderUserId();
    if (founderId) {
      createNotification(
        founderId,
        `Parent Report Reviewed: ${student.name}`,
        `Parent of ${student.name} acknowledged the student progress report.`,
        'announcement'
      );
    }

    writeAuditLog(
      u.uid,
      'parent',
      student.institute_id || null,
      'parent_report_acknowledged',
      'student',
      student.id,
      note || 'Parent confirmed progress report review'
    );

    return res.json({ ok: true, reviewedAt: now });
  }
);

governanceRouter.get(
  '/parent-report-compliance',
  requireRole('institute', 'founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const students: any[] =
      u.role === 'founder'
        ? (db
            .prepare(
              `SELECT u.id, u.name, u.email, u.institute_id, u.status, COALESCE(u.suspension_reason, '') AS suspension_reason,
                      COALESCE(i.name, 'Independent') AS institute_name
               FROM users u
               LEFT JOIN institutes i ON i.id = u.institute_id
               WHERE u.role = 'student'
               ORDER BY u.created_at DESC
               LIMIT 250`
            )
            .all() as any[])
        : (db
            .prepare(
              `SELECT u.id, u.name, u.email, u.institute_id, u.status, COALESCE(u.suspension_reason, '') AS suspension_reason,
                      COALESCE(i.name, 'Institution') AS institute_name
               FROM users u
               LEFT JOIN institutes i ON i.id = u.institute_id
               WHERE u.role = 'student' AND u.institute_id = ?
               ORDER BY u.created_at DESC`
            )
            .all(u.instituteId || '') as any[]);

    const now = Date.now();
    const list = students.map((st) => {
      const latestReview: any = db
        .prepare(
          'SELECT reviewed_at FROM parent_report_reviews WHERE student_uid = ? ORDER BY reviewed_at DESC LIMIT 1'
        )
        .get(st.id);
      const lastReviewedAt = latestReview ? Number(latestReview.reviewed_at) : null;
      const daysSinceReview =
        lastReviewedAt !== null
          ? Math.floor((now - lastReviewedAt) / (1000 * 60 * 60 * 24))
          : null;

      const warnings: any[] = db
        .prepare(
          'SELECT * FROM parent_report_warnings WHERE student_uid = ? ORDER BY created_at DESC LIMIT 10'
        )
        .all(st.id) as any[];
      const activeWarningsCount = warnings.filter((w) => w.status === 'warned').length;

      return {
        studentUid: st.id,
        studentName: st.name,
        studentEmail: st.email,
        instituteId: st.institute_id || null,
        instituteName: st.institute_name,
        studentStatus: st.status,
        suspensionReason: st.suspension_reason || '',
        lastReviewedAt,
        daysSinceReview,
        activeWarningsCount,
        latestWarning: warnings[0] ? serializeParentWarning(warnings[0]) : null,
      };
    });

    return res.json({ students: list });
  }
);

governanceRouter.post(
  '/parent-report-compliance/warn',
  requireRole('institute', 'founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const { studentUid = '', thresholdDays = 7, customMessage = '' } = req.body || {};
    const safeThreshold = Math.max(0, Math.min(90, Number(thresholdDays) || 7));
    const now = Date.now();

    let targets: any[] = [];
    if (studentUid) {
      const st: any = db
        .prepare(
          `SELECT u.id, u.name, u.institute_id, u.status, COALESCE(i.name, 'Independent') AS institute_name
           FROM users u
           LEFT JOIN institutes i ON i.id = u.institute_id
           WHERE u.id = ? AND u.role = 'student'`
        )
        .get(String(studentUid));
      if (!st) return res.status(404).json({ error: 'Student not found.' });
      if (u.role === 'institute' && st.institute_id !== u.instituteId) {
        return res.status(403).json({ error: 'Student is outside your institution.' });
      }
      targets = [st];
    } else {
      const allStudents: any[] =
        u.role === 'founder'
          ? (db
              .prepare(
                `SELECT u.id, u.name, u.institute_id, u.status, COALESCE(i.name, 'Independent') AS institute_name
                 FROM users u
                 LEFT JOIN institutes i ON i.id = u.institute_id
                 WHERE u.role = 'student' AND u.status = 'active'`
              )
              .all() as any[])
          : (db
              .prepare(
                `SELECT u.id, u.name, u.institute_id, u.status, COALESCE(i.name, 'Institution') AS institute_name
                 FROM users u
                 LEFT JOIN institutes i ON i.id = u.institute_id
                 WHERE u.role = 'student' AND u.status = 'active' AND u.institute_id = ?`
              )
              .all(u.instituteId || '') as any[]);

      targets = allStudents.filter((st) => {
        const latest: any = db
          .prepare(
            'SELECT reviewed_at FROM parent_report_reviews WHERE student_uid = ? ORDER BY reviewed_at DESC LIMIT 1'
          )
          .get(st.id);
        if (!latest) return true;
        const days = Math.floor((now - Number(latest.reviewed_at)) / (1000 * 60 * 60 * 24));
        return days >= safeThreshold;
      });
    }

    const founderId = getFounderUserId();
    let warnedCount = 0;

    for (const st of targets) {
      const latest: any = db
        .prepare(
          'SELECT reviewed_at FROM parent_report_reviews WHERE student_uid = ? ORDER BY reviewed_at DESC LIMIT 1'
        )
        .get(st.id);
      const daysUnchecked = latest
        ? Math.floor((now - Number(latest.reviewed_at)) / (1000 * 60 * 60 * 24))
        : 999;

      const msg =
        String(customMessage || '').trim().slice(0, 500) ||
        `Suspension Warning: Parent of ${st.name} has not reviewed the student progress report${latest ? ` for ${daysUnchecked} day(s)` : ' yet'}. Please log in with the Parent Access Key and confirm report review immediately, or the Student ID may be suspended.`;

      const warnId = `pwarn_${crypto.randomBytes(6).toString('hex')}`;
      db.prepare(
        `INSERT INTO parent_report_warnings (
          id, student_uid, student_name, institute_id, triggered_by_uid, triggered_by_role,
          days_unchecked, warning_message, status, created_at, resolved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'warned', ?, NULL)`
      ).run(warnId, st.id, st.name, st.institute_id || null, u.uid, u.role, daysUnchecked, msg, now);

      // 1. Notify Student & Parent
      createNotification(
        st.id,
        'Urgent: Student ID Suspension Warning (Parent Report Unchecked)',
        msg,
        'announcement'
      );

      // 2. Notify Institute Admin
      const instAdminUid = getInstituteAdminUserId(st.institute_id);
      if (instAdminUid) {
        createNotification(
          instAdminUid,
          `Admin Report: Parent Unchecked Report — ${st.name}`,
          `Parent of ${st.name} has not reviewed the progress report. Suspension warning sent to parent & student.`,
          'announcement'
        );
      }

      // 3. Notify Founder
      if (founderId) {
        createNotification(
          founderId,
          `Founder Report: Parent Unchecked Report — ${st.name}`,
          `Student ${st.name} (${st.institute_name}) — Parent has not checked the report. Suspension warning issued.`,
          'announcement'
        );
      }

      writeAuditLog(
        u.uid,
        u.role,
        st.institute_id || null,
        'parent_report_suspension_warning',
        'student',
        st.id,
        msg
      );
      warnedCount += 1;
    }

    return res.json({ ok: true, warnedCount });
  }
);

governanceRouter.post(
  '/parent-report-compliance/suspend-student',
  requireRole('institute', 'founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const { studentUid = '', reason = '' } = req.body || {};
    const st: any = db
      .prepare(
        `SELECT u.id, u.name, u.institute_id, COALESCE(i.name, 'Independent') AS institute_name
         FROM users u
         LEFT JOIN institutes i ON i.id = u.institute_id
         WHERE u.id = ? AND u.role = 'student'`
      )
      .get(String(studentUid));
    if (!st) return res.status(404).json({ error: 'Student not found.' });

    if (u.role === 'institute' && st.institute_id !== u.instituteId) {
      return res.status(403).json({ error: 'Student is outside your institution.' });
    }

    const now = Date.now();
    const suspensionReason =
      String(reason || '').trim().slice(0, 400) ||
      'Student ID suspended because Parent/Guardian did not review the student progress report after suspension warning.';

    db.prepare("UPDATE users SET status = 'suspended', suspension_reason = ? WHERE id = ?").run(
      suspensionReason,
      st.id
    );
    invalidateUserIdCards(st.id, `Student account suspended: ${suspensionReason}`);
    db.prepare(
      `UPDATE parent_report_warnings
       SET status = 'student_suspended', resolved_at = ?
       WHERE student_uid = ? AND status = 'warned'`
    ).run(now, st.id);

    // Notify Student, Institute Admin, and Founder
    createNotification(
      st.id,
      'Student ID Suspended — Parent Report Not Checked',
      suspensionReason,
      'announcement'
    );
    const instAdminUid = getInstituteAdminUserId(st.institute_id);
    if (instAdminUid && instAdminUid !== u.uid) {
      createNotification(
        instAdminUid,
        `Student ID Suspended: ${st.name}`,
        `${st.name}'s Student ID was suspended due to unreviewed parent reports.`,
        'announcement'
      );
    }
    const founderId = getFounderUserId();
    if (founderId) {
      createNotification(
        founderId,
        `Founder Report — Student ID Suspended: ${st.name}`,
        `${st.name} (${st.institute_name}) was suspended by ${u.name} because the parent did not review the progress report.`,
        'announcement'
      );
    }

    writeAuditLog(
      u.uid,
      u.role,
      st.institute_id || null,
      'student_suspended_unchecked_report',
      'student',
      st.id,
      suspensionReason
    );

    return res.json({ ok: true });
  }
);
