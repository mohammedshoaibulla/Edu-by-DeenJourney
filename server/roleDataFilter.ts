import type { NextFunction, Response } from 'express';
import type { AuthedRequest, SessionPayload } from './auth';
import type { UserRole } from '../src/types';

/**
 * Centralized Role-Based Sensitive & Financial Data Filter
 *
 * Enforces least-privilege field and record filtering across all dashboard
 * data-fetching routes so restricted financial data, internal billing metadata,
 * staff compensation, and private credentials never leak to unauthorized roles.
 */

const ALWAYS_STRIPPED_SECRET_KEYS = new Set([
  'password',
  'password_hash',
  'passwordHash',
  'secret',
  'sessionSecret',
  'tokenHash',
  'token_hash',
  'inviteToken',
  'invite_token',
  'apiKey',
  'api_key',
  'privateKey',
  'private_key',
]);

// Keys strictly prohibited for Teacher accounts (zero fee / billing / revenue visibility)
const TEACHER_RESTRICTED_KEYS = new Set([
  'fees',
  'feeInvoices',
  'fee_invoices',
  'invoices',
  'feeSummary',
  'fee_summary',
  'totalBilled',
  'total_billed',
  'totalCollected',
  'total_collected',
  'totalPending',
  'total_pending',
  'totalDiscount',
  'total_discount',
  'revenue',
  'billing',
  'billingPlan',
  'billing_plan',
  'financialSummary',
  'financial_summary',
  'unpaidFees',
  'unpaid_fees',
  'unpaidAmount',
  'unpaid_amount',
  'paidAmount',
  'paid_amount',
  'paidAmountCents',
  'paid_amount_cents',
  'amountCents',
  'amount_cents',
  'finalAmountCents',
  'final_amount_cents',
  'discountCents',
  'discount_cents',
  'receiptNo',
  'receipt_no',
  'promoCode',
  'promo_code',
  'activeOffer',
  'active_offer',
  'feeAdmins',
  'fee_admins',
  'subscription',
  'subscriptionPlan',
  'subscription_plan',
  'paymentHistory',
  'payment_history',
  'planBills',
  'billNo',
  'bill_no',
  'subtotal',
  'taxAmount',
  'taxPercent',
  'totalAmount',
  'paymentReference',
  'parentAccessKey',
  'parent_access_key',
  'adminEmail',
  'admin_email',
]);

// Keys strictly prohibited for Student accounts (no institutional revenue, staff salaries, or internal billing metadata)
const STUDENT_RESTRICTED_KEYS = new Set([
  'totalBilled',
  'total_billed',
  'totalCollected',
  'total_collected',
  'totalDiscount',
  'total_discount',
  'revenue',
  'billing',
  'billingPlan',
  'billing_plan',
  'financialSummary',
  'financial_summary',
  'feeSummary',
  'fee_summary',
  'feeAdmins',
  'fee_admins',
  'monthlySalary',
  'monthly_salary',
  'salary',
  'salaryCents',
  'salary_cents',
  'compensation',
  'stipend',
  'offerSalary',
  'offer_salary',
  'subscription',
  'subscriptionPlan',
  'subscription_plan',
  'aiDailyLimit',
  'ai_daily_limit',
  'planBills',
  'billNo',
  'bill_no',
  'subtotal',
  'taxAmount',
  'taxPercent',
  'totalAmount',
  'paymentReference',
  'internalNotes',
  'internal_notes',
  'adminEmail',
  'admin_email',
  'parentAccessKey',
  'parent_access_key',
]);

// Keys strictly prohibited for Parent accounts (no institutional revenue, staff salaries, or internal billing metadata)
const PARENT_RESTRICTED_KEYS = new Set([
  'totalBilled',
  'total_billed',
  'totalCollected',
  'total_collected',
  'totalDiscount',
  'total_discount',
  'revenue',
  'billingPlan',
  'billing_plan',
  'financialSummary',
  'financial_summary',
  'feeAdmins',
  'fee_admins',
  'monthlySalary',
  'monthly_salary',
  'salary',
  'salaryCents',
  'salary_cents',
  'compensation',
  'stipend',
  'aiDailyLimit',
  'ai_daily_limit',
  'internalNotes',
  'internal_notes',
  'parentAccessKey',
  'parent_access_key',
]);

