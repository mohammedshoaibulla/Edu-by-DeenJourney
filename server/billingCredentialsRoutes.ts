import { Router } from 'express';
import crypto from 'crypto';
import { db, createNotification, writeAuditLog } from './database';
import { requireRole, sanitizeHttpUrl, type AuthedRequest } from './auth';
import { filterSensitiveDataByRole } from './roleDataFilter';

const billingCredentialsRouter = Router();

function safeJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((x) => String(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function generateCode(prefix: string, digits = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < digits; i++) out += chars[crypto.randomInt(0, chars.length)];
  return `${prefix}-${out}`;
}

function generateDocNumber(prefix: string): string {
  const year = new Date().getFullYear();
  const num = crypto.randomInt(1000, 9999);
  return `${prefix}-${year}-${num}`;
}

function getFounderUid(): string | null {
  const row: any = db.prepare("SELECT id FROM users WHERE role = 'founder' LIMIT 1").get();
  return row?.id || null;
}

function sanitizeCardPhotoUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if ((s.startsWith('/api/uploads/') || s.startsWith('/assets/')) && !s.includes('..')) {
    return s.slice(0, 300);
  }
  return sanitizeHttpUrl(s).slice(0, 500);
}

function mapPlanTier(planName: string, planType: string): 'free' | 'academy' | 'enterprise' {
  const lower = String(planName || '').toLowerCase();
  if (planType === 'custom' || /enterprise|custom|campus|unlimited|district/.test(lower)) {
    return 'enterprise';
  }
  if (/free|trial|starter/.test(lower)) {
    return 'free';
  }
  return 'academy';
}

function serializePlanBill(r: any) {
  return {
    id: r.id,
    billNo: r.bill_no,
    instituteId: r.institute_id,
    instituteName: r.institute_name,
    instituteEmail: r.institute_email || '',
    instituteAddress: r.institute_address || '',
    institutePhone: r.institute_phone || '',
    planType: r.plan_type as 'standard' | 'custom',
    planName: r.plan_name,
    billingCycle: r.billing_cycle as 'monthly' | 'quarterly' | 'annual' | 'one_time' | 'custom',
    customFeatures: safeJsonArray(r.custom_features_json),
    maxTeachers: Number(r.max_teachers || 0),
    maxStudents: Number(r.max_students || 0),
    aiDailyLimit: Number(r.ai_daily_limit || 0),
    subtotal: Math.round(Number(r.subtotal_cents || 0) / 100),
    discount: Math.round(Number(r.discount_cents || 0) / 100),
    taxPercent: Number(r.tax_percent || 0),
    taxAmount: Math.round(Number(r.tax_cents || 0) / 100),
    totalAmount: Math.round(Number(r.total_cents || 0) / 100),
    paidAmount: Math.round(Number(r.paid_cents || 0) / 100),
    currency: r.currency || 'INR',
    status: r.status as 'requested' | 'unpaid' | 'partial' | 'paid' | 'cancelled',
    paymentMethod: r.payment_method || '',
    paymentReference: r.payment_reference || '',
    validFrom: r.valid_from || '',
    validUntil: r.valid_until || '',
    notes: r.notes || '',
    issuedByUid: r.issued_by_uid,
    issuedByName: r.issued_by_name,
    createdAt: Number(r.created_at),
    paidAt: r.paid_at ? Number(r.paid_at) : null,
  };
}

export function serializeInstitutionCertificate(r: any) {
  return {
    id: r.id,
    certNo: r.cert_no,
    verificationCode: r.verification_code,
    instituteId: r.institute_id,
    instituteName: r.institute_name,
    principalName: r.principal_name || '',
    instituteAddress: r.institute_address || '',
    billId: r.bill_id || null,
    certificateTitle: r.certificate_title,
    planName: r.plan_name,
    summaryText: r.summary_text || '',
    validFrom: r.valid_from || '',
    validUntil: r.valid_until || '',
    issuedByUid: r.issued_by_uid,
    issuedByName: r.issued_by_name,
    status: r.status as 'active' | 'revoked',
    issuedAt: Number(r.issued_at),
  };
}

export function evaluateOfficialIdCardStatus(r: any): {
  isValid: boolean;
  effectiveStatus: 'active' | 'revoked';
  invalidationReason: string;
} {
  if (r.status !== 'active') {
    return {
      isValid: false,
      effectiveStatus: 'revoked',
      invalidationReason: r.invalidation_reason || 'ID Card revoked by Platform Admin',
    };
  }
  const userRow: any = db
    .prepare('SELECT status, institute_id, suspension_reason FROM users WHERE id = ?')
    .get(r.user_id);
  if (!userRow) {
    return {
      isValid: false,
      effectiveStatus: 'revoked',
      invalidationReason: 'Associated user account no longer exists',
    };
  }
  if (userRow.status !== 'active') {
    return {
      isValid: false,
      effectiveStatus: 'revoked',
      invalidationReason:
        userRow.suspension_reason ||
        (userRow.status === 'pending'
          ? 'Account pending approval'
          : 'Account deactivated or suspended'),
    };
  }
  if (r.card_role === 'institute' && r.institute_id) {
    const instRow: any = db
      .prepare(
        "SELECT status, COALESCE(is_suspended, 0) AS is_suspended, COALESCE(suspension_reason, '') AS suspension_reason FROM institutes WHERE id = ?"
      )
      .get(r.institute_id);
    if (!instRow || instRow.status !== 'approved' || Number(instRow.is_suspended) === 1) {
      return {
        isValid: false,
        effectiveStatus: 'revoked',
        invalidationReason:
          instRow?.suspension_reason || 'Institution account is suspended or not approved',
      };
    }
  }
  if (r.institute_id && userRow.institute_id !== r.institute_id) {
    return {
      isValid: false,
      effectiveStatus: 'revoked',
      invalidationReason:
        r.card_role === 'student'
          ? 'Removed as student from affiliated institution'
          : r.card_role === 'institute'
          ? 'No longer registered as Institution Admin'
          : 'Removed as teacher from affiliated institution',
    };
  }
  if (r.valid_until) {
    const exp = new Date(`${String(r.valid_until).slice(0, 10)}T23:59:59Z`).getTime();
    if (!Number.isNaN(exp) && Date.now() > exp) {
      return {
        isValid: false,
        effectiveStatus: 'revoked',
        invalidationReason: `ID Card expired on ${r.valid_until}`,
      };
    }
  }
  return {
    isValid: true,
    effectiveStatus: 'active',
    invalidationReason: '',
  };
}

