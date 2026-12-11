import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  db,
  SCHOLARSHIP_DOCS_DIR,
  createNotification,
  writeAuditLog,
} from './database';
import {
  optionalAuth,
  requireRole,
  createRateLimiter,
  resolveSafeFilePath,
  sanitizeHttpUrl,
  signMediaToken,
  verifyMediaToken,
  type AuthedRequest,
} from './auth';
import type {
  FeeCalculatorConfig,
  PublicFaqItem,
  PublicFaqCategory,
  PublicFaqActionView,
  ScholarshipProgramConfig,
  ScholarshipApplication,
  ScholarshipStatus,
  NadakacheriVerifyStatus,
  SiteContentConfig,
  TrialDemoSlotConfig,
} from '../src/types';

export const DEFAULT_FEE_CALCULATOR_CONFIG: FeeCalculatorConfig = {
  currencySymbol: '₹',
  heading: 'Estimate monthly tuition & installment plans',
  subheading:
    'Pick your subjects, delivery mode, and plan duration to preview multi-subject bundle savings and flexible payment schedules.',
  bundle2DiscountPct: 8,
  bundle4DiscountPct: 15,
  subjects: [
    {
      id: 'mathematics',
      name: 'Mathematics',
      detail: 'Step-by-step AI solver, geometry & exam drills',
      monthlyFee: 900,
    },
    {
      id: 'science',
      name: 'Science (Phy · Chem · Bio)',
      detail: 'Virtual Science Lab, diagrams & concept notes',
      monthlyFee: 950,
    },
    {
      id: 'english',
      name: 'English & Communication',
      detail: 'Grammar, reading comprehension & structured writing',
      monthlyFee: 700,
    },
    {
      id: 'arabic_deen',
      name: 'Arabic & Islamic Studies',
      detail: 'Guided curriculum, Tajweed & structured lessons',
      monthlyFee: 800,
    },
    {
      id: 'social_science',
      name: 'Social Science',
      detail: 'History, geography, civics & visual revision',
      monthlyFee: 650,
    },
    {
      id: 'computer_science',
      name: 'Computer Science',
      detail: 'Logical thinking, coding basics & projects',
      monthlyFee: 900,
    },
  ],
  modes: [
    { id: 'online', label: 'Online Live', monthlyAddon: 0, note: 'Live whiteboard + Meet' },
    { id: 'offline', label: 'Offline Campus', monthlyAddon: 250, note: 'Physical room + Smart Board' },
    { id: 'hybrid', label: 'Hybrid (Both)', monthlyAddon: 350, note: 'Online + Offline access' },
  ],
  terms: [
    { months: 1, label: '1 Month', discountPct: 0, allowedInstallments: [1] },
    { months: 3, label: '3 Months', discountPct: 5, allowedInstallments: [1, 2, 3] },
    { months: 6, label: '6 Months', discountPct: 10, allowedInstallments: [1, 2, 3, 6] },
    { months: 12, label: '12 Months', discountPct: 15, allowedInstallments: [1, 2, 4, 6, 12] },
  ],
  concessions: [
    { id: 'none', label: 'Standard', discountPct: 0 },
    { id: 'sibling', label: 'Sibling (10%)', discountPct: 10 },
    { id: 'merit', label: 'Merit (15%)', discountPct: 15 },
    { id: 'scholarship_50', label: 'Middle-Class Scholarship (50%)', discountPct: 50 },
  ],
};

export const FAQ_CATEGORY_LABELS: Record<PublicFaqCategory, string> = {
  courses: 'Courses & Teaching',
  schedules: 'Schedules & Attendance',
  certificates: 'Certificates & ID Cards',
  scholarships: 'Scholarships & Fees',
};

export const DEFAULT_FAQ_ITEMS: PublicFaqItem[] = [
  {
    id: 'course-modes',
    category: 'courses',
    categoryLabel: 'Courses & Teaching',
    question: 'Does EDU by DeenJourney support both online and offline classroom courses?',
    answer:
      'Yes. Institutions and teachers can run fully Online classes (with Google Meet video links and live collaborative boards), fully Offline campus classes (with physical room numbers, batch timings, and fullscreen Smart Board mode for projectors or interactive displays), or a Hybrid combination of both under one unified platform.',
  },
  {
    id: 'course-tools',
    category: 'courses',
    categoryLabel: 'Courses & Teaching',
    question: 'What teaching tools are included inside each course classroom?',
    answer:
      'Every approved classroom includes the multi-surface Smart Whiteboard (whiteboard, green chalkboard, slate, and coordinate grids), geometry tools (ruler, protractor, compass, 3D solids, graph plotter), AI Mathematics Solver & Teaching Assistant, Explain PPT & PDF Studio, Virtual Science Lab, and automatic homework creation and grading.',
  },
  {
    id: 'course-plans-activation',
    category: 'courses',
    categoryLabel: 'Courses & Teaching',
    question: 'How do free and paid course plans work without online payment gateways?',
    answer:
      'You can start immediately on the Free plan at zero cost. When your school or academy needs a paid or custom plan, simply select your preferred plan to message the Founder directly on WhatsApp (+91 90366 98144 or +91 99167 98144) or by email. Once details are settled personally, your plan and official Founder invoice are activated directly from Founder Admin.',
    action: {
      label: 'Explore Plans & Pricing',
      targetView: 'pricing',
    },
  },
  {
    id: 'course-enrollment-approval',
    category: 'courses',
    categoryLabel: 'Courses & Teaching',
    question: 'How do institutions, teachers, and students get approved to join courses?',
    answer:
      'To keep every academy safe and verified, registrations follow a structured approval workflow: Institutions are verified by the Founder, Teachers are verified by their Institution Admin and Founder, and Students complete a 3-stage verification (Teacher, Institution Admin, and Founder). You can check real-time status anytime using your Tracking ID and password.',
    action: {
      label: 'Open Approval Tracker',
      targetView: 'track_approval',
    },
  },
  {
    id: 'schedule-timetables',
    category: 'schedules',
    categoryLabel: 'Schedules & Attendance',
    question: 'How are class schedules, batch timings, and offline rooms organized?',
    answer:
      'Teachers and Institution Admins can create structured weekly timetables and attach exact schedules to each classroom. Online classes store live session dates and Google Meet links, while Offline classes display campus room numbers (for example, Room 204 · Ground Floor) and batch timings directly inside student and teacher dashboards.',
  },
  {
    id: 'schedule-attendance',
    category: 'schedules',
    categoryLabel: 'Schedules & Attendance',
    question: 'How is attendance tracked for online and offline sessions?',
    answer:
      'During live studio sessions, student presence and session duration are recorded automatically against the teacher’s late threshold. For physical offline batches or adjustments, teachers can mark or edit Present, Late, Absent, or Excused attendance manually and export monthly reports as CSV or PDF.',
  },
  {
    id: 'schedule-recordings',
    category: 'schedules',
    categoryLabel: 'Schedules & Attendance',
    question: 'What happens if a student misses a scheduled live class?',
    answer:
      'Teachers can record whiteboard explanations with voice narration and save lessons directly to the Classroom Recordings Library or Google Drive, alongside board snapshots, AI-generated study notes, and downloadable handouts so students can catch up on missed schedules anytime.',
  },
  {
    id: 'schedule-parent-tracking',
    category: 'schedules',
    categoryLabel: 'Schedules & Attendance',
    question: 'Can parents check their child’s class schedule, attendance, and progress?',
    answer:
      'Yes. Each approved student receives a unique Parent Access Key. Parents can sign in through the Student & Parent Portal in read-only mode to view attendance history, homework grades, timetable schedules, report cards, and teacher digests without needing a separate full account.',
  },
  {
    id: 'cert-issuance',
    category: 'certificates',
    categoryLabel: 'Certificates & ID Cards',
    question: 'Who issues official Institution Certificates and Student/Teacher Photo ID Cards?',
    answer:
      'Official EDU by DeenJourney Institution Affiliation Certificates (featuring the app emblem, institution details, and scannable verification QR code) as well as Official Student and Teacher Photo ID Cards are issued and managed exclusively by the Platform Founder/Admin to prevent unauthorized or forged credentials.',
  },
  {
    id: 'cert-qr-verify',
    category: 'certificates',
    categoryLabel: 'Certificates & ID Cards',
    question: 'How can anyone verify a certificate or scan its QR code?',
    answer:
      'Every verified certificate displays a unique Certificate Number and an embedded QR code linking straight to our public verification portal. Scanning the QR code or entering the certificate code on the Verify Certificate page instantly confirms authenticity, issuing details, and current validity status.',
    action: {
      label: 'Verify a Certificate',
      targetView: 'verify_cert',
    },
  },
  {
    id: 'cert-id-invalidation',
    category: 'certificates',
    categoryLabel: 'Certificates & ID Cards',
    question: 'What happens to a Student or Teacher ID Card if they leave or deactivate their account?',
    answer:
      'ID card validity is synced live with account membership. If an institution removes a student or teacher—or if the user deactivates their own account—their Official Photo ID Card is immediately marked INVALID in both the Approval Tracker and the public ID Card Verification portal.',
    action: {
      label: 'Verify an ID Card',
      targetView: 'verify_id',
    },
  },
  {
    id: 'scholarship-nadakacheri',
    category: 'scholarships',
    categoryLabel: 'Scholarships & Fees',
    question: 'How can middle-class students apply for a Founder Scholarship?',
    answer:
      'Deserving middle-class students can apply online through the Scholarships page by submitting their valid Income & Caste Certificate (with Nadakacheri RD Number) and Aadhaar Card copy. Our Founder personally verifies the RD Number on the official Nadakacheri portal and approves 25% to 100% tuition fee scholarships.',
    action: {
      label: 'Apply for Scholarship',
      targetView: 'scholarships',
    },
  },
];