// Keys strictly prohibited for Fee-Only Sub-Admins (no staff compensation, keys, or platform plan config)
const FEE_ADMIN_RESTRICTED_KEYS = new Set([
  'monthlySalary',
  'monthly_salary',
  'salary',
  'salaryCents',
  'salary_cents',
  'compensation',
  'stipend',
  'parentAccessKey',
  'parent_access_key',
  'aiDailyLimit',
  'ai_daily_limit',
]);

export interface RoleFilterOptions {
  /** Allow a student's own parentAccessKey on self-profile endpoints (/api/auth/me) */
  allowOwnParentKey?: boolean;
  /** Allow a student/parent to see their own personal fee balance fields on /api/suite/fees */
  allowPersonalFeeFields?: boolean;
  /** Allow a teacher to see their own Founder-approved hiring offer compensation on /api/hiring/offers */
  allowOwnHiringOffer?: boolean;
}

export function canViewRestrictedFinancials(role?: UserRole | null): boolean {
  return role === 'founder' || role === 'institute' || role === 'fee_admin';
}

export function canViewPersonalFees(role?: UserRole | null): boolean {
  return (
    role === 'founder' ||
    role === 'institute' ||
    role === 'fee_admin' ||
    role === 'student' ||
    role === 'parent'
  );
}

export function canManageFees(role?: UserRole | null): boolean {
  return role === 'founder' || role === 'institute' || role === 'fee_admin';
}

function getDeniedKeysForRole(role: UserRole | 'guest', options: RoleFilterOptions = {}): Set<string> {
  const denied = new Set<string>(ALWAYS_STRIPPED_SECRET_KEYS);

  if (role === 'founder') {
    return denied;
  }
  if (role === 'institute') {
    return denied;
  }
  if (role === 'fee_admin') {
    FEE_ADMIN_RESTRICTED_KEYS.forEach((k) => denied.add(k));
    return denied;
  }
  if (role === 'teacher') {
    TEACHER_RESTRICTED_KEYS.forEach((k) => denied.add(k));
    if (!options.allowOwnHiringOffer) {
      denied.add('monthlySalary');
      denied.add('monthly_salary');
      denied.add('salary');
      denied.add('salaryCents');
      denied.add('salary_cents');
    }
    return denied;
  }
  if (role === 'student') {
    STUDENT_RESTRICTED_KEYS.forEach((k) => denied.add(k));
    if (options.allowOwnParentKey) {
      denied.delete('parentAccessKey');
    }
    return denied;
  }
  if (role === 'parent') {
    PARENT_RESTRICTED_KEYS.forEach((k) => denied.add(k));
    return denied;
  }

  // Unauthenticated / guest — strip all financial, salary, and private account fields
  TEACHER_RESTRICTED_KEYS.forEach((k) => denied.add(k));
  STUDENT_RESTRICTED_KEYS.forEach((k) => denied.add(k));
  return denied;
}

function isDisallowedArrayRecordForRole(role: UserRole | 'guest', item: Record<string, any>): boolean {
  if (role === 'teacher') {
    const alertType = String(item.alertType || item.alert_type || '').toLowerCase();
    const itemType = String(item.type || item.kind || item.category || '').toLowerCase();
    if (alertType === 'fee_due' || itemType === 'fee' || itemType === 'fee_due' || itemType === 'fee_invoice') {
      return true;
    }
  }
  return false;
}

/**
 * Recursively filters any dashboard response payload based on the authenticated user's role,
 * stripping secrets, restricted financial information, internal billing fields, and unauthorized entries.
 */