export function serializeIdCard(r: any) {
  const evalResult = evaluateOfficialIdCardStatus(r);
  return {
    id: r.id,
    cardNo: r.card_no,
    verificationCode: r.verification_code,
    userId: r.user_id,
    cardRole: r.card_role as 'student' | 'teacher' | 'institute',
    holderName: r.holder_name,
    holderEmail: r.holder_email || '',
    photoUrl: r.photo_url || '',
    instituteId: r.institute_id || null,
    instituteName: r.institute_name || 'EDU by DeenJourney',
    departmentOrGrade: r.department_or_grade || '',
    designationOrRoll: r.designation_or_roll || '',
    emergencyContact: r.emergency_contact || '',
    bloodGroup: r.blood_group || '',
    validFrom: r.valid_from || '',
    validUntil: r.valid_until || '',
    status: evalResult.effectiveStatus,
    isValid: evalResult.isValid,
    invalidationReason: evalResult.invalidationReason,
    invalidatedAt: r.invalidated_at ? Number(r.invalidated_at) : null,
    issuedByUid: r.issued_by_uid,
    issuedByName: r.issued_by_name,
    issuedAt: Number(r.issued_at),
  };
}

function formatPlanLabel(plan: string | null | undefined): string {
  const lower = String(plan || 'free').trim().toLowerCase();
  if (lower === 'enterprise') return 'Enterprise Campus Plan';
  if (lower === 'academy') return 'Academy Partner Plan';
  if (lower === 'free') return 'Starter Partner Plan';
  return String(plan || 'Partner Institution Plan').trim().slice(0, 100);
}

/**
 * Idempotently guarantees that an approved Institution has both:
 *  1. An Official Institution Registration & Partner Certificate (institution_certificates)
 *  2. An Official Institution Admin / Principal Photo ID Card (official_id_cards, card_role = 'institute')
 * Triggered automatically on Founder approval, Institute login, and Institute dashboard load.
 */