export const DEFAULT_SCHOLARSHIP_CONFIG: ScholarshipProgramConfig = {
  enabled: true,
  programTitle: 'DeenJourney Middle-Class Student Scholarship',
  programSubtitle:
    'Financial tuition support personally verified and awarded by the Founder for deserving middle-class and economically weaker students.',
  targetGroupLabel: 'Middle-Class & Economically Weaker Students',
  maxAnnualIncome: 300000,
  minAcademicPct: 50,
  eligibleCategories: [
    'Category 2A (OBC)',
    'Category 2B (Minority / Muslim)',
    'Category 3A / 3B',
    'SC / ST',
    'Category 1',
    'General (EWS / Middle Class)',
  ],
  requireIncomeCasteCert: true,
  requireAadhaarCard: true,
  nadakacheriPortalUrl: 'https://nadakacheri.karnataka.gov.in/',
  nadakacheriInstructions:
    'Upload a clear scan/photo of your valid Income & Caste Certificate showing the Nadakacheri RD Number (e.g., RD0038XXXXXXXXX) along with your Aadhaar Card. The Founder Admin verifies every certificate directly on the official Nadakacheri portal before approving the scholarship waiver.',
  tiers: [
    {
      id: 'tier-100',
      name: 'Full Fee Waiver (BPL / Extreme Need)',
      waiverPct: 100,
      maxAnnualIncome: 100000,
      description: '100% tuition fee waiver for families with annual income up to ₹1,00,000.',
    },
    {
      id: 'tier-75',
      name: 'High Support Scholarship',
      waiverPct: 75,
      maxAnnualIncome: 180000,
      description: '75% tuition fee waiver for families with annual income up to ₹1,80,000.',
    },
    {
      id: 'tier-50',
      name: 'Middle-Class Merit & Need Grant',
      waiverPct: 50,
      maxAnnualIncome: 250000,
      description: '50% tuition fee waiver for families with annual income up to ₹2,50,000.',
    },
    {
      id: 'tier-25',
      name: 'Middle-Class Assistance Grant',
      waiverPct: 25,
      maxAnnualIncome: 300000,
      description: '25% tuition fee waiver for families with annual income up to ₹3,00,000.',
    },
  ],
};

const ALLOWED_SCHOLARSHIP_DOC_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.pdf']);
const ALLOWED_FAQ_CATEGORIES = new Set<PublicFaqCategory>([
  'courses',
  'schedules',
  'certificates',
  'scholarships',
]);
const ALLOWED_FAQ_VIEWS = new Set<PublicFaqActionView>([
  'pricing',
  'verify_cert',
  'verify_id',
  'track_approval',
  'contact',
  'scholarships',
  'fee_calculator',
  'free_classes',
]);

function savePrivateScholarshipDocument(
  fileName: string,
  dataBase64: string,
  prefix: 'inc' | 'adh'
): { storedName: string; safeName: string } {
  const rawExt = path.extname(String(fileName || '')).toLowerCase();
  if (!ALLOWED_SCHOLARSHIP_DOC_EXTS.has(rawExt)) {
    throw new Error('Unsupported document type. Please upload PDF, JPG, PNG, or WEBP only.');
  }
  const cleaned = String(dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.byteLength === 0 || buf.byteLength > 10 * 1024 * 1024) {
    throw new Error('Each uploaded document must be between 1 byte and 10 MB.');
  }
  const storedName = `${prefix}_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${rawExt}`;
  const fullPath = resolveSafeFilePath(SCHOLARSHIP_DOCS_DIR, storedName);
  if (!fullPath) throw new Error('Invalid document path.');
  fs.writeFileSync(fullPath, buf);
  return {
    storedName,
    safeName: path.basename(String(fileName || storedName)).slice(0, 120),
  };
}

function maskAadhaarNumber(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length !== 12) return '';
  return `XXXX-XXXX-${digits.slice(8)}`;
}

function getStoredSettingJson<T>(key: string, fallback: T): T {
  try {
    const row: any = db.prepare('SELECT value FROM platform_settings WHERE key = ?').get(key);
    if (row?.value) {
      return JSON.parse(row.value) as T;
    }
  } catch {
    // fallback to default
  }
  return fallback;
}

function saveStoredSettingJson(key: string, value: unknown) {
  db.prepare(
    'INSERT INTO platform_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, JSON.stringify(value));
}

function serializeScholarshipRow(
  r: any,
  includeSignedDocUrls: boolean
): ScholarshipApplication {
  const incomeFile = String(r.income_caste_doc_file || '');
  const aadhaarFile = String(r.aadhaar_doc_file || '');

  return {
    id: r.id,
    applicationCode: r.application_code,
    awardCode: r.award_code || '',
    source: r.source === 'founder_direct' ? 'founder_direct' : 'student_application',
    studentUid: r.student_uid || null,
    studentName: r.student_name,
    studentEmail: r.student_email || '',
    studentPhone: r.student_phone || '',
    guardianName: r.guardian_name || '',
    dateOfBirth: r.date_of_birth || '',
    instituteOrSchool: r.institute_or_school || '',
    gradeOrCourse: r.grade_or_course || '',
    previousPercentage: Number(r.previous_percentage || 0),
    annualFamilyIncome: Number(r.annual_family_income || 0),
    casteCategory: r.caste_category || '',
    subCaste: r.sub_caste || '',
    nadakacheriRdNumber: r.nadakacheri_rd_number || '',
    certificateType: r.certificate_type || 'Income & Caste Certificate',
    issuingTalukDistrict: r.issuing_taluk_district || '',
    aadhaarMasked: r.aadhaar_masked || '',
    incomeCasteDocName: r.income_caste_doc_name || '',
    incomeCasteDocUrl:
      includeSignedDocUrls && incomeFile
        ? `/api/scholarships/doc/${encodeURIComponent(incomeFile)}?t=${encodeURIComponent(
            signMediaToken(`sdoc:${incomeFile}`, 30 * 60 * 1000)
          )}`
        : undefined,
    aadhaarDocName: r.aadhaar_doc_name || '',
    aadhaarDocUrl:
      includeSignedDocUrls && aadhaarFile
        ? `/api/scholarships/doc/${encodeURIComponent(aadhaarFile)}?t=${encodeURIComponent(
            signMediaToken(`sdoc:${aadhaarFile}`, 30 * 60 * 1000)
          )}`
        : undefined,
    statementOfNeed: r.statement_of_need || '',
    nadakacheriStatus: (r.nadakacheri_status || 'pending') as NadakacheriVerifyStatus,
    aadhaarVerified: Boolean(r.aadhaar_verified),
    status: (r.status || 'pending') as ScholarshipStatus,
    grantedWaiverPct: Number(r.granted_waiver_pct || 0),
    grantedMonthlyWaiver: Number(r.granted_monthly_waiver || 0),
    validityLabel: r.validity_label || '',
    founderNotes: r.founder_notes || '',
    reviewedByName: r.reviewed_by_name || '',
    reviewedAt: r.reviewed_at || null,
    createdAt: Number(r.created_at || 0),
    updatedAt: Number(r.updated_at || 0),
  };
}

export const cmsAndScholarshipRouter = Router();

const scholarshipSubmitLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 8,
  keyPrefix: 'sch_apply',
});
const scholarshipTrackLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  keyPrefix: 'sch_track',
});

