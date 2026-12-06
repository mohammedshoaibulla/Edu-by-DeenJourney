import { Router } from 'express';
import crypto from 'crypto';
import {
  db,
  createNotification,
  generateUniqueOfferCode,
  writeAuditLog,
} from './database';
import { requireRole, type AuthedRequest } from './auth';

export const hiringRouter = Router();

const ALLOWED_CURRENCIES = new Set(['INR', 'USD', 'EUR', 'GBP', 'AED']);

function formatMoney(amount: number, currency: string): string {
  const sym =
    currency === 'INR'
      ? '₹'
      : currency === 'USD'
      ? '$'
      : currency === 'EUR'
      ? '€'
      : currency === 'GBP'
      ? '£'
      : `${currency} `;
  return `${sym}${Number(amount || 0).toLocaleString('en-US')}`;
}

function buildOfficialOfferLetter(params: {
  offerCode: string;
  instituteName: string;
  teacherName: string;
  teacherEmail: string;
  roleTitle: string;
  subjects: string;
  monthlySalary: number;
  currency: string;
  joiningDate: string;
  terms: string;
  founderApprovedName?: string;
  founderApprovedAt?: number | null;
}): string {
  const issueDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const salaryStr = `${formatMoney(params.monthlySalary, params.currency)} (${params.currency}) per month`;
  const joinStr = params.joiningDate || 'Upon mutual confirmation';
  const adminApprovalLine = params.founderApprovedName
    ? `Admin Governance Approval: Verified & Approved by ${params.founderApprovedName} on ${new Date(
        params.founderApprovedAt || Date.now()
      ).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`
    : 'Admin Governance Approval: Pending Founder / Platform Administrator Review';

  return `OFFICIAL FACULTY OFFER LETTER
Offer Reference: ${params.offerCode}
Issue Date: ${issueDate}
Issuing Institution: ${params.instituteName}

To:
${params.teacherName}
Email: ${params.teacherEmail}

Subject: Offer of Faculty Appointment — ${params.roleTitle}

Dear ${params.teacherName},

On behalf of ${params.instituteName}, we are pleased to extend this formal Offer of Appointment for the position of ${params.roleTitle}${
    params.subjects ? ` (${params.subjects})` : ''
  } on EDU by DeenJourney.

Key Appointment & Compensation Terms:
- Position Title: ${params.roleTitle}
- Subjects / Department: ${params.subjects || 'General Academic Instruction'}
- Monthly Salary (Paid by Institution): ${salaryStr}
- Proposed Joining Date: ${joinStr}
- ${adminApprovalLine}

Additional Terms & Expectations:
${
  params.terms ||
  'Conduct scheduled live classes, maintain student attendance and academic assessments, and uphold institutional teaching standards.'
}

Upon your acceptance of this Admin-approved Offer Letter, your EDU by DeenJourney Teacher account will be officially affiliated with ${
    params.instituteName
  }, and your monthly salary will be disbursed directly by the institution.

Sincerely,
Institution Administration
${params.instituteName}`;
}