export function ensureInstituteWelcomeCredentials(
  instituteId: string | null | undefined,
  actorOverride?: { uid: string; name: string }
): {
  certificate: ReturnType<typeof serializeInstitutionCertificate> | null;
  idCard: ReturnType<typeof serializeIdCard> | null;
  createdCertificate: boolean;
  createdIdCard: boolean;
} {
  if (!instituteId) {
    return { certificate: null, idCard: null, createdCertificate: false, createdIdCard: false };
  }

  const inst: any = db
    .prepare(
      `SELECT id, name, admin_user_id, admin_name, admin_email, phone, address, plan, status,
              COALESCE(is_suspended, 0) AS is_suspended
       FROM institutes WHERE id = ?`
    )
    .get(String(instituteId));

  if (!inst || inst.status !== 'approved' || Number(inst.is_suspended) === 1) {
    return { certificate: null, idCard: null, createdCertificate: false, createdIdCard: false };
  }

  const adminUser: any = inst.admin_user_id
    ? db
        .prepare('SELECT id, name, email, status, institute_id FROM users WHERE id = ?')
        .get(inst.admin_user_id)
    : null;

  if (!adminUser || adminUser.status !== 'active') {
    return { certificate: null, idCard: null, createdCertificate: false, createdIdCard: false };
  }

  const founderRow: any = db
    .prepare("SELECT id, name FROM users WHERE role = 'founder' LIMIT 1")
    .get();
  const issuerUid = actorOverride?.uid || founderRow?.id || 'system_founder';
  const issuerName = actorOverride?.name || founderRow?.name || 'Mohammed Suhaib Ulla';

  const now = Date.now();
  const validFrom = new Date(now).toISOString().slice(0, 10);
  const validUntil = new Date(now + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const planLabel = formatPlanLabel(inst.plan);

  let certRow: any = db
    .prepare(
      "SELECT * FROM institution_certificates WHERE institute_id = ? AND status = 'active' ORDER BY issued_at DESC LIMIT 1"
    )
    .get(inst.id);
  let createdCertificate = false;

  if (!certRow) {
    const certId = `cert_${crypto.randomBytes(6).toString('hex')}`;
    const certNo = generateDocNumber('EDU-CERT');
    const verificationCode = generateCode('VRF', 6);
    const summaryText = `This certifies that ${inst.name} is an officially verified and approved Partner Institution on EDU by DeenJourney under the ${planLabel}, authorized to conduct digital classrooms, admissions, and academic certifications.`;

    db.prepare(
      `INSERT INTO institution_certificates (
        id, cert_no, verification_code, institute_id, institute_name, principal_name,
        institute_address, bill_id, certificate_title, plan_name, summary_text,
        valid_from, valid_until, issued_by_uid, issued_by_name, status, issued_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
    ).run(
      certId,
      certNo,
      verificationCode,
      inst.id,
      inst.name,
      String(inst.admin_name || adminUser.name || 'Institution Admin').trim().slice(0, 120),
      String(inst.address || '').trim().slice(0, 240),
      'Official Partner Institution Registration Certificate',
      planLabel,
      summaryText,
      validFrom,
      validUntil,
      issuerUid,
      issuerName,
      now
    );

    certRow = db.prepare('SELECT * FROM institution_certificates WHERE id = ?').get(certId);
    createdCertificate = true;
  }

  let cardRow: any = db
    .prepare(
      "SELECT * FROM official_id_cards WHERE user_id = ? AND card_role = 'institute' AND status = 'active' ORDER BY issued_at DESC LIMIT 1"
    )
    .get(adminUser.id);
  let createdIdCard = false;

  if (!cardRow) {
    const cardId = `idc_${crypto.randomBytes(6).toString('hex')}`;
    const cardNo = generateDocNumber('EDU-INS');
    const verificationCode = generateCode('IDI', 6);

    db.prepare(
      `INSERT INTO official_id_cards (
        id, card_no, verification_code, user_id, card_role, holder_name, holder_email,
        photo_url, institute_id, institute_name, department_or_grade, designation_or_roll,
        emergency_contact, blood_group, valid_from, valid_until, status,
        issued_by_uid, issued_by_name, issued_at
      ) VALUES (?, ?, ?, ?, 'institute', ?, ?, '', ?, ?, ?, ?, ?, '', ?, ?, 'active', ?, ?, ?)`
    ).run(
      cardId,
      cardNo,
      verificationCode,
      adminUser.id,
      String(inst.admin_name || adminUser.name).trim().slice(0, 120),
      String(inst.admin_email || adminUser.email || '').trim().slice(0, 140),
      inst.id,
      inst.name,
      `${planLabel} · Official Campus`,
      'Institution Admin / Principal',
      String(inst.phone || '').trim().slice(0, 60),
      validFrom,
      validUntil,
      issuerUid,
      issuerName,
      now
    );

    cardRow = db.prepare('SELECT * FROM official_id_cards WHERE id = ?').get(cardId);
    createdIdCard = true;
  }

  if (createdCertificate || createdIdCard) {
    const parts: string[] = [];
    if (createdCertificate && certRow) parts.push(`Official Institution Certificate (${certRow.cert_no})`);
    if (createdIdCard && cardRow) parts.push(`Official Institute ID Card (${cardRow.card_no})`);

    createNotification(
      adminUser.id,
      'Official Institution Certificate & ID Card Issued',
      `Welcome to EDU by DeenJourney! Your ${parts.join(' and ')} ${
        parts.length > 1 ? 'have' : 'has'
      } been automatically generated and verified. View or print them anytime from your Overview or Plan Bills, Cert & IDs tab.`,
      'announcement'
    );

    writeAuditLog(
      issuerUid,
      'founder',
      'institute_welcome_credentials_auto_issued',
      'institute',
      inst.id,
      JSON.stringify({
        instituteId: inst.id,
        createdCertificate,
        certNo: certRow?.cert_no || null,
        createdIdCard,
        cardNo: cardRow?.card_no || null,
      })
    );
  }

  return {
    certificate: certRow ? serializeInstitutionCertificate(certRow) : null,
    idCard: cardRow ? serializeIdCard(cardRow) : null,
    createdCertificate,
    createdIdCard,
  };
}

// =========================================================================
// 0. ADMIN-ONLY DIRECTORY FOR ISSUING BILLS, CERTIFICATES & ID CARDS
// =========================================================================
billingCredentialsRouter.get('/directory', requireRole('founder'), (_req: AuthedRequest, res) => {
  const institutes: any[] = db
    .prepare(
      `SELECT id, name, admin_user_id, admin_name, admin_email, phone, address, plan, ai_daily_limit, status
       FROM institutes ORDER BY name ASC LIMIT 250`
    )
    .all();

  const teachers: any[] = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.institute_id, u.status, COALESCE(i.name, 'Independent Educator') AS institute_name
       FROM users u LEFT JOIN institutes i ON i.id = u.institute_id
       WHERE u.role = 'teacher'
       ORDER BY u.name ASC LIMIT 300`
    )
    .all();

  const students: any[] = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.institute_id, u.status, COALESCE(i.name, 'EDU by DeenJourney') AS institute_name
       FROM users u LEFT JOIN institutes i ON i.id = u.institute_id
       WHERE u.role = 'student'
       ORDER BY u.name ASC LIMIT 400`
    )
    .all();

  return res.json({
    institutes: institutes.map((i) => ({
      id: i.id,
      name: i.name,
      adminUserId: i.admin_user_id,
      adminName: i.admin_name || '',
      adminEmail: i.admin_email || '',
      phone: i.phone || '',
      address: i.address || '',
      plan: i.plan || 'free',
      aiDailyLimit: Number(i.ai_daily_limit || 150),
      status: i.status,
    })),
    teachers: teachers.map((t) => ({
      id: t.id,
      name: t.name,
      email: t.email,
      instituteId: t.institute_id || null,
      instituteName: t.institute_name,
      status: t.status,
    })),
    students: students.map((s) => ({
      id: s.id,
      name: s.name,
      email: s.email,
      instituteId: s.institute_id || null,
      instituteName: s.institute_name,
      status: s.status,
    })),
  });
});

// =========================================================================
// 1. INSTITUTION PLAN & CUSTOM PLAN BILLING (Founder -> School/Institute)
// =========================================================================
billingCredentialsRouter.get(
  '/plan-bills',
  requireRole('founder', 'institute'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    let rows: any[] = [];
    if (u.role === 'founder') {
      rows = db
        .prepare('SELECT * FROM institution_plan_bills ORDER BY created_at DESC LIMIT 250')
        .all();
    } else if (u.role === 'institute' && u.instituteId) {
      rows = db
        .prepare('SELECT * FROM institution_plan_bills WHERE institute_id = ? ORDER BY created_at DESC LIMIT 100')
        .all(u.instituteId);
    }

    const bills = rows.map(serializePlanBill);
    const summary = bills.reduce(
      (acc, b) => {
        if (b.status !== 'cancelled' && b.status !== 'requested') {
          acc.totalBilled += b.totalAmount;
          acc.totalCollected += b.paidAmount;
        }
        if (b.status === 'paid') acc.paidCount += 1;
        else if (b.status === 'requested') acc.requestedCount += 1;
        else if (b.status === 'unpaid' || b.status === 'partial') acc.unpaidCount += 1;
        return acc;
      },
      { totalBilled: 0, totalCollected: 0, paidCount: 0, unpaidCount: 0, requestedCount: 0 }
    );

    return res.json(
      filterSensitiveDataByRole(u, {
        bills,
        summary: {
          ...summary,
          totalPending: Math.max(0, summary.totalBilled - summary.totalCollected),
        },
      })
    );
  }
);

// Institution submits a Plan or Custom Plan purchase request for Founder billing
billingCredentialsRouter.post(
  '/plan-bills/request',
  requireRole('institute'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    if (!u.instituteId) {
      return res.status(400).json({ error: 'No institution linked to this account.' });
    }
    const inst: any = db.prepare('SELECT * FROM institutes WHERE id = ?').get(u.instituteId);
    if (!inst) return res.status(404).json({ error: 'Institution not found.' });

    const {
      planType = 'custom',
      planName = 'Custom Institution Plan',
      billingCycle = 'annual',
      maxTeachers = 30,
      maxStudents = 500,
      customFeatures = [],
      notes = '',
    } = req.body || {};

    const cleanPlanName = String(planName || '').trim().slice(0, 120);
    if (!cleanPlanName) {
      return res.status(400).json({ error: 'Plan name is required.' });
    }
    const cleanCycle = ['monthly', 'quarterly', 'annual', 'one_time', 'custom'].includes(billingCycle)
      ? billingCycle
      : 'annual';
    const featuresArr = Array.isArray(customFeatures)
      ? customFeatures.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 15)
      : String(customFeatures || '')
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean)
          .slice(0, 15);

    const id = `bill_${crypto.randomBytes(6).toString('hex')}`;
    const billNo = generateDocNumber('EDU-REQ');
    const now = Date.now();

    db.prepare(
      `INSERT INTO institution_plan_bills (
        id, bill_no, institute_id, institute_name, institute_email, institute_address, institute_phone,
        plan_type, plan_name, billing_cycle, custom_features_json, max_teachers, max_students, ai_daily_limit,
        subtotal_cents, discount_cents, tax_percent, tax_cents, total_cents, paid_cents, currency,
        status, notes, issued_by_uid, issued_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 'INR', 'requested', ?, ?, ?, ?)`
    ).run(
      id,
      billNo,
      inst.id,
      inst.name,
      inst.admin_email || u.email,
      inst.address || '',
      inst.phone || '',
      planType === 'standard' ? 'standard' : 'custom',
      cleanPlanName,
      cleanCycle,
      JSON.stringify(featuresArr),
      Math.max(1, Math.min(5000, Number(maxTeachers) || 30)),
      Math.max(1, Math.min(100000, Number(maxStudents) || 500)),
      Number(inst.ai_daily_limit || 300),
      String(notes || '').trim().slice(0, 600),
      u.uid,
      u.name,
      now
    );

    const founderUid = getFounderUid();
    if (founderUid) {
      createNotification(
        founderUid,
        `Plan Purchase Request: ${inst.name}`,
        `${inst.name} requested "${cleanPlanName}" (${cleanCycle}). Open Billing & Credentials to issue their official bill.`,
        'announcement'
      );
    }

    const row: any = db.prepare('SELECT * FROM institution_plan_bills WHERE id = ?').get(id);
    return res.status(201).json({ bill: serializePlanBill(row) });
  }
);

// Founder/Admin ONLY: Issue official Standard or Custom Plan Bill to an Institution
billingCredentialsRouter.post(
  '/plan-bills',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const {
      instituteId,
      planType = 'custom',
      planName = '',
      billingCycle = 'annual',
      customFeatures = [],
      maxTeachers = 30,
      maxStudents = 500,
      aiDailyLimit = 500,
      subtotal = 0,
      discount = 0,
      taxPercent = 0,
      currency = 'INR',
      status = 'unpaid',
      paymentMethod = '',
      paymentReference = '',
      validFrom = new Date().toISOString().slice(0, 10),
      validUntil = '',
      notes = '',
      autoIssueCertificate = false,
    } = req.body || {};

    if (!instituteId || !String(planName).trim()) {
      return res.status(400).json({ error: 'Institution and plan name are required.' });
    }
    const inst: any = db.prepare('SELECT * FROM institutes WHERE id = ?').get(String(instituteId));
    if (!inst) return res.status(404).json({ error: 'Selected institution not found.' });

    const subAmt = Math.max(0, Number(subtotal) || 0);
    const discAmt = Math.min(subAmt, Math.max(0, Number(discount) || 0));
    const taxPct = Math.max(0, Math.min(50, Number(taxPercent) || 0));
    const taxable = Math.max(0, subAmt - discAmt);
    const taxAmt = Math.round((taxable * taxPct) / 100);
    const totalAmt = taxable + taxAmt;
    const cleanStatus = ['unpaid', 'partial', 'paid'].includes(status) ? status : 'unpaid';
    const paidAmt = cleanStatus === 'paid' ? totalAmt : 0;
    const cleanCycle = ['monthly', 'quarterly', 'annual', 'one_time', 'custom'].includes(billingCycle)
      ? billingCycle
      : 'annual';
    const cleanCurrency = ['INR', 'USD', 'EUR', 'GBP', 'AED'].includes(String(currency).toUpperCase())
      ? String(currency).toUpperCase()
      : 'INR';

    const featuresArr = Array.isArray(customFeatures)
      ? customFeatures.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 20)
      : String(customFeatures || '')
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean)
          .slice(0, 20);

    const id = `bill_${crypto.randomBytes(6).toString('hex')}`;
    const billNo = generateDocNumber('EDU-BILL');
    const now = Date.now();
    const defaultValidUntil =
      validUntil ||
      new Date(now + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const cleanPlanName = String(planName).trim().slice(0, 140);
    const cleanAiLimit = Math.max(20, Math.min(50000, Number(aiDailyLimit) || 500));

    db.prepare(
      `INSERT INTO institution_plan_bills (
        id, bill_no, institute_id, institute_name, institute_email, institute_address, institute_phone,
        plan_type, plan_name, billing_cycle, custom_features_json, max_teachers, max_students, ai_daily_limit,
        subtotal_cents, discount_cents, tax_percent, tax_cents, total_cents, paid_cents, currency,
        status, payment_method, payment_reference, valid_from, valid_until, notes,
        issued_by_uid, issued_by_name, created_at, paid_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      billNo,
      inst.id,
      inst.name,
      inst.admin_email || '',
      inst.address || '',
      inst.phone || '',
      planType === 'standard' ? 'standard' : 'custom',
      cleanPlanName,
      cleanCycle,
      JSON.stringify(featuresArr),
      Math.max(1, Math.min(5000, Number(maxTeachers) || 30)),
      Math.max(1, Math.min(100000, Number(maxStudents) || 500)),
      cleanAiLimit,
      Math.round(subAmt * 100),
      Math.round(discAmt * 100),
      taxPct,
      Math.round(taxAmt * 100),
      Math.round(totalAmt * 100),
      Math.round(paidAmt * 100),
      cleanCurrency,
      cleanStatus,
      String(paymentMethod || '').trim().slice(0, 60),
      String(paymentReference || '').trim().slice(0, 100),
      String(validFrom || '').slice(0, 20),
      String(defaultValidUntil).slice(0, 20),
      String(notes || '').trim().slice(0, 800),
      u.uid,
      u.name,
      now,
      cleanStatus === 'paid' ? now : null
    );

    // Sync active plan & AI limit on the institution if paid
    if (cleanStatus === 'paid') {
      db.prepare('UPDATE institutes SET plan = ?, ai_daily_limit = ? WHERE id = ?').run(
        mapPlanTier(cleanPlanName, planType === 'standard' ? 'standard' : 'custom'),
        cleanAiLimit,
        inst.id
      );
    }

    // Optional 1-click Official Partner Certificate issuance alongside the bill
    let issuedCert: any = null;
    if (autoIssueCertificate) {
      const certId = `cert_${crypto.randomBytes(6).toString('hex')}`;
      const certNo = generateDocNumber('EDU-CERT');
      const vCode = generateCode('VRF', 6);
      const certSummary = `This certifies that ${inst.name} is an officially verified Partner Institution on EDU by DeenJourney licensed under the ${cleanPlanName} (${cleanCycle}).`;
      db.prepare(
        `INSERT INTO institution_certificates (
          id, cert_no, verification_code, institute_id, institute_name, principal_name,
          institute_address, bill_id, certificate_title, plan_name, summary_text,
          valid_from, valid_until, issued_by_uid, issued_by_name, status, issued_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Official Partner Institution & Plan Certificate', ?, ?, ?, ?, ?, ?, 'active', ?)`
      ).run(
        certId,
        certNo,
        vCode,
        inst.id,
        inst.name,
        inst.admin_name || '',
        inst.address || '',
        id,
        cleanPlanName,
        certSummary,
        String(validFrom || '').slice(0, 20),
        String(defaultValidUntil).slice(0, 20),
        u.uid,
        u.name,
        now
      );
      issuedCert = serializeInstitutionCertificate(
        db.prepare('SELECT * FROM institution_certificates WHERE id = ?').get(certId)
      );
    }

    if (inst.admin_user_id) {
      createNotification(
        inst.admin_user_id,
        `Official Plan Bill Issued: ${billNo}`,
        `Founder issued "${cleanPlanName}" bill (${cleanCurrency} ${totalAmt.toLocaleString()}) — Status: ${cleanStatus.toUpperCase()}.${issuedCert ? ' Your official EDU by DeenJourney Certificate is also ready!' : ''}`,
        'announcement'
      );
    }

    writeAuditLog(
      u.uid,
      u.role,
      'plan_bill_issued',
      'institution_plan_bill',
      id,
      JSON.stringify({
        billNo,
        instituteId: inst.id,
        totalAmt,
        status: cleanStatus,
      })
    );

    const created: any = db.prepare('SELECT * FROM institution_plan_bills WHERE id = ?').get(id);
    return res.status(201).json({
      bill: serializePlanBill(created),
      certificate: issuedCert,
    });
  }
);

// Founder/Admin ONLY: Update plan bill status / payment / custom pricing
billingCredentialsRouter.patch(
  '/plan-bills/:id',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const id = String(req.params.id || '');
    const row: any = db.prepare('SELECT * FROM institution_plan_bills WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Plan bill not found.' });

    const {
      status,
      subtotal,
      discount,
      taxPercent,
      paidAmount,
      paymentMethod,
      paymentReference,
      validFrom,
      validUntil,
      notes,
      planName,
      aiDailyLimit,
    } = req.body || {};

    const nextSub = subtotal !== undefined ? Math.max(0, Number(subtotal) || 0) : Math.round(Number(row.subtotal_cents || 0) / 100);
    const nextDisc = discount !== undefined ? Math.min(nextSub, Math.max(0, Number(discount) || 0)) : Math.round(Number(row.discount_cents || 0) / 100);
    const nextTaxPct = taxPercent !== undefined ? Math.max(0, Math.min(50, Number(taxPercent) || 0)) : Number(row.tax_percent || 0);
    const taxable = Math.max(0, nextSub - nextDisc);
    const nextTaxAmt = Math.round((taxable * nextTaxPct) / 100);
    const nextTotal = taxable + nextTaxAmt;

    const nextStatus =
      status && ['requested', 'unpaid', 'partial', 'paid', 'cancelled'].includes(status)
        ? status
        : row.status;

    const nextPaid =
      nextStatus === 'paid'
        ? nextTotal
        : paidAmount !== undefined
        ? Math.min(nextTotal, Math.max(0, Number(paidAmount) || 0))
        : Math.round(Number(row.paid_cents || 0) / 100);

    const nextPlanName = planName ? String(planName).trim().slice(0, 140) : row.plan_name;
    const nextAiLimit = aiDailyLimit !== undefined ? Math.max(20, Math.min(50000, Number(aiDailyLimit) || 300)) : Number(row.ai_daily_limit || 300);
    const nextBillNo = row.status === 'requested' && nextStatus !== 'requested' && String(row.bill_no).startsWith('EDU-REQ')
      ? generateDocNumber('EDU-BILL')
      : row.bill_no;
    const now = Date.now();

    db.prepare(
      `UPDATE institution_plan_bills SET
        bill_no = ?, plan_name = ?, ai_daily_limit = ?,
        subtotal_cents = ?, discount_cents = ?, tax_percent = ?, tax_cents = ?,
        total_cents = ?, paid_cents = ?, status = ?,
        payment_method = ?, payment_reference = ?, valid_from = ?, valid_until = ?,
        notes = ?, paid_at = ?
       WHERE id = ?`
    ).run(
      nextBillNo,
      nextPlanName,
      nextAiLimit,
      Math.round(nextSub * 100),
      Math.round(nextDisc * 100),
      nextTaxPct,
      Math.round(nextTaxAmt * 100),
      Math.round(nextTotal * 100),
      Math.round(nextPaid * 100),
      nextStatus,
      paymentMethod !== undefined ? String(paymentMethod).trim().slice(0, 60) : row.payment_method,
      paymentReference !== undefined ? String(paymentReference).trim().slice(0, 100) : row.payment_reference,
      validFrom !== undefined ? String(validFrom).slice(0, 20) : row.valid_from,
      validUntil !== undefined ? String(validUntil).slice(0, 20) : row.valid_until,
      notes !== undefined ? String(notes).trim().slice(0, 800) : row.notes,
      nextStatus === 'paid' ? row.paid_at || now : row.paid_at,
      id
    );

    if (nextStatus === 'paid') {
      db.prepare('UPDATE institutes SET plan = ?, ai_daily_limit = ? WHERE id = ?').run(
        mapPlanTier(nextPlanName, String(row.plan_type || 'custom')),
        nextAiLimit,
        row.institute_id
      );
      const inst: any = db.prepare('SELECT admin_user_id FROM institutes WHERE id = ?').get(row.institute_id);
      if (inst?.admin_user_id) {
        createNotification(
          inst.admin_user_id,
          `Plan Payment Confirmed: ${nextBillNo}`,
          `Your "${nextPlanName}" bill is now marked PAID and your plan is active.`,
          'announcement'
        );
      }
    }

    writeAuditLog(
      u.uid,
      u.role,
      'plan_bill_updated',
      'institution_plan_bill',
      id,
      JSON.stringify({
        status: nextStatus,
        total: nextTotal,
      })
    );

    const updated: any = db.prepare('SELECT * FROM institution_plan_bills WHERE id = ?').get(id);
    return res.json({ bill: serializePlanBill(updated) });
  }
);