// =========================================================================
// 1. FEE & EMI CALCULATOR CMS (PUBLIC GET + FOUNDER PUT)
// =========================================================================
cmsAndScholarshipRouter.get('/public/fee-calculator', (_req, res) => {
  const config = getStoredSettingJson<FeeCalculatorConfig>(
    'feeCalculatorConfig',
    DEFAULT_FEE_CALCULATOR_CONFIG
  );
  return res.json({ config });
});

cmsAndScholarshipRouter.put('/founder/fee-calculator', requireRole('founder'), (req: AuthedRequest, res) => {
  const body = req.body || {};
  const rawSubjects = Array.isArray(body.subjects) ? body.subjects : [];
  if (rawSubjects.length === 0 || rawSubjects.length > 24) {
    return res.status(400).json({ error: 'Please include between 1 and 24 subjects.' });
  }

  const subjects = rawSubjects.map((s: any, idx: number) => ({
    id:
      String(s?.id || `subj_${idx + 1}`)
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 40) || `subj_${idx + 1}`,
    name: String(s?.name || `Subject ${idx + 1}`).trim().slice(0, 80),
    detail: String(s?.detail || '').trim().slice(0, 140),
    monthlyFee: Math.max(0, Math.min(500000, Math.round(Number(s?.monthlyFee) || 0))),
  }));

  const rawModes = Array.isArray(body.modes) ? body.modes : DEFAULT_FEE_CALCULATOR_CONFIG.modes;
  const allowedModeIds = new Set(['online', 'offline', 'hybrid']);
  const modes = rawModes
    .filter((m: any) => allowedModeIds.has(String(m?.id)))
    .slice(0, 3)
    .map((m: any) => ({
      id: String(m.id) as 'online' | 'offline' | 'hybrid',
      label: String(m.label || m.id).trim().slice(0, 40),
      monthlyAddon: Math.max(0, Math.min(200000, Math.round(Number(m.monthlyAddon) || 0))),
      note: String(m.note || '').trim().slice(0, 80),
    }));

  const finalModes = modes.length > 0 ? modes : DEFAULT_FEE_CALCULATOR_CONFIG.modes;

  const rawTerms = Array.isArray(body.terms) ? body.terms : DEFAULT_FEE_CALCULATOR_CONFIG.terms;
  const terms = rawTerms
    .slice(0, 8)
    .map((t: any) => {
      const months = Math.max(1, Math.min(36, Math.round(Number(t?.months) || 1)));
      const rawInst = Array.isArray(t?.allowedInstallments) ? t.allowedInstallments : [1];
      const allowedInstallments: number[] = Array.from(
        new Set<number>(
          rawInst
            .map((n: any) => Math.max(1, Math.min(months, Math.round(Number(n) || 1))))
            .filter((n: number) => Number.isFinite(n))
        )
      ).sort((a, b) => a - b);
      if (!allowedInstallments.includes(1)) allowedInstallments.unshift(1);
      return {
        months,
        label: String(t?.label || `${months} Month${months > 1 ? 's' : ''}`).trim().slice(0, 30),
        discountPct: Math.max(0, Math.min(80, Math.round(Number(t?.discountPct) || 0))),
        allowedInstallments,
      };
    });

  const finalTerms = terms.length > 0 ? terms : DEFAULT_FEE_CALCULATOR_CONFIG.terms;

  const rawConcessions = Array.isArray(body.concessions)
    ? body.concessions
    : DEFAULT_FEE_CALCULATOR_CONFIG.concessions;
  const concessions = rawConcessions.slice(0, 10).map((c: any, idx: number) => ({
    id:
      String(c?.id || `conc_${idx + 1}`)
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 40) || `conc_${idx + 1}`,
    label: String(c?.label || `Option ${idx + 1}`).trim().slice(0, 60),
    discountPct: Math.max(0, Math.min(100, Math.round(Number(c?.discountPct) || 0))),
  }));
  const finalConcessions = concessions.length > 0 ? concessions : DEFAULT_FEE_CALCULATOR_CONFIG.concessions;

  const sanitized: FeeCalculatorConfig = {
    currencySymbol: String(body.currencySymbol || '₹').trim().slice(0, 6) || '₹',
    heading: String(body.heading || DEFAULT_FEE_CALCULATOR_CONFIG.heading).trim().slice(0, 120),
    subheading: String(body.subheading || DEFAULT_FEE_CALCULATOR_CONFIG.subheading).trim().slice(0, 260),
    bundle2DiscountPct: Math.max(0, Math.min(60, Math.round(Number(body.bundle2DiscountPct) || 0))),
    bundle4DiscountPct: Math.max(0, Math.min(70, Math.round(Number(body.bundle4DiscountPct) || 0))),
    subjects,
    modes: finalModes,
    terms: finalTerms,
    concessions: finalConcessions,
  };

  saveStoredSettingJson('feeCalculatorConfig', sanitized);
  writeAuditLog(
    req.authUser?.uid || 'founder',
    'founder',
    null,
    'update_fee_calculator_config',
    'platform_settings',
    'feeCalculatorConfig',
    `Updated ${subjects.length} subjects, ${finalTerms.length} terms, ${finalConcessions.length} concessions`
  );

  return res.json({ ok: true, config: sanitized });
});

// =========================================================================
// 2. FAQs CMS (PUBLIC GET + FOUNDER PUT)
// =========================================================================
cmsAndScholarshipRouter.get('/public/faqs', (_req, res) => {
  const items = getStoredSettingJson<PublicFaqItem[]>('publicFaqItems', DEFAULT_FAQ_ITEMS);
  return res.json({ items });
});

cmsAndScholarshipRouter.put('/founder/faqs', requireRole('founder'), (req: AuthedRequest, res) => {
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
  if (rawItems.length === 0 || rawItems.length > 60) {
    return res.status(400).json({ error: 'Please keep between 1 and 60 FAQ items.' });
  }

  const sanitized: PublicFaqItem[] = rawItems.map((item: any, idx: number) => {
    const rawCat = String(item?.category || 'courses') as PublicFaqCategory;
    const category: PublicFaqCategory = ALLOWED_FAQ_CATEGORIES.has(rawCat) ? rawCat : 'courses';
    const question = String(item?.question || '').trim().slice(0, 220);
    const answer = String(item?.answer || '').trim().slice(0, 1500);
    const rawActionView = String(item?.action?.targetView || '') as PublicFaqActionView;
    const actionLabel = String(item?.action?.label || '').trim().slice(0, 50);

    const out: PublicFaqItem = {
      id:
        String(item?.id || `faq_${Date.now()}_${idx}`)
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 50) || `faq_${idx + 1}`,
      category,
      categoryLabel: FAQ_CATEGORY_LABELS[category],
      question: question || `Question ${idx + 1}`,
      answer: answer || 'Details coming soon.',
    };
    if (ALLOWED_FAQ_VIEWS.has(rawActionView) && actionLabel) {
      out.action = { label: actionLabel, targetView: rawActionView };
    }
    return out;
  });

  saveStoredSettingJson('publicFaqItems', sanitized);
  writeAuditLog(
    req.authUser?.uid || 'founder',
    'founder',
    null,
    'update_public_faqs',
    'platform_settings',
    'publicFaqItems',
    `Saved ${sanitized.length} public FAQ items`
  );

  return res.json({ ok: true, items: sanitized });
});

// =========================================================================
// 3. SCHOLARSHIP PROGRAM CONFIG (PUBLIC GET + FOUNDER PUT)
// =========================================================================
cmsAndScholarshipRouter.get('/public/scholarship-config', (_req, res) => {
  const config = getStoredSettingJson<ScholarshipProgramConfig>(
    'scholarshipConfig',
    DEFAULT_SCHOLARSHIP_CONFIG
  );
  return res.json({ config });
});