function serializeOffer(row: any) {
  const payments: any[] = db
    .prepare('SELECT * FROM teacher_salary_payments WHERE offer_id = ? ORDER BY paid_at DESC')
    .all(row.id);

  return {
    id: row.id,
    offerCode: row.offer_code,
    instituteId: row.institute_id,
    instituteName: row.institute_name,
    instituteAdminUid: row.institute_admin_uid,
    teacherUid: row.teacher_uid,
    teacherName: row.teacher_name,
    teacherEmail: row.teacher_email,
    roleTitle: row.role_title,
    subjects: row.subjects || '',
    monthlySalary: Number(row.monthly_salary || 0),
    currency: row.currency || 'INR',
    joiningDate: row.joining_date || '',
    terms: row.terms || '',
    status: row.status,
    founderStatus: row.founder_status,
    founderReviewedName: row.founder_reviewed_name || '',
    founderReviewedAt: row.founder_reviewed_at ? Number(row.founder_reviewed_at) : null,
    founderNotes: row.founder_notes || '',
    teacherStatus: row.teacher_status,
    teacherRespondedAt: row.teacher_responded_at ? Number(row.teacher_responded_at) : null,
    teacherNotes: row.teacher_notes || '',
    offerLetterText: row.offer_letter_text || '',
    payments: payments.map((p) => ({
      id: p.id,
      offerId: p.offer_id,
      instituteId: p.institute_id,
      teacherUid: p.teacher_uid,
      teacherName: p.teacher_name,
      monthLabel: p.month_label,
      amount: Number(p.amount || 0),
      currency: p.currency || 'INR',
      paymentRef: p.payment_ref || '',
      notes: p.notes || '',
      status: p.status,
      paidAt: Number(p.paid_at),
    })),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

// 1. List active independent teachers available for hiring (for Institute Admins & Founder)
hiringRouter.get(
  '/independent-teachers',
  requireRole('institute', 'founder'),
  (_req: AuthedRequest, res) => {
    const rows: any[] = db
      .prepare(
        `SELECT u.id, u.name, u.created_at,
                (SELECT COUNT(*) FROM classrooms c WHERE c.owner_uid = u.id) AS classroom_count
         FROM users u
         WHERE u.role = 'teacher'
           AND u.status = 'active'
           AND (u.institute_id IS NULL OR u.institute_id = '')
         ORDER BY u.created_at DESC
         LIMIT 100`
      )
      .all();

    return res.json({
      teachers: rows.map((t) => ({
        id: t.id,
        name: t.name,
        createdAt: Number(t.created_at),
        classroomCount: Number(t.classroom_count || 0),
      })),
    });
  }
);

// 2. List hiring offers scoped by caller role (Institute sees own offers, Teacher sees Founder-approved offers, Founder sees all)
hiringRouter.get(
  '/offers',
  requireRole('institute', 'teacher', 'founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    let rows: any[] = [];

    if (u.role === 'founder') {
      rows = db
        .prepare(
          `SELECT * FROM teacher_hiring_offers
           ORDER BY CASE status WHEN 'pending_founder' THEN 0 WHEN 'pending_teacher' THEN 1 WHEN 'accepted' THEN 2 ELSE 3 END, updated_at DESC
           LIMIT 200`
        )
        .all();
    } else if (u.role === 'institute') {
      rows = db
        .prepare(
          `SELECT * FROM teacher_hiring_offers
           WHERE institute_id = ?
           ORDER BY updated_at DESC
           LIMIT 200`
        )
        .all(u.instituteId || '__none__');
    } else {
      // Teachers receive offers once Admin/Founder has approved them (or their accepted/declined history)
      rows = db
        .prepare(
          `SELECT * FROM teacher_hiring_offers
           WHERE teacher_uid = ? AND founder_status = 'approved'
           ORDER BY CASE status WHEN 'pending_teacher' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END, updated_at DESC
           LIMIT 100`
        )
        .all(u.uid);
    }

    const offers = rows.map(serializeOffer);
    return res.json({
      offers,
      pendingCount: offers.filter((o) =>
        u.role === 'founder'
          ? o.status === 'pending_founder'
          : u.role === 'teacher'
          ? o.status === 'pending_teacher'
          : o.status === 'pending_founder' || o.status === 'pending_teacher'
      ).length,
    });
  }
);

// 3. Institute creates a hiring offer for an Independent Teacher -> goes to Founder/Admin for approval first
hiringRouter.post('/offers', requireRole('institute'), (req: AuthedRequest, res) => {
  const u = req.authUser!;
  if (!u.instituteId) {
    return res.status(400).json({ error: 'Your account is not linked to an approved institution.' });
  }

  const {
    teacherUid,
    roleTitle,
    subjects,
    monthlySalary,
    currency,
    joiningDate,
    terms,
  } = req.body || {};

  const cleanTeacherUid = String(teacherUid || '').trim();
  const cleanRoleTitle = String(roleTitle || 'Faculty Teacher').trim().slice(0, 120);
  const cleanSubjects = String(subjects || '').trim().slice(0, 200);
  const cleanSalary = Math.round(Number(monthlySalary));
  const cleanCurrency = String(currency || 'INR').trim().toUpperCase();
  const cleanJoiningDate = String(joiningDate || '').trim().slice(0, 40);
  const cleanTerms = String(terms || '').trim().slice(0, 2000);

  if (!cleanTeacherUid) {
    return res.status(400).json({ error: 'Please select an independent teacher to hire.' });
  }
  if (!Number.isFinite(cleanSalary) || cleanSalary <= 0 || cleanSalary > 100000000) {
    return res.status(400).json({ error: 'Please enter a valid monthly salary greater than 0.' });
  }
  if (!ALLOWED_CURRENCIES.has(cleanCurrency)) {
    return res.status(400).json({ error: 'Unsupported currency selected.' });
  }

  let createdOfferId = '';
  try {
    const createTx = db.transaction(() => {
      const inst: any = db
        .prepare('SELECT id, name, status FROM institutes WHERE id = ?')
        .get(u.instituteId);
      if (!inst || inst.status !== 'approved') {
        throw Object.assign(
          new Error('Only Founder-approved institutions can send teacher hiring offers.'),
          { httpStatus: 403 }
        );
      }

      const teacher: any = db
        .prepare("SELECT id, name, email, institute_id, status FROM users WHERE id = ? AND role = 'teacher'")
        .get(cleanTeacherUid);
      if (!teacher || teacher.status !== 'active') {
        throw Object.assign(new Error('Selected teacher account is not active.'), {
          httpStatus: 404,
        });
      }
      if (teacher.institute_id) {
        throw Object.assign(
          new Error('This teacher is already affiliated with an institution.'),
          { httpStatus: 409 }
        );
      }

      const duplicate: any = db
        .prepare(
          `SELECT id FROM teacher_hiring_offers
           WHERE institute_id = ? AND teacher_uid = ? AND status IN ('pending_founder', 'pending_teacher')`
        )
        .get(inst.id, teacher.id);
      if (duplicate) {
        throw Object.assign(
          new Error('You already have an active hiring offer pending for this teacher.'),
          { httpStatus: 409 }
        );
      }

      const now = Date.now();
      const id = `hir_${crypto.randomBytes(6).toString('hex')}`;
      const offerCode = generateUniqueOfferCode();
      const offerLetterText = buildOfficialOfferLetter({
        offerCode,
        instituteName: inst.name,
        teacherName: teacher.name,
        teacherEmail: teacher.email,
        roleTitle: cleanRoleTitle,
        subjects: cleanSubjects,
        monthlySalary: cleanSalary,
        currency: cleanCurrency,
        joiningDate: cleanJoiningDate,
        terms: cleanTerms,
      });

      db.prepare(
        `INSERT INTO teacher_hiring_offers (
          id, offer_code, institute_id, institute_name, institute_admin_uid,
          teacher_uid, teacher_name, teacher_email,
          role_title, subjects, monthly_salary, currency, joining_date, terms,
          status, founder_status, teacher_status, offer_letter_text,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_founder', 'pending', 'waiting', ?, ?, ?)`
      ).run(
        id,
        offerCode,
        inst.id,
        inst.name,
        u.uid,
        teacher.id,
        teacher.name,
        teacher.email,
        cleanRoleTitle,
        cleanSubjects,
        cleanSalary,
        cleanCurrency,
        cleanJoiningDate,
        cleanTerms,
        offerLetterText,
        now,
        now
      );

      const founder: any = db.prepare("SELECT id FROM users WHERE role = 'founder' LIMIT 1").get();
      if (founder) {
        createNotification(
          founder.id,
          'Teacher Hiring Offer Awaiting Admin Approval',
          `${inst.name} wants to hire independent teacher ${teacher.name} (${cleanRoleTitle}) at ${formatMoney(
            cleanSalary,
            cleanCurrency
          )}/month. Review & approve offer ${offerCode}.`,
          'registration'
        );
      }

      writeAuditLog(
        u.uid,
        u.role,
        inst.id,
        'hiring_offer_created',
        'teacher_hiring_offer',
        id,
        `${inst.name} -> ${teacher.name} (${formatMoney(cleanSalary, cleanCurrency)}/mo)`
      );
      createdOfferId = id;
    });

    createTx();
  } catch (err: any) {
    return res
      .status(err?.httpStatus || 500)
      .json({ error: err?.message || 'Could not create hiring offer.' });
  }

  const saved = db.prepare('SELECT * FROM teacher_hiring_offers WHERE id = ?').get(createdOfferId);
  return res.status(201).json({ ok: true, offer: serializeOffer(saved) });
});

// 4. Founder / Admin approves or rejects the hiring offer & releases Official Offer Letter to Teacher
hiringRouter.post(
  '/offers/:id/founder-review',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const id = String(req.params.id || '');
    const decision = String(req.body?.decision || '').toLowerCase();
    const notes = String(req.body?.notes || '').trim().slice(0, 600);

    if (decision !== 'approve' && decision !== 'reject') {
      return res.status(400).json({ error: 'Decision must be "approve" or "reject".' });
    }

    try {
      const reviewTx = db.transaction(() => {
        const offer: any = db.prepare('SELECT * FROM teacher_hiring_offers WHERE id = ?').get(id);
        if (!offer) {
          throw Object.assign(new Error('Hiring offer not found.'), { httpStatus: 404 });
        }
        if (offer.status !== 'pending_founder') {
          throw Object.assign(
            new Error('This hiring offer has already been reviewed by Admin.'),
            { httpStatus: 400 }
          );
        }

        const now = Date.now();
        if (decision === 'approve') {
          const inst: any = db
            .prepare('SELECT status FROM institutes WHERE id = ?')
            .get(offer.institute_id);
          if (!inst || inst.status !== 'approved') {
            throw Object.assign(
              new Error('The offering institution must be approved before releasing an offer letter.'),
              { httpStatus: 400 }
            );
          }

          const updatedLetter = buildOfficialOfferLetter({
            offerCode: offer.offer_code,
            instituteName: offer.institute_name,
            teacherName: offer.teacher_name,
            teacherEmail: offer.teacher_email,
            roleTitle: offer.role_title,
            subjects: offer.subjects,
            monthlySalary: Number(offer.monthly_salary),
            currency: offer.currency,
            joiningDate: offer.joining_date,
            terms: offer.terms,
            founderApprovedName: u.name,
            founderApprovedAt: now,
          });

          db.prepare(
            `UPDATE teacher_hiring_offers
             SET status = 'pending_teacher',
                 founder_status = 'approved',
                 founder_reviewed_by = ?,
                 founder_reviewed_name = ?,
                 founder_reviewed_at = ?,
                 founder_notes = ?,
                 teacher_status = 'pending',
                 offer_letter_text = ?,
                 updated_at = ?
             WHERE id = ?`
          ).run(u.uid, u.name, now, notes, updatedLetter, now, id);

          createNotification(
            offer.teacher_uid,
            'You Have a Job Offer & Official Offer Letter!',
            `${offer.institute_name} has sent you an Admin-approved hiring offer for ${offer.role_title} at ${formatMoney(
              offer.monthly_salary,
              offer.currency
            )}/month. Open Job Offers & Salary to view your Offer Letter and accept.`,
            'announcement'
          );

          createNotification(
            offer.institute_admin_uid,
            'Admin Approved Your Teacher Hiring Offer',
            `Founder approved Offer ${offer.offer_code} for ${offer.teacher_name}. The Offer Letter has been delivered to the teacher for acceptance.`,
            'registration'
          );
        } else {
          db.prepare(
            `UPDATE teacher_hiring_offers
             SET status = 'rejected_by_founder',
                 founder_status = 'rejected',
                 founder_reviewed_by = ?,
                 founder_reviewed_name = ?,
                 founder_reviewed_at = ?,
                 founder_notes = ?,
                 updated_at = ?
             WHERE id = ?`
          ).run(u.uid, u.name, now, notes, now, id);

          createNotification(
            offer.institute_admin_uid,
            'Teacher Hiring Offer Rejected by Admin',
            `Offer ${offer.offer_code} for ${offer.teacher_name} was not approved by Admin.${
              notes ? ` Note: ${notes}` : ''
            }`,
            'registration'
          );
        }

        writeAuditLog(
          u.uid,
          u.role,
          offer.institute_id,
          `hiring_offer_founder_${decision}`,
          'teacher_hiring_offer',
          id,
          notes
        );
      });

      reviewTx();
    } catch (err: any) {
      return res
        .status(err?.httpStatus || 500)
        .json({ error: err?.message || 'Could not process Admin review.' });
    }

    const updated = db.prepare('SELECT * FROM teacher_hiring_offers WHERE id = ?').get(id);
    return res.json({ ok: true, offer: serializeOffer(updated) });
  }
);

// 5. Independent Teacher accepts or declines the Admin-approved hiring offer
hiringRouter.post(
  '/offers/:id/teacher-respond',
  requireRole('teacher'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const id = String(req.params.id || '');
    const decision = String(req.body?.decision || '').toLowerCase();
    const notes = String(req.body?.notes || '').trim().slice(0, 600);

    if (decision !== 'accept' && decision !== 'decline') {
      return res.status(400).json({ error: 'Decision must be "accept" or "decline".' });
    }

    try {
      const respondTx = db.transaction(() => {
        const offer: any = db.prepare('SELECT * FROM teacher_hiring_offers WHERE id = ?').get(id);
        if (!offer) {
          throw Object.assign(new Error('Hiring offer not found.'), { httpStatus: 404 });
        }
        if (offer.teacher_uid !== u.uid) {
          throw Object.assign(new Error('You can only respond to offers addressed to you.'), {
            httpStatus: 403,
          });
        }
        if (offer.founder_status !== 'approved' || offer.status !== 'pending_teacher') {
          throw Object.assign(
            new Error('This offer is not currently open for teacher acceptance.'),
            { httpStatus: 400 }
          );
        }

        const now = Date.now();
        if (decision === 'accept') {
          const teacherRow: any = db
            .prepare('SELECT id, institute_id, status FROM users WHERE id = ?')
            .get(u.uid);
          if (!teacherRow || teacherRow.status !== 'active') {
            throw Object.assign(new Error('Your teacher account is not active.'), {
              httpStatus: 403,
            });
          }
          if (teacherRow.institute_id && teacherRow.institute_id !== offer.institute_id) {
            throw Object.assign(
              new Error('You are already affiliated with another institution.'),
              { httpStatus: 409 }
            );
          }

          const instRow: any = db
            .prepare('SELECT id, status, name FROM institutes WHERE id = ?')
            .get(offer.institute_id);
          if (!instRow || instRow.status !== 'approved') {
            throw Object.assign(
              new Error('The offering institution is no longer approved by the Founder.'),
              { httpStatus: 400 }
            );
          }

          // Atomically bind teacher to the hiring institution and close competing pending offers
          db.prepare('UPDATE users SET institute_id = ? WHERE id = ?').run(offer.institute_id, u.uid);

          db.prepare(
            `UPDATE teacher_hiring_offers
             SET status = 'accepted',
                 teacher_status = 'accepted',
                 teacher_responded_at = ?,
                 teacher_notes = ?,
                 updated_at = ?
             WHERE id = ?`
          ).run(now, notes, now, id);

          db.prepare(
            `UPDATE teacher_hiring_offers
             SET status = 'cancelled',
                 teacher_notes = 'Teacher accepted another institution offer.',
                 updated_at = ?
             WHERE teacher_uid = ? AND id <> ? AND status IN ('pending_founder', 'pending_teacher')`
          ).run(now, u.uid, id);

          createNotification(
            offer.institute_admin_uid,
            'Teacher Accepted Your Hiring Offer!',
            `${offer.teacher_name} accepted Offer ${offer.offer_code} and has officially joined ${offer.institute_name}. You can now manage their monthly salary under Hire Teachers & Payroll.`,
            'registration'
          );

          const founder: any = db.prepare("SELECT id FROM users WHERE role = 'founder' LIMIT 1").get();
          if (founder) {
            createNotification(
              founder.id,
              'Teacher Hiring Completed',
              `${offer.teacher_name} accepted Offer ${offer.offer_code} from ${offer.institute_name} (${formatMoney(
                offer.monthly_salary,
                offer.currency
              )}/mo).`,
              'registration'
            );
          }
        } else {
          db.prepare(
            `UPDATE teacher_hiring_offers
             SET status = 'declined',
                 teacher_status = 'declined',
                 teacher_responded_at = ?,
                 teacher_notes = ?,
                 updated_at = ?
             WHERE id = ?`
          ).run(now, notes, now, id);

          createNotification(
            offer.institute_admin_uid,
            'Teacher Declined Hiring Offer',
            `${offer.teacher_name} declined Offer ${offer.offer_code}.${notes ? ` Note: ${notes}` : ''}`,
            'registration'
          );
        }

        writeAuditLog(
          u.uid,
          u.role,
          offer.institute_id,
          `hiring_offer_teacher_${decision}`,
          'teacher_hiring_offer',
          id,
          notes
        );
      });

      respondTx();
    } catch (err: any) {
      return res
        .status(err?.httpStatus || 500)
        .json({ error: err?.message || 'Could not submit your response.' });
    }

    const updated = db.prepare('SELECT * FROM teacher_hiring_offers WHERE id = ?').get(id);
    return res.json({ ok: true, offer: serializeOffer(updated) });
  }
);

// 6. Institute disburses / records monthly salary payment to hired teacher
hiringRouter.post(
  '/offers/:id/pay-salary',
  requireRole('institute'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const id = String(req.params.id || '');
    const monthLabel = String(req.body?.monthLabel || '').trim().slice(0, 60);
    const amount = Math.round(Number(req.body?.amount));
    const paymentRef = String(req.body?.paymentRef || '').trim().slice(0, 80);
    const notes = String(req.body?.notes || '').trim().slice(0, 400);

    if (!monthLabel) {
      return res.status(400).json({ error: 'Please enter the salary month (e.g. December 2026).' });
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
      return res.status(400).json({ error: 'Please enter a valid salary payment amount.' });
    }

    try {
      const payTx = db.transaction(() => {
        const offer: any = db.prepare('SELECT * FROM teacher_hiring_offers WHERE id = ?').get(id);
        if (!offer) {
          throw Object.assign(new Error('Hiring offer not found.'), { httpStatus: 404 });
        }
        if (offer.institute_id !== u.instituteId) {
          throw Object.assign(new Error('You can only record salary payments for your own institute.'), {
            httpStatus: 403,
          });
        }
        if (offer.status !== 'accepted') {
          throw Object.assign(
            new Error('Salary payments can only be recorded after the teacher accepts the offer.'),
            { httpStatus: 400 }
          );
        }

        const now = Date.now();
        const payId = `sal_${crypto.randomBytes(6).toString('hex')}`;
        const finalRef = paymentRef || `PAY-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

        db.prepare(
          `INSERT INTO teacher_salary_payments (
            id, offer_id, institute_id, teacher_uid, teacher_name,
            month_label, amount, currency, payment_ref, notes, status, paid_by_uid, paid_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?)`
        ).run(
          payId,
          offer.id,
          offer.institute_id,
          offer.teacher_uid,
          offer.teacher_name,
          monthLabel,
          amount,
          offer.currency,
          finalRef,
          notes,
          u.uid,
          now
        );

        createNotification(
          offer.teacher_uid,
          `Salary Paid by ${offer.institute_name}`,
          `${offer.institute_name} recorded your ${monthLabel} salary payment of ${formatMoney(
            amount,
            offer.currency
          )} (Ref: ${finalRef}).`,
          'announcement'
        );

        writeAuditLog(
          u.uid,
          u.role,
          offer.institute_id,
          'teacher_salary_paid',
          'teacher_salary_payment',
          payId,
          `${offer.teacher_name} · ${monthLabel} · ${formatMoney(amount, offer.currency)}`
        );
      });

      payTx();
    } catch (err: any) {
      return res
        .status(err?.httpStatus || 500)
        .json({ error: err?.message || 'Could not record salary payment.' });
    }

    const updated = db.prepare('SELECT * FROM teacher_hiring_offers WHERE id = ?').get(id);
    return res.status(201).json({ ok: true, offer: serializeOffer(updated) });
  }
);