billingCredentialsRouter.delete(
  '/plan-bills/:id',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    const row: any = db.prepare('SELECT id FROM institution_plan_bills WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Plan bill not found.' });
    db.prepare('DELETE FROM institution_plan_bills WHERE id = ?').run(id);
    return res.json({ ok: true });
  }
);

// =========================================================================
// 2. OFFICIAL INSTITUTION CERTIFICATES (Founder/Admin ONLY Issuance)
// =========================================================================
billingCredentialsRouter.get(
  '/institution-certificates',
  requireRole('founder', 'institute'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    if (u.role === 'institute' && u.instituteId) {
      ensureInstituteWelcomeCredentials(u.instituteId);
    }
    const rows: any[] =
      u.role === 'founder'
        ? db.prepare('SELECT * FROM institution_certificates ORDER BY issued_at DESC LIMIT 250').all()
        : u.instituteId
        ? db
            .prepare('SELECT * FROM institution_certificates WHERE institute_id = ? ORDER BY issued_at DESC LIMIT 100')
            .all(u.instituteId)
        : [];

    return res.json(
      filterSensitiveDataByRole(u, {
        certificates: rows.map(serializeInstitutionCertificate),
      })
    );
  }
);

billingCredentialsRouter.post(
  '/institution-certificates',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const {
      instituteId,
      billId = null,
      certificateTitle = 'Official Partner Institution & Plan Certificate',
      planName = '',
      principalName = '',
      instituteAddress = '',
      summaryText = '',
      validFrom = new Date().toISOString().slice(0, 10),
      validUntil = '',
    } = req.body || {};

    if (!instituteId) {
      return res.status(400).json({ error: 'Please select an institution.' });
    }
    const inst: any = db.prepare('SELECT * FROM institutes WHERE id = ?').get(String(instituteId));
    if (!inst) return res.status(404).json({ error: 'Institution not found.' });

    const now = Date.now();
    const id = `cert_${crypto.randomBytes(6).toString('hex')}`;
    const certNo = generateDocNumber('EDU-CERT');
    const verificationCode = generateCode('VRF', 6);
    const resolvedPlan = String(planName || inst.plan || 'Academy Plan').trim().slice(0, 120);
    const resolvedPrincipal = String(principalName || inst.admin_name || '').trim().slice(0, 120);
    const resolvedAddress = String(instituteAddress || inst.address || '').trim().slice(0, 240);
    const resolvedValidUntil =
      String(validUntil || '').trim() ||
      new Date(now + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const resolvedSummary =
      String(summaryText || '').trim().slice(0, 600) ||
      `This certifies that ${inst.name} is an officially recognized Partner Institution on EDU by DeenJourney under the ${resolvedPlan}.`;

    db.prepare(
      `INSERT INTO institution_certificates (
        id, cert_no, verification_code, institute_id, institute_name, principal_name,
        institute_address, bill_id, certificate_title, plan_name, summary_text,
        valid_from, valid_until, issued_by_uid, issued_by_name, status, issued_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
    ).run(
      id,
      certNo,
      verificationCode,
      inst.id,
      inst.name,
      resolvedPrincipal,
      resolvedAddress,
      billId ? String(billId) : null,
      String(certificateTitle || 'Official Partner Institution & Plan Certificate').trim().slice(0, 140),
      resolvedPlan,
      resolvedSummary,
      String(validFrom || '').slice(0, 20),
      resolvedValidUntil.slice(0, 20),
      u.uid,
      u.name,
      now
    );

    if (inst.admin_user_id) {
      createNotification(
        inst.admin_user_id,
        `Official Certificate Issued: ${certNo}`,
        `Founder issued "${String(certificateTitle).slice(0, 80)}" for ${inst.name}. View & print it in Plan Billing & Certificates.`,
        'announcement'
      );
    }

    writeAuditLog(
      u.uid,
      u.role,
      'institution_certificate_issued',
      'institution_certificate',
      id,
      JSON.stringify({
        certNo,
        instituteId: inst.id,
      })
    );

    const created: any = db.prepare('SELECT * FROM institution_certificates WHERE id = ?').get(id);
    return res.status(201).json({ certificate: serializeInstitutionCertificate(created) });
  }
);

billingCredentialsRouter.patch(
  '/institution-certificates/:id',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    const row: any = db.prepare('SELECT * FROM institution_certificates WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Certificate not found.' });

    const { status, validUntil, summaryText, certificateTitle } = req.body || {};
    const nextStatus = status === 'revoked' ? 'revoked' : status === 'active' ? 'active' : row.status;

    db.prepare(
      `UPDATE institution_certificates SET status = ?, valid_until = ?, summary_text = ?, certificate_title = ? WHERE id = ?`
    ).run(
      nextStatus,
      validUntil !== undefined ? String(validUntil).slice(0, 20) : row.valid_until,
      summaryText !== undefined ? String(summaryText).trim().slice(0, 600) : row.summary_text,
      certificateTitle !== undefined ? String(certificateTitle).trim().slice(0, 140) : row.certificate_title,
      id
    );

    const updated: any = db.prepare('SELECT * FROM institution_certificates WHERE id = ?').get(id);
    return res.json({ certificate: serializeInstitutionCertificate(updated) });
  }
);

billingCredentialsRouter.delete(
  '/institution-certificates/:id',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    const row: any = db.prepare('SELECT id FROM institution_certificates WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Certificate not found.' });
    db.prepare('DELETE FROM institution_certificates WHERE id = ?').run(id);
    return res.json({ ok: true });
  }
);

// =========================================================================
// 3. OFFICIAL APP ID CARDS (Student & Teacher — Admin/Founder ONLY Creation!)
// =========================================================================
billingCredentialsRouter.get(
  '/id-cards',
  requireRole('founder', 'institute', 'teacher', 'student'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const filterRole = String(req.query.cardRole || '').trim();
    const validFilterRole =
      filterRole === 'student' || filterRole === 'teacher' || filterRole === 'institute'
        ? filterRole
        : '';
    let rows: any[] = [];

    if (u.role === 'founder') {
      rows = validFilterRole
        ? db
            .prepare('SELECT * FROM official_id_cards WHERE card_role = ? ORDER BY issued_at DESC LIMIT 300')
            .all(validFilterRole)
        : db.prepare('SELECT * FROM official_id_cards ORDER BY issued_at DESC LIMIT 300').all();
    } else if (u.role === 'institute') {
      // Auto-ensure the logged-in institution has its Official Institute Admin ID Card & Certificate
      if (u.instituteId) {
        ensureInstituteWelcomeCredentials(u.instituteId);
        rows = validFilterRole
          ? db
              .prepare(
                'SELECT * FROM official_id_cards WHERE institute_id = ? AND card_role = ? ORDER BY issued_at DESC LIMIT 300'
              )
              .all(u.instituteId, validFilterRole)
          : db
              .prepare(
                `SELECT * FROM official_id_cards
                 WHERE institute_id = ?
                 ORDER BY CASE WHEN card_role = 'institute' THEN 0 ELSE 1 END, issued_at DESC
                 LIMIT 300`
              )
              .all(u.instituteId);
      }
    } else if (u.role === 'teacher') {
      // Teachers strictly see ONLY their own Teacher ID card(s)
      rows = db
        .prepare("SELECT * FROM official_id_cards WHERE user_id = ? AND card_role = 'teacher' ORDER BY issued_at DESC LIMIT 10")
        .all(u.uid);
    } else if (u.role === 'student') {
      // Students strictly see ONLY their own Student ID card(s)
      rows = db
        .prepare("SELECT * FROM official_id_cards WHERE user_id = ? AND card_role = 'student' ORDER BY issued_at DESC LIMIT 10")
        .all(u.uid);
    }

    return res.json(
      filterSensitiveDataByRole(u, {
        cards: rows.map(serializeIdCard),
        canCreate: u.role === 'founder',
      })
    );
  }
);

// STRICTLY Founder/Admin ONLY: Issue Official Institute, Teacher, or Student ID Card
billingCredentialsRouter.post(
  '/id-cards',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const {
      userId,
      departmentOrGrade = '',
      designationOrRoll = '',
      emergencyContact = '',
      bloodGroup = '',
      photoUrl = '',
      validFrom = new Date().toISOString().slice(0, 10),
      validUntil = '',
    } = req.body || {};

    if (!userId) {
      return res.status(400).json({ error: 'Please select an institute, teacher, or student account.' });
    }

    const target: any = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.institute_id,
                COALESCE(i.name, CASE WHEN u.role = 'teacher' THEN 'Independent Educator' ELSE 'EDU by DeenJourney' END) AS institute_name
         FROM users u LEFT JOIN institutes i ON i.id = u.institute_id
         WHERE u.id = ?`
      )
      .get(String(userId));

    if (!target) {
      return res.status(404).json({ error: 'Selected user account not found.' });
    }
    if (target.role !== 'student' && target.role !== 'teacher' && target.role !== 'institute') {
      return res.status(400).json({
        error: 'Official App ID Cards can only be issued to Institution, Teacher, or Student accounts.',
      });
    }

    const cardRole: 'student' | 'teacher' | 'institute' = target.role;
    const now = Date.now();
    const id = `idc_${crypto.randomBytes(6).toString('hex')}`;
    const cardNo = generateDocNumber(
      cardRole === 'institute' ? 'EDU-INS' : cardRole === 'teacher' ? 'EDU-TCH' : 'EDU-STU'
    );
    const verificationCode = generateCode(
      cardRole === 'institute' ? 'IDI' : cardRole === 'teacher' ? 'IDT' : 'IDS',
      6
    );
    const resolvedValidUntil =
      String(validUntil || '').trim() ||
      new Date(now + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const safePhoto = sanitizeCardPhotoUrl(photoUrl);

    const roleLabel =
      cardRole === 'institute' ? 'Institution' : cardRole === 'teacher' ? 'Teacher' : 'Student';
    const defaultDept =
      cardRole === 'institute'
        ? target.institute_name
        : cardRole === 'teacher'
        ? 'Academic Faculty'
        : 'Enrolled Student';
    const defaultDesig =
      cardRole === 'institute'
        ? 'Institution Admin / Principal'
        : cardRole === 'teacher'
        ? 'Verified Educator'
        : `ID-${cardNo.slice(-4)}`;

    db.prepare(
      `INSERT INTO official_id_cards (
        id, card_no, verification_code, user_id, card_role, holder_name, holder_email,
        photo_url, institute_id, institute_name, department_or_grade, designation_or_roll,
        emergency_contact, blood_group, valid_from, valid_until, status,
        issued_by_uid, issued_by_name, issued_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
    ).run(
      id,
      cardNo,
      verificationCode,
      target.id,
      cardRole,
      target.name,
      target.email || '',
      safePhoto,
      target.institute_id || null,
      target.institute_name,
      String(departmentOrGrade || defaultDept).trim().slice(0, 100),
      String(designationOrRoll || defaultDesig).trim().slice(0, 100),
      String(emergencyContact || '').trim().slice(0, 60),
      String(bloodGroup || '').trim().slice(0, 12),
      String(validFrom || '').slice(0, 20),
      resolvedValidUntil.slice(0, 20),
      u.uid,
      u.name,
      now
    );

    createNotification(
      target.id,
      `Official ${roleLabel} ID Card Issued`,
      `Admin issued your official EDU by DeenJourney ${roleLabel} ID Card (${cardNo}). View and print it from your dashboard.`,
      'announcement'
    );

    writeAuditLog(
      u.uid,
      u.role,
      'official_id_card_issued',
      'official_id_card',
      id,
      JSON.stringify({
        cardNo,
        targetUserId: target.id,
        cardRole,
      })
    );

    const created: any = db.prepare('SELECT * FROM official_id_cards WHERE id = ?').get(id);
    return res.status(201).json({ card: serializeIdCard(created) });
  }
);

// Scoped Institute Admin portrait/logo upload for their OWN official Institute ID Card only
billingCredentialsRouter.patch(
  '/id-cards/:id/photo',
  requireRole('institute', 'founder'),
  (req: AuthedRequest, res) => {
    const u = req.authUser!;
    const id = String(req.params.id || '');
    const row: any = db.prepare('SELECT * FROM official_id_cards WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'ID Card not found.' });

    if (
      u.role === 'institute' &&
      (row.user_id !== u.uid || row.card_role !== 'institute' || row.institute_id !== u.instituteId)
    ) {
      return res.status(403).json({
        error: 'You can only update the portrait photo on your own Official Institution ID Card.',
      });
    }

    const safePhoto = sanitizeCardPhotoUrl(req.body?.photoUrl);
    if (!safePhoto) {
      return res.status(400).json({ error: 'Please provide a valid uploaded photo URL.' });
    }

    db.prepare('UPDATE official_id_cards SET photo_url = ? WHERE id = ?').run(safePhoto, id);
    const updated: any = db.prepare('SELECT * FROM official_id_cards WHERE id = ?').get(id);
    return res.json({ card: serializeIdCard(updated) });
  }
);

billingCredentialsRouter.patch(
  '/id-cards/:id',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    const row: any = db.prepare('SELECT * FROM official_id_cards WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'ID Card not found.' });

    const {
      status,
      departmentOrGrade,
      designationOrRoll,
      emergencyContact,
      bloodGroup,
      validUntil,
      photoUrl,
      invalidationReason,
    } = req.body || {};

    const nextStatus = status === 'revoked' ? 'revoked' : status === 'active' ? 'active' : row.status;
    const nextPhoto = photoUrl !== undefined ? sanitizeCardPhotoUrl(photoUrl) : row.photo_url;
    const nextReason =
      nextStatus === 'revoked'
        ? String(invalidationReason || row.invalidation_reason || 'Revoked by Platform Admin').trim().slice(0, 240)
        : '';
    const nextInvalidatedAt = nextStatus === 'revoked' ? row.invalidated_at || Date.now() : null;

    db.prepare(
      `UPDATE official_id_cards SET
        status = ?, department_or_grade = ?, designation_or_roll = ?,
        emergency_contact = ?, blood_group = ?, valid_until = ?, photo_url = ?,
        invalidation_reason = ?, invalidated_at = ?
       WHERE id = ?`
    ).run(
      nextStatus,
      departmentOrGrade !== undefined ? String(departmentOrGrade).trim().slice(0, 100) : row.department_or_grade,
      designationOrRoll !== undefined ? String(designationOrRoll).trim().slice(0, 100) : row.designation_or_roll,
      emergencyContact !== undefined ? String(emergencyContact).trim().slice(0, 60) : row.emergency_contact,
      bloodGroup !== undefined ? String(bloodGroup).trim().slice(0, 12) : row.blood_group,
      validUntil !== undefined ? String(validUntil).slice(0, 20) : row.valid_until,
      nextPhoto,
      nextReason,
      nextInvalidatedAt,
      id
    );

    const updated: any = db.prepare('SELECT * FROM official_id_cards WHERE id = ?').get(id);
    return res.json({ card: serializeIdCard(updated) });
  }
);

billingCredentialsRouter.delete(
  '/id-cards/:id',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    const row: any = db.prepare('SELECT id FROM official_id_cards WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'ID Card not found.' });
    db.prepare('DELETE FROM official_id_cards WHERE id = ?').run(id);
    return res.json({ ok: true });
  }
);

export { billingCredentialsRouter };