export function filterSensitiveDataByRole<T>(
  user: SessionPayload | null | undefined,
  data: T,
  options: RoleFilterOptions = {}
): T {
  const role: UserRole | 'guest' = user?.role || 'guest';
  const deniedKeys = getDeniedKeysForRole(role, options);

  const visit = (value: any, depth: number): any => {
    if (value === null || value === undefined || typeof value !== 'object') {
      return value;
    }
    if (depth > 16) return value;
    if (value instanceof Date) return value;

    if (Array.isArray(value)) {
      const result: any[] = [];
      for (const item of value) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          if (isDisallowedArrayRecordForRole(role, item)) continue;
        }
        result.push(visit(item, depth + 1));
      }
      return result;
    }

    const out: Record<string, any> = {};
    for (const [key, val] of Object.entries(value)) {
      if (deniedKeys.has(key)) continue;
      out[key] = visit(val, depth + 1);
    }
    return out;
  };

  return visit(data, 0) as T;
}

export interface FeeInvoiceDTO {
  id: string;
  instituteId?: string | null;
  studentUid: string | null;
  studentName: string;
  studentEmail?: string;
  title: string;
  amount: number;
  discount: number;
  promoCode: string;
  finalAmount: number;
  currency: string;
  dueDate: string;
  status: string;
  paidAmount: number;
  receiptNo: string;
  notes?: string;
  createdBy?: string;
  createdAt: number;
  paidAt: number | null;
}

export interface ActiveOfferDTO {
  code: string;
  bannerText: string;
  discountPercent: number;
}

/**
 * Strictly filters fee invoices and financial summaries by caller role & ownership:
 * - Founder: all invoices + platform financial summary
 * - Institute / Fee Admin: only own institute's invoices + institute financial summary
 * - Student / Parent: ONLY own/child's invoices, stripped of internal admin billing notes,
 *   issuer IDs, and institutional financial totals (only personal balance counters exposed)
 * - Teacher / Other: zero fee data returned
 */
export function filterFeeResponseByRole(
  user: SessionPayload,
  invoices: FeeInvoiceDTO[],
  activeOffer: ActiveOfferDTO | null
) {
  if (!canViewPersonalFees(user.role)) {
    return {
      invoices: [],
      summary: null,
      activeOffer: null,
      restrictedFinancialsHidden: true,
    };
  }

  let scoped: FeeInvoiceDTO[] = [];
  if (user.role === 'founder') {
    scoped = invoices;
  } else if (user.role === 'institute' || user.role === 'fee_admin') {
    scoped = user.instituteId
      ? invoices.filter((inv) => inv.instituteId && inv.instituteId === user.instituteId)
      : [];
  } else if (user.role === 'student') {
    scoped = invoices.filter((inv) => inv.studentUid === user.uid);
  } else if (user.role === 'parent') {
    scoped = user.studentUid
      ? invoices.filter((inv) => inv.studentUid === user.studentUid)
      : [];
  }

  const isFinancialAdmin = canViewRestrictedFinancials(user.role);

  const sanitizedInvoices = scoped.map((inv) => {
    if (isFinancialAdmin) {
      return inv;
    }
    // Student & Parent: strip internal staff billing fields (createdBy, instituteId, internal notes)
    return {
      id: inv.id,
      studentUid: inv.studentUid,
      studentName: inv.studentName,
      studentEmail: inv.studentEmail || '',
      title: inv.title,
      amount: inv.amount,
      discount: inv.discount,
      promoCode: inv.promoCode,
      finalAmount: inv.finalAmount,
      currency: inv.currency,
      dueDate: inv.dueDate,
      status: inv.status,
      paidAmount: inv.paidAmount,
      receiptNo: inv.receiptNo,
      notes: '',
      createdAt: inv.createdAt,
      paidAt: inv.paidAt,
    };
  });

  const totals = sanitizedInvoices.reduce(
    (acc, inv) => {
      acc.totalBilled += inv.finalAmount;
      acc.totalCollected += inv.paidAmount;
      acc.totalDiscount += inv.discount;
      if (inv.status === 'paid') acc.paidCount += 1;
      else acc.pendingCount += 1;
      return acc;
    },
    { totalBilled: 0, totalCollected: 0, totalDiscount: 0, paidCount: 0, pendingCount: 0 }
  );

  const totalPending = Math.max(0, totals.totalBilled - totals.totalCollected);

  if (!isFinancialAdmin) {
    // Student & Parent receive personal invoice balance only — never institutional billing/revenue aggregates
    return {
      invoices: sanitizedInvoices,
      summary: {
        myPaidAmount: totals.totalCollected,
        myPendingAmount: totalPending,
        paidCount: totals.paidCount,
        pendingCount: totals.pendingCount,
        totalPending,
      },
      activeOffer,
      restrictedFinancialsHidden: true,
    };
  }

  return {
    invoices: sanitizedInvoices,
    summary: {
      ...totals,
      totalPending,
    },
    activeOffer,
    restrictedFinancialsHidden: false,
  };
}