cmsAndScholarshipRouter.put(
  '/founder/scholarship-config',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const body = req.body || {};
    const rawCategories = Array.isArray(body.eligibleCategories)
      ? body.eligibleCategories.map((c: any) => String(c || '').trim().slice(0, 60)).filter(Boolean).slice(0, 20)
      : DEFAULT_SCHOLARSHIP_CONFIG.eligibleCategories;

    const rawTiers = Array.isArray(body.tiers) ? body.tiers : DEFAULT_SCHOLARSHIP_CONFIG.tiers;
    const tiers = rawTiers.slice(0, 8).map((t: any, idx: number) => ({
      id:
        String(t?.id || `tier_${idx + 1}`)
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 40) || `tier_${idx + 1}`,
      name: String(t?.name || `Scholarship Tier ${idx + 1}`).trim().slice(0, 80),
      waiverPct: Math.max(5, Math.min(100, Math.round(Number(t?.waiverPct) || 25))),
      maxAnnualIncome: Math.max(0, Math.min(50000000, Math.round(Number(t?.maxAnnualIncome) || 0))),
      description: String(t?.description || '').trim().slice(0, 200),
    }));

    const portalUrl =
      sanitizeHttpUrl(String(body.nadakacheriPortalUrl || DEFAULT_SCHOLARSHIP_CONFIG.nadakacheriPortalUrl)) ||
      DEFAULT_SCHOLARSHIP_CONFIG.nadakacheriPortalUrl;

    const sanitized: ScholarshipProgramConfig = {
      enabled: body.enabled !== false,
      programTitle: String(body.programTitle || DEFAULT_SCHOLARSHIP_CONFIG.programTitle)
        .trim()
        .slice(0, 120),
      programSubtitle: String(body.programSubtitle || DEFAULT_SCHOLARSHIP_CONFIG.programSubtitle)
        .trim()
        .slice(0, 300),
      targetGroupLabel: String(body.targetGroupLabel || DEFAULT_SCHOLARSHIP_CONFIG.targetGroupLabel)
        .trim()
        .slice(0, 100),
      maxAnnualIncome: Math.max(0, Math.min(50000000, Math.round(Number(body.maxAnnualIncome) || 300000))),
      minAcademicPct: Math.max(0, Math.min(100, Math.round(Number(body.minAcademicPct) || 0))),
      eligibleCategories:
        rawCategories.length > 0 ? rawCategories : DEFAULT_SCHOLARSHIP_CONFIG.eligibleCategories,
      requireIncomeCasteCert: body.requireIncomeCasteCert !== false,
      requireAadhaarCard: body.requireAadhaarCard !== false,
      nadakacheriPortalUrl: portalUrl,
      nadakacheriInstructions: String(
        body.nadakacheriInstructions || DEFAULT_SCHOLARSHIP_CONFIG.nadakacheriInstructions
      )
        .trim()
        .slice(0, 500),
      tiers: tiers.length > 0 ? tiers : DEFAULT_SCHOLARSHIP_CONFIG.tiers,
    };

    saveStoredSettingJson('scholarshipConfig', sanitized);
    writeAuditLog(
      req.authUser?.uid || 'founder',
      'founder',
      null,
      'update_scholarship_config',
      'platform_settings',
      'scholarshipConfig',
      `Updated scholarship cap to ${sanitized.maxAnnualIncome} with ${sanitized.tiers.length} tiers`
    );

    return res.json({ ok: true, config: sanitized });
  }
);