/**
 * Strictly scopes directory listings (students, teachers, classrooms) by role
 * and removes sensitive contact details where not needed.
 */
export function filterDirectoryByRole(
  user: SessionPayload,
  payload: {
    students: { uid: string; name: string; email: string; instituteId?: string | null }[];
    teachers: { uid: string; name: string; email: string }[];
    classrooms: any[];
  }
) {
  if (user.role === 'fee_admin') {
    return filterSensitiveDataByRole(user, {
      students: payload.students.filter(
        (s) => Boolean(user.instituteId && s.instituteId && s.instituteId === user.instituteId)
      ),
      teachers: [],
      classrooms: [],
    });
  }

  if (user.role === 'student' || user.role === 'parent') {
    const targetStudentUid = user.role === 'parent' ? user.studentUid : user.uid;
    return filterSensitiveDataByRole(user, {
      students: payload.students.filter((s) => s.uid === targetStudentUid),
      // Do not expose staff personal email addresses to students/parents in directory dropdowns
      teachers: payload.teachers.map((t) => ({ uid: t.uid, name: t.name, email: '' })),
      classrooms: payload.classrooms,
    });
  }

  return filterSensitiveDataByRole(user, payload);
}

/**
 * Strictly filters notifications by role so teachers never receive fee/billing alerts
 * and no user can receive another user's notification.
 */
export function filterNotificationsByRole<T extends { userId?: string; user_id?: string; type?: string; kind?: string }>(
  user: SessionPayload,
  notifications: T[]
): T[] {
  const filtered = notifications.filter((n) => {
    const ownerId = n.userId ?? n.user_id;
    if (ownerId && ownerId !== user.uid) return false;
    const notifKind = String(n.kind || n.type || '').toLowerCase();
    if (user.role === 'teacher' && (notifKind === 'fee' || notifKind === 'fee_due' || notifKind === 'fee_invoice')) {
      return false;
    }
    return true;
  });
  return filterSensitiveDataByRole(user, filtered);
}

/**
 * Strictly filters Classroom Brain dashboard payloads by role:
 * - Students cannot view peer submission activity feeds or restricted staff metrics
 * - Teachers never see fee/financial fields
 */
export function filterBrainDashboardByRole<T extends Record<string, any>>(
  user: SessionPayload,
  payload: T
): T {
  const next: Record<string, any> = { ...payload };
  if (user.role === 'student') {
    if (Array.isArray(next.recentActivities)) {
      next.recentActivities = next.recentActivities.filter(
        (act: any) => act?.kind !== 'homework' && act?.kind !== 'fee'
      );
    }
    if (next.stats && typeof next.stats === 'object') {
      next.stats = {
        ...next.stats,
        totalSubmissions: undefined,
      };
    }
  }
  return filterSensitiveDataByRole(user, next) as T;
}

/**
 * Express middleware that wraps res.json on dashboard routes to guarantee every
 * outgoing JSON payload passes through filterSensitiveDataByRole for the verified user.
 */
export function enforceRoleDataFilter(options: RoleFilterOptions = {}) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const originalJson = res.json.bind(res);
    res.json = ((body: any) => {
      if (body && typeof body === 'object' && !body.error) {
        const filtered = filterSensitiveDataByRole(req.authUser, body, options);
        return originalJson(filtered);
      }
      return originalJson(body);
    }) as Response['json'];
    next();
  };
}