// =========================================================================
// 4. PUBLIC SCHOLARSHIP APPLICATION & STATUS TRACKER
// =========================================================================
cmsAndScholarshipRouter.post(
  '/public/scholarships/apply',
  optionalAuth,
  scholarshipSubmitLimiter,
  (req: AuthedRequest, res) => {
  const config = getStoredSettingJson<ScholarshipProgramConfig>(
    'scholarshipConfig',
    DEFAULT_SCHOLARSHIP_CONFIG
  );
  if (!config.enabled) {
    return res
      .status(403)
      .json({ error: 'Scholarship applications are currently paused by the Founder Admin.' });
  }

  const body = req.body || {};
  const studentName = String(body.studentName || '').trim().slice(0, 120);
  const studentEmail = String(body.studentEmail || '').trim().toLowerCase().slice(0, 120);
  const studentPhone = String(body.studentPhone || '').replace(/[^\d+\s-]/g, '').trim().slice(0, 20);
  const phoneDigits = studentPhone.replace(/\D/g, '');
  const guardianName = String(body.guardianName || '').trim().slice(0, 120);
  const dateOfBirth = String(body.dateOfBirth || '').trim().slice(0, 20);
  const instituteOrSchool = String(body.instituteOrSchool || '').trim().slice(0, 140);
  const gradeOrCourse = String(body.gradeOrCourse || '').trim().slice(0, 100);
  const previousPercentage = Math.max(0, Math.min(100, Number(body.previousPercentage) || 0));
  const annualFamilyIncome = Math.max(0, Math.min(100000000, Math.round(Number(body.annualFamilyIncome) || 0)));
  const casteCategory = String(body.casteCategory || '').trim().slice(0, 80);
  const subCaste = String(body.subCaste || '').trim().slice(0, 80);
  const nadakacheriRdNumber = String(body.nadakacheriRdNumber || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9/-]/g, '')
    .slice(0, 40);
  const certificateType = String(body.certificateType || 'Income & Caste Certificate').trim().slice(0, 80);
  const issuingTalukDistrict = String(body.issuingTalukDistrict || '').trim().slice(0, 120);
  const statementOfNeed = String(body.statementOfNeed || '').trim().slice(0, 1000);

  if (studentName.length < 2) {
    return res.status(400).json({ error: 'Please enter the student full name.' });
  }
  if (phoneDigits.length < 10) {
    return res.status(400).json({ error: 'Please enter a valid 10-digit mobile / WhatsApp number.' });
  }
  if (!guardianName) {
    return res.status(400).json({ error: 'Please enter Parent / Guardian name.' });
  }
  if (!casteCategory) {
    return res.status(400).json({ error: 'Please select your Caste / Category.' });
  }
  if (annualFamilyIncome <= 0) {
    return res.status(400).json({ error: 'Please enter your Annual Family Income as per your certificate.' });
  }
  if (config.maxAnnualIncome > 0 && annualFamilyIncome > config.maxAnnualIncome) {
    return res.status(400).json({
      error: `Annual family income exceeds the middle-class scholarship eligibility cap of ₹${config.maxAnnualIncome.toLocaleString('en-IN')}.`,
    });
  }
  if (config.minAcademicPct > 0 && previousPercentage < config.minAcademicPct) {
    return res.status(400).json({
      error: `Minimum academic score required for this scholarship is ${config.minAcademicPct}%.`,
    });
  }

  const aadhaarMasked = maskAadhaarNumber(String(body.aadhaarNumber || ''));
  if (config.requireAadhaarCard && !aadhaarMasked) {
    return res.status(400).json({ error: 'Please enter a valid 12-digit Aadhaar number.' });
  }
  if (config.requireIncomeCasteCert && nadakacheriRdNumber.length < 6) {
    return res.status(400).json({
      error: 'Please enter your valid Nadakacheri RD Number (e.g., RD0038XXXXXXXXX) from your Income & Caste Certificate.',
    });
  }

  if (config.requireIncomeCasteCert && (!body.incomeCasteDoc?.fileName || !body.incomeCasteDoc?.dataBase64)) {
    return res.status(400).json({
      error: 'Please upload your Income & Caste Certificate copy (PDF, JPG, or PNG) for Nadakacheri verification.',
    });
  }
  if (config.requireAadhaarCard && (!body.aadhaarDoc?.fileName || !body.aadhaarDoc?.dataBase64)) {
    return res.status(400).json({
      error: 'Please upload your Aadhaar Card copy (PDF, JPG, or PNG) for identity verification.',
    });
  }

  let savedIncomeDoc: { storedName: string; safeName: string } | null = null;
  let savedAadhaarDoc: { storedName: string; safeName: string } | null = null;
  try {
    if (body.incomeCasteDoc?.fileName && body.incomeCasteDoc?.dataBase64) {
      savedIncomeDoc = savePrivateScholarshipDocument(
        String(body.incomeCasteDoc.fileName),
        String(body.incomeCasteDoc.dataBase64),
        'inc'
      );
    }
    if (body.aadhaarDoc?.fileName && body.aadhaarDoc?.dataBase64) {
      savedAadhaarDoc = savePrivateScholarshipDocument(
        String(body.aadhaarDoc.fileName),
        String(body.aadhaarDoc.dataBase64),
        'adh'
      );
    }
  } catch (err: any) {
    if (savedIncomeDoc) {
      const p = resolveSafeFilePath(SCHOLARSHIP_DOCS_DIR, savedIncomeDoc.storedName);
      if (p) fs.rmSync(p, { force: true });
    }
    return res.status(400).json({ error: err?.message || 'Invalid verification document upload.' });
  }

  const now = Date.now();
  const id = `sch_${crypto.randomBytes(6).toString('hex')}`;
  const year = new Date().getFullYear();
  const applicationCode = `SCH-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  // Link to signed-in student account if applying from Student Dashboard, or match by email
  let linkedStudentUid: string | null =
    req.authUser?.role === 'student' ? req.authUser.uid : null;
  if (!linkedStudentUid && studentEmail) {
    const existingStudent: any = db
      .prepare("SELECT id FROM users WHERE LOWER(email) = ? AND role = 'student' LIMIT 1")
      .get(studentEmail);
    if (existingStudent?.id) linkedStudentUid = existingStudent.id;
  }

  try {
    db.prepare(
      `INSERT INTO scholarship_applications (
        id, application_code, award_code, source, student_uid, student_name, student_email,
        student_phone, guardian_name, date_of_birth, institute_or_school, grade_or_course,
        previous_percentage, annual_family_income, caste_category, sub_caste,
        nadakacheri_rd_number, certificate_type, issuing_taluk_district, aadhaar_masked,
        income_caste_doc_file, income_caste_doc_name, aadhaar_doc_file, aadhaar_doc_name,
        statement_of_need, nadakacheri_status, aadhaar_verified, status,
        granted_waiver_pct, granted_monthly_waiver, validity_label, founder_notes,
        reviewed_by_name, reviewed_at, created_at, updated_at
      ) VALUES (
        ?, ?, '', 'student_application', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, 'pending', 0, 'pending', 0, 0, '', '', '', NULL, ?, ?
      )`
    ).run(
      id,
      applicationCode,
      linkedStudentUid,
      studentName,
      studentEmail,
      studentPhone,
      guardianName,
      dateOfBirth,
      instituteOrSchool,
      gradeOrCourse,
      previousPercentage,
      annualFamilyIncome,
      casteCategory,
      subCaste,
      nadakacheriRdNumber,
      certificateType,
      issuingTalukDistrict,
      aadhaarMasked,
      savedIncomeDoc?.storedName || '',
      savedIncomeDoc?.safeName || '',
      savedAadhaarDoc?.storedName || '',
      savedAadhaarDoc?.safeName || '',
      statementOfNeed,
      now,
      now
    );

    // Notify Founder(s) inside dashboard
    const founders: any[] = db.prepare("SELECT id FROM users WHERE role = 'founder'").all();
    for (const f of founders) {
      createNotification(
        f.id,
        'New Scholarship Application (Nadakacheri Verification)',
        `${studentName} (${casteCategory}, Income ₹${annualFamilyIncome.toLocaleString('en-IN')}) applied with RD No: ${nadakacheriRdNumber || 'N/A'}.`,
        'registration'
      );
    }

    return res.status(201).json({
      ok: true,
      applicationCode,
      status: 'pending',
      message:
        'Scholarship application submitted! Keep your Application Code safe to track Nadakacheri verification and approval status.',
    });
  } catch (err: any) {
    if (savedIncomeDoc) {
      const p = resolveSafeFilePath(SCHOLARSHIP_DOCS_DIR, savedIncomeDoc.storedName);
      if (p) fs.rmSync(p, { force: true });
    }
    if (savedAadhaarDoc) {
      const p = resolveSafeFilePath(SCHOLARSHIP_DOCS_DIR, savedAadhaarDoc.storedName);
      if (p) fs.rmSync(p, { force: true });
    }
    return res.status(500).json({ error: 'Could not submit scholarship application. Please try again.' });
  }
});

cmsAndScholarshipRouter.post('/public/scholarships/track', scholarshipTrackLimiter, (req, res) => {
  const code = String(req.body?.applicationCode || '').trim().toUpperCase().slice(0, 40);
  const phoneDigits = String(req.body?.phone || '').replace(/\D/g, '');
  if (!code || phoneDigits.length < 6) {
    return res
      .status(400)
      .json({ error: 'Please enter both your Scholarship Application Code and registered Phone Number.' });
  }

  const row: any = db
    .prepare('SELECT * FROM scholarship_applications WHERE UPPER(application_code) = ? OR UPPER(award_code) = ? LIMIT 1')
    .get(code, code);
  if (!row) {
    return res.status(404).json({ error: 'No scholarship record found matching those details.' });
  }

  const storedDigits = String(row.student_phone || '').replace(/\D/g, '');
  const last10Input = phoneDigits.slice(-10);
  const last10Stored = storedDigits.slice(-10);
  if (!last10Stored || last10Input !== last10Stored) {
    return res.status(403).json({ error: 'Phone number does not match this scholarship application.' });
  }

  // Return strictly safe non-PII status fields (never return doc URLs or full PII)
  return res.json({
    record: {
      applicationCode: row.application_code,
      awardCode: row.award_code || '',
      studentName: row.student_name,
      gradeOrCourse: row.grade_or_course || '',
      casteCategory: row.caste_category || '',
      nadakacheriStatus: row.nadakacheri_status,
      aadhaarVerified: Boolean(row.aadhaar_verified),
      status: row.status,
      grantedWaiverPct: Number(row.granted_waiver_pct || 0),
      grantedMonthlyWaiver: Number(row.granted_monthly_waiver || 0),
      validityLabel: row.validity_label || '',
      founderNotes: row.founder_notes || '',
      createdAt: Number(row.created_at || 0),
      updatedAt: Number(row.updated_at || 0),
    },
  });
});

// =========================================================================
// 5. PRIVATE SCHOLARSHIP DOCUMENT SERVING (HMAC SIGNED TOKEN ONLY)
// =========================================================================
cmsAndScholarshipRouter.get('/scholarships/doc/:fileName', (req, res) => {
  const rawName = String(req.params.fileName || '');
  const token = String(req.query.t || '');
  if (!verifyMediaToken(`sdoc:${rawName}`, token)) {
    return res.status(403).json({ error: 'Invalid or expired scholarship document access link.' });
  }
  const fullPath = resolveSafeFilePath(SCHOLARSHIP_DOCS_DIR, rawName);
  if (!fullPath || !fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'Scholarship document not found.' });
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', 'private, no-store');
  return res.sendFile(fullPath);
});

// =========================================================================
// 5B. STUDENT-SCOPED SCHOLARSHIP APPLICATIONS & AWARDS
// =========================================================================
cmsAndScholarshipRouter.get(
  '/student/scholarships',
  requireRole('student'),
  (req: AuthedRequest, res) => {
    const uid = req.authUser?.uid || '';
    const email = String(req.authUser?.email || '').trim().toLowerCase();
    const rows: any[] = db
      .prepare(
        `SELECT * FROM scholarship_applications
         WHERE student_uid = ? OR (LOWER(student_email) = ? AND student_email != '')
         ORDER BY created_at DESC LIMIT 50`
      )
      .all(uid, email);
    return res.json({
      applications: rows.map((r) => serializeScholarshipRow(r, false)),
    });
  }
);

// =========================================================================
// 6. FOUNDER ADMIN SCHOLARSHIP MANAGEMENT & DIRECT GRANTS
// =========================================================================
cmsAndScholarshipRouter.get('/founder/scholarships', requireRole('founder'), (_req, res) => {
  const rows: any[] = db
    .prepare('SELECT * FROM scholarship_applications ORDER BY created_at DESC LIMIT 300')
    .all();
  return res.json({
    applications: rows.map((r) => serializeScholarshipRow(r, true)),
  });
});

cmsAndScholarshipRouter.post('/founder/scholarships/grant', requireRole('founder'), (req: AuthedRequest, res) => {
  const body = req.body || {};
  const studentUid = body.studentUid ? String(body.studentUid).trim() : null;
  let studentName = String(body.studentName || '').trim().slice(0, 120);
  let studentEmail = String(body.studentEmail || '').trim().toLowerCase().slice(0, 120);
  const studentPhone = String(body.studentPhone || '').replace(/[^\d+\s-]/g, '').trim().slice(0, 20);

  if (studentUid) {
    const userRow: any = db
      .prepare("SELECT id, name, email FROM users WHERE id = ? AND role = 'student'")
      .get(studentUid);
    if (!userRow) {
      return res.status(404).json({ error: 'Selected student account was not found.' });
    }
    studentName = studentName || userRow.name;
    studentEmail = studentEmail || userRow.email;
  }

  if (studentName.length < 2) {
    return res.status(400).json({ error: 'Please select a student or enter the student full name.' });
  }

  const grantedWaiverPct = Math.max(5, Math.min(100, Math.round(Number(body.grantedWaiverPct) || 50)));
  const grantedMonthlyWaiver = Math.max(0, Math.min(500000, Math.round(Number(body.grantedMonthlyWaiver) || 0)));
  const validityLabel = String(body.validityLabel || 'Academic Year 2026-27').trim().slice(0, 80);
  const casteCategory = String(body.casteCategory || 'Middle-Class / Direct Founder Grant').trim().slice(0, 80);
  const gradeOrCourse = String(body.gradeOrCourse || '').trim().slice(0, 100);
  const nadakacheriRdNumber = String(body.nadakacheriRdNumber || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9/-]/g, '')
    .slice(0, 40);
  const founderNotes = String(body.founderNotes || 'Direct scholarship awarded by Founder Admin.')
    .trim()
    .slice(0, 600);

  const now = Date.now();
  const id = `sch_${crypto.randomBytes(6).toString('hex')}`;
  const year = new Date().getFullYear();
  const applicationCode = `SCH-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const awardCode = `AWD-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const reviewerName = req.authUser?.name || 'Founder Admin';

  db.prepare(
    `INSERT INTO scholarship_applications (
      id, application_code, award_code, source, student_uid, student_name, student_email,
      student_phone, guardian_name, date_of_birth, institute_or_school, grade_or_course,
      previous_percentage, annual_family_income, caste_category, sub_caste,
      nadakacheri_rd_number, certificate_type, issuing_taluk_district, aadhaar_masked,
      income_caste_doc_file, income_caste_doc_name, aadhaar_doc_file, aadhaar_doc_name,
      statement_of_need, nadakacheri_status, aadhaar_verified, status,
      granted_waiver_pct, granted_monthly_waiver, validity_label, founder_notes,
      reviewed_by_name, reviewed_at, created_at, updated_at
    ) VALUES (
      ?, ?, ?, 'founder_direct', ?, ?, ?, ?, '', '', '', ?, 0, 0, ?, '', ?,
      'Direct Founder Verification', '', '', '', '', '', '', '', 'verified', 1, 'approved',
      ?, ?, ?, ?, ?, ?, ?, ?
    )`
  ).run(
    id,
    applicationCode,
    awardCode,
    studentUid,
    studentName,
    studentEmail,
    studentPhone,
    gradeOrCourse,
    casteCategory,
    nadakacheriRdNumber,
    grantedWaiverPct,
    grantedMonthlyWaiver,
    validityLabel,
    founderNotes,
    reviewerName,
    now,
    now,
    now
  );

  if (studentUid) {
    createNotification(
      studentUid,
      `Scholarship Awarded: ${grantedWaiverPct}% Tuition Waiver`,
      `Congratulations! Founder Admin has awarded you a ${grantedWaiverPct}% scholarship (${awardCode}) valid for ${validityLabel}. ${founderNotes}`,
      'announcement'
    );
  }

  writeAuditLog(
    req.authUser?.uid || 'founder',
    'founder',
    null,
    'grant_direct_scholarship',
    'scholarship_applications',
    id,
    `Awarded ${grantedWaiverPct}% scholarship (${awardCode}) to ${studentName}`
  );

  const created: any = db.prepare('SELECT * FROM scholarship_applications WHERE id = ?').get(id);
  return res.status(201).json({ ok: true, application: serializeScholarshipRow(created, true) });
});

cmsAndScholarshipRouter.patch('/founder/scholarships/:id', requireRole('founder'), (req: AuthedRequest, res) => {
  const id = String(req.params.id || '');
  const existing: any = db.prepare('SELECT * FROM scholarship_applications WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Scholarship application not found.' });
  }

  const body = req.body || {};
  const allowedStatuses = new Set<ScholarshipStatus>([
    'pending',
    'nadakacheri_verifying',
    'approved',
    'rejected',
    'info_requested',
  ]);
  const allowedNada = new Set<NadakacheriVerifyStatus>(['pending', 'verified', 'mismatch']);

  const status: ScholarshipStatus = allowedStatuses.has(body.status) ? body.status : existing.status;
  const nadakacheriStatus: NadakacheriVerifyStatus = allowedNada.has(body.nadakacheriStatus)
    ? body.nadakacheriStatus
    : existing.nadakacheri_status;
  const aadhaarVerified =
    typeof body.aadhaarVerified === 'boolean' ? (body.aadhaarVerified ? 1 : 0) : existing.aadhaar_verified;
  const grantedWaiverPct =
    body.grantedWaiverPct !== undefined
      ? Math.max(0, Math.min(100, Math.round(Number(body.grantedWaiverPct) || 0)))
      : Number(existing.granted_waiver_pct || 0);
  const grantedMonthlyWaiver =
    body.grantedMonthlyWaiver !== undefined
      ? Math.max(0, Math.min(500000, Math.round(Number(body.grantedMonthlyWaiver) || 0)))
      : Number(existing.granted_monthly_waiver || 0);
  const validityLabel =
    body.validityLabel !== undefined
      ? String(body.validityLabel || '').trim().slice(0, 80)
      : existing.validity_label || '';
  const founderNotes =
    body.founderNotes !== undefined
      ? String(body.founderNotes || '').trim().slice(0, 600)
      : existing.founder_notes || '';

  let awardCode = String(existing.award_code || '');
  if (status === 'approved' && !awardCode) {
    awardCode = `AWD-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  const now = Date.now();
  const reviewerName = req.authUser?.name || 'Founder Admin';

  db.prepare(
    `UPDATE scholarship_applications
     SET status = ?, nadakacheri_status = ?, aadhaar_verified = ?,
         granted_waiver_pct = ?, granted_monthly_waiver = ?, validity_label = ?,
         founder_notes = ?, award_code = ?, reviewed_by_name = ?, reviewed_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    status,
    nadakacheriStatus,
    aadhaarVerified,
    grantedWaiverPct,
    grantedMonthlyWaiver,
    validityLabel,
    founderNotes,
    awardCode,
    reviewerName,
    now,
    now,
    id
  );

  if (existing.student_uid && status !== existing.status) {
    const title =
      status === 'approved'
        ? `Scholarship Approved (${grantedWaiverPct}% Waiver)`
        : status === 'rejected'
          ? 'Scholarship Application Update'
          : 'Scholarship Verification In Progress';
    const msg =
      status === 'approved'
        ? `Your scholarship (${awardCode}) has been approved after Nadakacheri verification with a ${grantedWaiverPct}% tuition waiver. ${founderNotes}`
        : `Your scholarship application (${existing.application_code}) status is now ${status.replace('_', ' ')}. ${founderNotes}`;
    createNotification(existing.student_uid, title, msg, 'announcement');
  }

  writeAuditLog(
    req.authUser?.uid || 'founder',
    'founder',
    null,
    'review_scholarship',
    'scholarship_applications',
    id,
    `Status=${status}, Nadakacheri=${nadakacheriStatus}, Waiver=${grantedWaiverPct}%`
  );

  const updated: any = db.prepare('SELECT * FROM scholarship_applications WHERE id = ?').get(id);
  return res.json({ ok: true, application: serializeScholarshipRow(updated, true) });
});

cmsAndScholarshipRouter.delete('/founder/scholarships/:id', requireRole('founder'), (req: AuthedRequest, res) => {
  const id = String(req.params.id || '');
  const existing: any = db.prepare('SELECT * FROM scholarship_applications WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Scholarship application not found.' });
  }

  // Safely clean up private uploaded documents
  for (const fname of [existing.income_caste_doc_file, existing.aadhaar_doc_file]) {
    if (fname) {
      const fullPath = resolveSafeFilePath(SCHOLARSHIP_DOCS_DIR, String(fname));
      if (fullPath) {
        try {
          fs.rmSync(fullPath, { force: true });
        } catch {
          // ignore
        }
      }
    }
  }

  db.prepare('DELETE FROM scholarship_applications WHERE id = ?').run(id);
  writeAuditLog(
    req.authUser?.uid || 'founder',
    'founder',
    null,
    'delete_scholarship',
    'scholarship_applications',
    id,
    `Deleted scholarship record ${existing.application_code}`
  );
  return res.json({ ok: true });
});

// =========================================================================
// 7. INSTITUTE-SCOPED SCHOLARSHIPS & FORMATTED CSV REPORT EXPORT
// =========================================================================

const csvExportRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyPrefix: 'sch_csv_export',
});

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const normalized = raw.replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ').trim();
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(normalized) ? `'${normalized}` : normalized;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatIsoDate(ms: unknown): string {
  const n = Number(ms || 0);
  if (!n || Number.isNaN(n)) return '';
  try {
    return new Date(n).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

function getInstituteScopedScholarships(instituteId: string): {
  instituteName: string;
  rows: any[];
} {
  const inst: any = db
    .prepare('SELECT id, name FROM institutes WHERE id = ?')
    .get(instituteId);
  const instituteName = String(inst?.name || '').trim();
  const rows: any[] = db
    .prepare(
      `SELECT sa.* FROM scholarship_applications sa
       WHERE sa.student_uid IN (SELECT id FROM users WHERE institute_id = ?)
          OR (sa.student_email != '' AND LOWER(sa.student_email) IN (
                SELECT LOWER(email) FROM users WHERE institute_id = ? AND email != ''
             ))
          OR (? != '' AND LOWER(TRIM(sa.institute_or_school)) = LOWER(TRIM(?)))
       ORDER BY sa.created_at DESC
       LIMIT 500`
    )
    .all(instituteId, instituteId, instituteName, instituteName);
  return { instituteName, rows };
}

function matchesServerIncomeBracket(annualIncome: number, bracket: string): boolean {
  if (!bracket || bracket === 'all') return true;
  const val = Number(annualIncome || 0);
  if (val <= 0) return false;
  switch (bracket) {
    case 'up_to_1l':
      return val <= 100000;
    case '1l_to_1_8l':
      return val >= 100001 && val <= 180000;
    case '1_8l_to_2_5l':
      return val >= 180001 && val <= 250000;
    case '2_5l_to_3l':
      return val >= 250001 && val <= 300000;
    case 'above_3l':
      return val >= 300001;
    default:
      return true;
  }
}

function matchesServerAcademicScore(scorePct: number, bracket: string): boolean {
  if (!bracket || bracket === 'all') return true;
  const val = Number(scorePct || 0);
  switch (bracket) {
    case '90_plus':
      return val >= 90;
    case '75_to_89':
      return val >= 75 && val < 90;
    case '60_to_74':
      return val >= 60 && val < 75;
    case '50_to_59':
      return val >= 50 && val < 60;
    case 'below_50':
      return val > 0 && val < 50;
    default:
      return true;
  }
}

cmsAndScholarshipRouter.get(
  '/institute/scholarships',
  requireRole('institute'),
  (req: AuthedRequest, res) => {
    const instituteId = req.authUser?.instituteId;
    if (!instituteId) {
      return res.status(403).json({ error: 'Institute profile is not linked to this account.' });
    }
    const { instituteName, rows } = getInstituteScopedScholarships(instituteId);
    return res.json({
      instituteName,
      // Private Aadhaar/Nadakacheri document URLs remain strictly Founder-only
      applications: rows.map((r) => serializeScholarshipRow(r, false)),
    });
  }
);

cmsAndScholarshipRouter.get(
  '/scholarships/export-csv',
  requireRole('founder', 'institute'),
  csvExportRateLimiter,
  (req: AuthedRequest, res) => {
    const role = req.authUser?.role;
    const instituteId = req.authUser?.instituteId || null;

    let baseRows: any[] = [];
    let scopeTag = 'all-institutes';

    if (role === 'founder') {
      baseRows = db
        .prepare('SELECT * FROM scholarship_applications ORDER BY created_at DESC LIMIT 1000')
        .all();
    } else if (role === 'institute') {
      if (!instituteId) {
        return res.status(403).json({ error: 'Institute profile is not linked to this account.' });
      }
      const scoped = getInstituteScopedScholarships(instituteId);
      baseRows = scoped.rows;
      scopeTag =
        scoped.instituteName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 32) || 'institute';
    } else {
      return res.status(403).json({ error: 'Forbidden.' });
    }

    const reportScope = String(req.query.scope || 'verified').toLowerCase();
    const statusFilter = String(req.query.status || 'all').toLowerCase();
    const incomeBracket = String(req.query.incomeBracket || 'all').toLowerCase();
    const academicScore = String(req.query.academicScore || 'all').toLowerCase();

    const filtered = baseRows.filter((row) => {
      if (reportScope === 'beneficiaries') {
        if (row.status !== 'approved') return false;
      } else if (reportScope === 'verified') {
        if (row.status !== 'approved' && row.nadakacheri_status !== 'verified') return false;
      }

      if (statusFilter !== 'all' && String(row.status || '').toLowerCase() !== statusFilter) {
        return false;
      }
      if (!matchesServerIncomeBracket(Number(row.annual_family_income || 0), incomeBracket)) {
        return false;
      }
      if (!matchesServerAcademicScore(Number(row.previous_percentage || 0), academicScore)) {
        return false;
      }
      return true;
    });

    const headers = [
      'Application Code',
      'Award Code',
      'Source',
      'Student Name',
      'Student Email',
      'Student Phone',
      'Guardian Name',
      'Institute / School',
      'Grade / Course',
      'Academic Score (%)',
      'Annual Family Income (INR)',
      'Caste / Category',
      'Nadakacheri RD Number',
      'Certificate Type',
      'Nadakacheri Verification',
      'Aadhaar (Masked)',
      'Aadhaar Verified',
      'Application Status',
      'Granted Waiver (%)',
      'Monthly Waiver (INR)',
      'Validity Period',
      'Reviewed By',
      'Founder Notes',
      'Applied Date',
      'Last Updated',
    ];

    const statusLabelMap: Record<string, string> = {
      pending: 'Pending Review',
      nadakacheri_verifying: 'Verifying in Nadakacheri',
      approved: 'Approved Beneficiary',
      rejected: 'Rejected',
      info_requested: 'Info Requested',
    };

    const nadaLabelMap: Record<string, string> = {
      pending: 'Pending',
      verified: 'Verified',
      mismatch: 'Mismatch',
    };

    const csvLines: string[] = [headers.map(escapeCsvCell).join(',')];

    for (const r of filtered) {
      const line = [
        r.application_code || '',
        r.award_code || '',
        r.source === 'founder_direct' ? 'Direct Founder Grant' : 'Student Application',
        r.student_name || '',
        r.student_email || '',
        r.student_phone || '',
        r.guardian_name || '',
        r.institute_or_school || '',
        r.grade_or_course || '',
        Number(r.previous_percentage || 0) > 0 ? `${Number(r.previous_percentage)}%` : 'Direct Grant',
        Number(r.annual_family_income || 0) > 0 ? Number(r.annual_family_income) : '',
        r.caste_category || '',
        r.nadakacheri_rd_number || '',
        r.certificate_type || '',
        nadaLabelMap[String(r.nadakacheri_status || 'pending')] || String(r.nadakacheri_status || ''),
        r.aadhaar_masked || '',
        r.aadhaar_verified ? 'Yes' : 'No',
        statusLabelMap[String(r.status || 'pending')] || String(r.status || ''),
        `${Number(r.granted_waiver_pct || 0)}%`,
        Number(r.granted_monthly_waiver || 0),
        r.validity_label || '',
        r.reviewed_by_name || '',
        r.founder_notes || '',
        formatIsoDate(r.created_at),
        formatIsoDate(r.updated_at),
      ]
        .map(escapeCsvCell)
        .join(',');
      csvLines.push(line);
    }

    const today = new Date().toISOString().slice(0, 10);
    const scopeName =
      reportScope === 'beneficiaries'
        ? 'beneficiaries'
        : reportScope === 'verified'
          ? 'verified-scholarships'
          : 'all-scholarships';
    const fileName = `edu-deenjourney-${scopeName}-${scopeTag}-${today}.csv`;

    writeAuditLog(
      req.authUser?.uid || 'unknown',
      role,
      instituteId,
      'export_scholarships_csv',
      'scholarship_applications',
      fileName,
      `Exported ${filtered.length} rows (scope=${reportScope}, status=${statusFilter}, income=${incomeBracket}, score=${academicScore})`
    );

    // UTF-8 BOM ensures Excel renders Indian Rupee symbols and UTF-8 names cleanly
    const csvPayload = `\uFEFF${csvLines.join('\r\n')}\r\n`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('X-Export-Row-Count', String(filtered.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).send(csvPayload);
  }
);

// =========================================================================
// 8. FULL SITE CONTENT & FREE TRIAL CLASS SCHEDULE CMS (PUBLIC GET + FOUNDER PUT)
// =========================================================================

export const DEFAULT_SITE_CONTENT_CONFIG: SiteContentConfig = {
  announcementEnabled: false,
  announcementText: 'Admissions Open 2026–27 · Free Live Trial Classes & Up to 100% Middle-Class Scholarships Available!',
  heroEyebrow: 'Online & Offline Smart Learning · EDU by DeenJourney',
  heroTitle: 'Simple, interactive classrooms for students, teachers, and schools',
  heroSubtitle:
    'Join a free live demo class, estimate monthly tuition, verify official ID cards and certificates, or sign into your learning portal — all from one clean place.',
  primaryCtaLabel: 'See Free Classes & Book Trial',
  secondaryCtaLabel: 'Student / Parent Portal',
  freeClassesHeading: 'Free Live Trial Classes & Demo Sessions',
  freeClassesSubtitle:
    'Reserve a free seat in our upcoming Online or Offline smart-classroom demos and experience live teaching before enrolling.',
  contactHeading: 'Contact EDU by DeenJourney',
  contactSubtitle:
    'Reach our Founder & Admissions Desk via WhatsApp, email, or the enquiry form below.',
  officeAddress: 'EDU by DeenJourney · Karnataka, India',
  supportHours: 'Mon – Sat, 9:00 AM – 8:00 PM IST',
  footerTagline: 'EDU by DeenJourney — Smart Online & Offline Learning Platform',
};

export const DEFAULT_TRIAL_DEMO_SLOTS: TrialDemoSlotConfig[] = [
  {
    slotId: 'morning-smartboard-math',
    title: 'Smart Whiteboard & AI Math Solver Live Demo',
    timeLabel: '10:00 AM – 10:45 AM IST',
    startHour: 10,
    startMinute: 0,
    durationMinutes: 45,
    mode: 'online',
    hostName: 'Mohammed Suhaib Ulla · Founder & Lead Educator',
    capacity: 15,
    summary:
      'Interactive walk-through of handwritten math solving, geometry tools, and live Google Meet classrooms.',
  },
  {
    slotId: 'afternoon-ppt-sciencelab',
    title: 'Explain PPT, PDF Studio & Virtual Science Lab',
    timeLabel: '03:00 PM – 03:45 PM IST',
    startHour: 15,
    startMinute: 0,
    durationMinutes: 45,
    mode: 'online',
    hostName: 'Academic Onboarding Desk',
    capacity: 15,
    summary:
      'See how teachers annotate slides, explain concepts in multiple languages, and run interactive science labs.',
  },
  {
    slotId: 'evening-campus-hybrid',
    title: 'Offline Smart Board & School Management Walkthrough',
    timeLabel: '06:00 PM – 06:45 PM IST',
    startHour: 18,
    startMinute: 0,
    durationMinutes: 45,
    mode: 'offline',
    hostName: 'Institution & Campus Team',
    capacity: 12,
    summary:
      'Hands-on overview of offline classroom Smart Board mode, attendance tracking, ID cards, and verified certificates.',
  },
];

export function getStoredTrialDemoSlots(): TrialDemoSlotConfig[] {
  const stored = getStoredSettingJson<TrialDemoSlotConfig[]>(
    'trialDemoSlots',
    DEFAULT_TRIAL_DEMO_SLOTS
  );
  return Array.isArray(stored) && stored.length > 0 ? stored : DEFAULT_TRIAL_DEMO_SLOTS;
}

cmsAndScholarshipRouter.get('/public/site-content', (_req, res) => {
  const stored = getStoredSettingJson<Partial<SiteContentConfig>>(
    'siteContentConfig',
    DEFAULT_SITE_CONTENT_CONFIG
  );
  const content: SiteContentConfig = {
    ...DEFAULT_SITE_CONTENT_CONFIG,
    ...(stored || {}),
  };
  return res.json({ content });
});

cmsAndScholarshipRouter.put(
  '/founder/site-content',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const body = req.body || {};
    const sanitized: SiteContentConfig = {
      announcementEnabled: Boolean(body.announcementEnabled),
      announcementText: String(body.announcementText || '')
        .trim()
        .slice(0, 220),
      heroEyebrow:
        String(body.heroEyebrow || DEFAULT_SITE_CONTENT_CONFIG.heroEyebrow)
          .trim()
          .slice(0, 120) || DEFAULT_SITE_CONTENT_CONFIG.heroEyebrow,
      heroTitle:
        String(body.heroTitle || DEFAULT_SITE_CONTENT_CONFIG.heroTitle)
          .trim()
          .slice(0, 180) || DEFAULT_SITE_CONTENT_CONFIG.heroTitle,
      heroSubtitle:
        String(body.heroSubtitle || DEFAULT_SITE_CONTENT_CONFIG.heroSubtitle)
          .trim()
          .slice(0, 420) || DEFAULT_SITE_CONTENT_CONFIG.heroSubtitle,
      primaryCtaLabel:
        String(body.primaryCtaLabel || DEFAULT_SITE_CONTENT_CONFIG.primaryCtaLabel)
          .trim()
          .slice(0, 60) || DEFAULT_SITE_CONTENT_CONFIG.primaryCtaLabel,
      secondaryCtaLabel:
        String(body.secondaryCtaLabel || DEFAULT_SITE_CONTENT_CONFIG.secondaryCtaLabel)
          .trim()
          .slice(0, 60) || DEFAULT_SITE_CONTENT_CONFIG.secondaryCtaLabel,
      freeClassesHeading:
        String(body.freeClassesHeading || DEFAULT_SITE_CONTENT_CONFIG.freeClassesHeading)
          .trim()
          .slice(0, 140) || DEFAULT_SITE_CONTENT_CONFIG.freeClassesHeading,
      freeClassesSubtitle:
        String(body.freeClassesSubtitle || DEFAULT_SITE_CONTENT_CONFIG.freeClassesSubtitle)
          .trim()
          .slice(0, 320) || DEFAULT_SITE_CONTENT_CONFIG.freeClassesSubtitle,
      contactHeading:
        String(body.contactHeading || DEFAULT_SITE_CONTENT_CONFIG.contactHeading)
          .trim()
          .slice(0, 120) || DEFAULT_SITE_CONTENT_CONFIG.contactHeading,
      contactSubtitle:
        String(body.contactSubtitle || DEFAULT_SITE_CONTENT_CONFIG.contactSubtitle)
          .trim()
          .slice(0, 260) || DEFAULT_SITE_CONTENT_CONFIG.contactSubtitle,
      officeAddress: String(body.officeAddress || DEFAULT_SITE_CONTENT_CONFIG.officeAddress)
        .trim()
        .slice(0, 200),
      supportHours: String(body.supportHours || DEFAULT_SITE_CONTENT_CONFIG.supportHours)
        .trim()
        .slice(0, 120),
      footerTagline: String(body.footerTagline || DEFAULT_SITE_CONTENT_CONFIG.footerTagline)
        .trim()
        .slice(0, 160),
    };

    saveStoredSettingJson('siteContentConfig', sanitized);
    writeAuditLog(
      req.authUser?.uid || 'founder',
      'founder',
      null,
      'update_site_content',
      'platform_settings',
      'siteContentConfig',
      `Updated public website hero, announcement, and contact content`
    );

    return res.json({ ok: true, content: sanitized });
  }
);

cmsAndScholarshipRouter.get('/founder/trial-slots', requireRole('founder'), (_req, res) => {
  return res.json({ slots: getStoredTrialDemoSlots() });
});

cmsAndScholarshipRouter.put(
  '/founder/trial-slots',
  requireRole('founder'),
  (req: AuthedRequest, res) => {
    const rawSlots = Array.isArray(req.body?.slots) ? req.body.slots : [];
    if (rawSlots.length === 0 || rawSlots.length > 12) {
      return res.status(400).json({ error: 'Please keep between 1 and 12 trial demo class slots.' });
    }

    const usedIds = new Set<string>();
    const sanitized: TrialDemoSlotConfig[] = rawSlots.map((s: any, idx: number) => {
      let slotId =
        String(s?.slotId || `slot-${idx + 1}`)
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '')
          .slice(0, 48) || `slot-${idx + 1}`;
      if (usedIds.has(slotId)) {
        slotId = `${slotId}-${idx + 1}`;
      }
      usedIds.add(slotId);

      const startHour = Math.max(0, Math.min(23, Math.round(Number(s?.startHour) || 10)));
      const startMinute = Math.max(0, Math.min(59, Math.round(Number(s?.startMinute) || 0)));
      const durationMinutes = Math.max(15, Math.min(180, Math.round(Number(s?.durationMinutes) || 45)));
      const capacity = Math.max(1, Math.min(500, Math.round(Number(s?.capacity) || 15)));
      const mode: 'online' | 'offline' = s?.mode === 'offline' ? 'offline' : 'online';

      return {
        slotId,
        title: String(s?.title || `Demo Class ${idx + 1}`).trim().slice(0, 120),
        timeLabel: String(s?.timeLabel || `${String(startHour).padStart(2, '0')}:${String(startMinute).padStart(2, '0')} IST`)
          .trim()
          .slice(0, 60),
        startHour,
        startMinute,
        durationMinutes,
        mode,
        hostName: String(s?.hostName || 'EDU by DeenJourney Team').trim().slice(0, 100),
        capacity,
        summary: String(s?.summary || '').trim().slice(0, 260),
      };
    });

    saveStoredSettingJson('trialDemoSlots', sanitized);
    writeAuditLog(
      req.authUser?.uid || 'founder',
      'founder',
      null,
      'update_trial_demo_slots',
      'platform_settings',
      'trialDemoSlots',
      `Updated ${sanitized.length} free trial demo class slots`
    );

    return res.json({ ok: true, slots: sanitized });
  }
);


