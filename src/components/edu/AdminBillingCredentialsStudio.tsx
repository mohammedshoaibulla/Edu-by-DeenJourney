import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BadgeCheck,
  Building2,
  CheckCircle2,
  CreditCard,
  FilePlus2,
  GraduationCap,
  IdCard,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useEscapeKey } from '../../lib/keyboardShortcuts';
import {
  InstitutionCertificateDocument,
  InstitutionPlanBillDocument,
  OfficialIdCardDocument,
  formatCycle,
  formatDisplayDate,
  formatMoney,
  type InstitutionCertificate,
  type InstitutionPlanBill,
  type OfficialIdCard,
} from './OfficialDocumentsTemplates';

interface DirectoryInstitute {
  id: string;
  name: string;
  adminUserId?: string;
  adminName: string;
  adminEmail: string;
  phone: string;
  address: string;
  plan: string;
  aiDailyLimit: number;
  status: string;
}

interface DirectoryPerson {
  id: string;
  name: string;
  email: string;
  instituteId: string | null;
  instituteName: string;
  status: string;
}

type StudioMode = 'founder' | 'institute' | 'teacher' | 'student';
type FounderSubTab = 'bills' | 'certificates' | 'institute_ids' | 'teacher_ids' | 'student_ids';
type InstituteSubTab = 'bills' | 'certificates' | 'campus_ids';

type PreviewItem =
  | { kind: 'bill'; data: InstitutionPlanBill }
  | { kind: 'certificate'; data: InstitutionCertificate }
  | { kind: 'id_card'; data: OfficialIdCard };

interface AdminBillingCredentialsStudioProps {
  mode: StudioMode;
  initialInstituteTab?: InstituteSubTab;
}

function defaultExpiryDate(): string {
  return new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export const AdminBillingCredentialsStudio: React.FC<AdminBillingCredentialsStudioProps> = ({
  mode,
  initialInstituteTab = 'bills',
}) => {
  const isFounder = mode === 'founder';
  const isInstitute = mode === 'institute';
  const isPersonalIdMode = mode === 'teacher' || mode === 'student';

  const [founderTab, setFounderTab] = useState<FounderSubTab>('bills');
  const [instituteTab, setInstituteTab] = useState<InstituteSubTab>(initialInstituteTab);

  const [bills, setBills] = useState<InstitutionPlanBill[]>([]);
  const [billSummary, setBillSummary] = useState({
    totalBilled: 0,
    totalCollected: 0,
    totalPending: 0,
    paidCount: 0,
    unpaidCount: 0,
    requestedCount: 0,
  });
  const [certificates, setCertificates] = useState<InstitutionCertificate[]>([]);
  const [idCards, setIdCards] = useState<OfficialIdCard[]>([]);

  // Founder directory for dropdowns
  const [dirInstitutes, setDirInstitutes] = useState<DirectoryInstitute[]>([]);
  const [dirTeachers, setDirTeachers] = useState<DirectoryPerson[]>([]);
  const [dirStudents, setDirStudents] = useState<DirectoryPerson[]>([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Preview / Print Modal
  const [preview, setPreview] = useState<PreviewItem | null>(null);

  // Founder Modals
  const [showBillModal, setShowBillModal] = useState(false);
  const [showCertModal, setShowCertModal] = useState(false);
  const [showIdModal, setShowIdModal] = useState<'institute' | 'teacher' | 'student' | null>(null);

  // Institute Plan Request Modal
  const [showRequestModal, setShowRequestModal] = useState(false);

  // Bill Form State (Founder)
  const [billInstId, setBillInstId] = useState('');
  const [billPlanType, setBillPlanType] = useState<'standard' | 'custom'>('custom');
  const [billPlanName, setBillPlanName] = useState('Custom Campus Enterprise Plan');
  const [billCycle, setBillCycle] = useState<'monthly' | 'quarterly' | 'annual' | 'one_time' | 'custom'>('annual');
  const [billMaxTeachers, setBillMaxTeachers] = useState(40);
  const [billMaxStudents, setBillMaxStudents] = useState(800);
  const [billAiLimit, setBillAiLimit] = useState(800);
  const [billFeatures, setBillFeatures] = useState(
    'Smart Interactive Classroom & Whiteboard\nDedicated Fee Admins (up to 5)\nOfficial Branded School Certificate & App ID Cards\nPriority AI Lesson & Tutor Quota'
  );
  const [billSubtotal, setBillSubtotal] = useState(25000);
  const [billDiscount, setBillDiscount] = useState(2500);
  const [billTaxPercent, setBillTaxPercent] = useState(18);
  const [billCurrency, setBillCurrency] = useState('INR');
  const [billStatus, setBillStatus] = useState<'unpaid' | 'partial' | 'paid'>('paid');
  const [billPayMethod, setBillPayMethod] = useState('Bank Transfer / NEFT');
  const [billPayRef, setBillPayRef] = useState('');
  const [billValidFrom, setBillValidFrom] = useState(todayDate());
  const [billValidUntil, setBillValidUntil] = useState(defaultExpiryDate());
  const [billNotes, setBillNotes] = useState('');
  const [billAutoCert, setBillAutoCert] = useState(true);

  // Certificate Form State (Founder)
  const [certInstId, setCertInstId] = useState('');
  const [certTitle, setCertTitle] = useState('Official Partner Institution & Plan Certificate');
  const [certPlanName, setCertPlanName] = useState('Custom Campus Enterprise Plan');
  const [certPrincipal, setCertPrincipal] = useState('');
  const [certAddress, setCertAddress] = useState('');
  const [certSummary, setCertSummary] = useState('');
  const [certValidFrom, setCertValidFrom] = useState(todayDate());
  const [certValidUntil, setCertValidUntil] = useState(defaultExpiryDate());

  // ID Card Form State (Founder)
  const [idTargetUserId, setIdTargetUserId] = useState('');
  const [idDeptOrGrade, setIdDeptOrGrade] = useState('');
  const [idDesigOrRoll, setIdDesigOrRoll] = useState('');
  const [idBloodGroup, setIdBloodGroup] = useState('');
  const [idEmergency, setIdEmergency] = useState('');
  const [idPhotoUrl, setIdPhotoUrl] = useState('');
  const [idUploadingPhoto, setIdUploadingPhoto] = useState(false);
  const [updatingCardPhotoId, setUpdatingCardPhotoId] = useState<string | null>(null);
  const [idValidFrom, setIdValidFrom] = useState(todayDate());
  const [idValidUntil, setIdValidUntil] = useState(defaultExpiryDate());

  // Institute Request Custom Plan State
  const [reqPlanType, setReqPlanType] = useState<'standard' | 'custom'>('custom');
  const [reqPlanName, setReqPlanName] = useState('Custom School Annual Plan');
  const [reqCycle, setReqCycle] = useState<'monthly' | 'quarterly' | 'annual' | 'one_time' | 'custom'>('annual');
  const [reqTeachers, setReqTeachers] = useState(35);
  const [reqStudents, setReqStudents] = useState(600);
  const [reqFeatures, setReqFeatures] = useState(
    'Unlimited Smart Whiteboard Sessions\nParent Alert & Conduct Governance Suite\nOfficial Student & Teacher App ID Cards'
  );
  const [reqNotes, setReqNotes] = useState('');

  useEscapeKey(Boolean(preview), () => setPreview(null));
  useEscapeKey(showBillModal, () => setShowBillModal(false));
  useEscapeKey(showCertModal, () => setShowCertModal(false));
  useEscapeKey(Boolean(showIdModal), () => setShowIdModal(null));
  useEscapeKey(showRequestModal, () => setShowRequestModal(false));

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      if (isFounder) {
        const [dirRes, billRes, certRes, idRes] = await Promise.all([
          apiFetch<{
            institutes: DirectoryInstitute[];
            teachers: DirectoryPerson[];
            students: DirectoryPerson[];
          }>('/api/billing-credentials/directory'),
          apiFetch<{ bills: InstitutionPlanBill[]; summary: typeof billSummary }>(
            '/api/billing-credentials/plan-bills'
          ),
          apiFetch<{ certificates: InstitutionCertificate[] }>(
            '/api/billing-credentials/institution-certificates'
          ),
          apiFetch<{ cards: OfficialIdCard[] }>('/api/billing-credentials/id-cards'),
        ]);
        setDirInstitutes(dirRes.institutes || []);
        setDirTeachers(dirRes.teachers || []);
        setDirStudents(dirRes.students || []);
        setBills(billRes.bills || []);
        if (billRes.summary) setBillSummary(billRes.summary);
        setCertificates(certRes.certificates || []);
        setIdCards(idRes.cards || []);

        if (!billInstId && dirRes.institutes?.[0]?.id) {
          setBillInstId(dirRes.institutes[0].id);
        }
        if (!certInstId && dirRes.institutes?.[0]?.id) {
          const first = dirRes.institutes[0];
          setCertInstId(first.id);
          setCertPrincipal(first.adminName || '');
          setCertAddress(first.address || '');
        }
      } else if (isInstitute) {
        const [billRes, certRes, idRes] = await Promise.all([
          apiFetch<{ bills: InstitutionPlanBill[]; summary: typeof billSummary }>(
            '/api/billing-credentials/plan-bills'
          ),
          apiFetch<{ certificates: InstitutionCertificate[] }>(
            '/api/billing-credentials/institution-certificates'
          ),
          apiFetch<{ cards: OfficialIdCard[] }>('/api/billing-credentials/id-cards'),
        ]);
        setBills(billRes.bills || []);
        if (billRes.summary) setBillSummary(billRes.summary);
        setCertificates(certRes.certificates || []);
        setIdCards(idRes.cards || []);
      } else {
        // Teacher or Student: read ONLY their own official ID card(s)
        const idRes = await apiFetch<{ cards: OfficialIdCard[] }>(
          '/api/billing-credentials/id-cards'
        );
        setIdCards(idRes.cards || []);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load billing and credential records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [mode]);

  const handlePrintPreview = () => {
    document.body.classList.add('printing-official-document');
    const cleanup = () => {
      document.body.classList.remove('printing-official-document');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1200);
    }, 80);
  };

  const handleUploadIdPhoto = async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a PNG, JPG, or WEBP photo for the ID card.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('ID card photo must be under 5 MB.');
      return;
    }
    setIdUploadingPhoto(true);
    setError('');
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read photo file.'));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch<{ url: string }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, dataBase64 }),
      });
      if (res.url) setIdPhotoUrl(res.url);
    } catch (err: any) {
      setError(err?.message || 'Photo upload failed.');
    } finally {
      setIdUploadingPhoto(false);
    }
  };

  const handleUpdateExistingCardPhoto = async (cardId: string, file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a PNG, JPG, or WEBP photo for the ID card.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('ID card photo must be under 5 MB.');
      return;
    }
    setUpdatingCardPhotoId(cardId);
    setError('');
    setNotice('');
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read photo file.'));
        reader.readAsDataURL(file);
      });
      const uploadRes = await apiFetch<{ url: string }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, dataBase64 }),
      });
      if (!uploadRes.url) {
        throw new Error('Photo upload did not return an image URL.');
      }
      const patchEndpoint = isFounder
        ? `/api/billing-credentials/id-cards/${encodeURIComponent(cardId)}`
        : `/api/billing-credentials/id-cards/${encodeURIComponent(cardId)}/photo`;
      const patchRes = await apiFetch<{ card: OfficialIdCard }>(patchEndpoint, {
        method: 'PATCH',
        body: JSON.stringify({ photoUrl: uploadRes.url }),
      });
      if (patchRes.card) {
        setIdCards((prev) => prev.map((c) => (c.id === cardId ? patchRes.card : c)));
      } else {
        await loadAll();
      }
      setNotice('Official ID card portrait photo updated.');
    } catch (err: any) {
      setError(err?.message || 'Could not update ID card photo.');
    } finally {
      setUpdatingCardPhotoId(null);
    }
  };

  // Founder: Create Plan Bill
  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billInstId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{
        bill: InstitutionPlanBill;
        certificate?: InstitutionCertificate | null;
      }>('/api/billing-credentials/plan-bills', {
        method: 'POST',
        body: JSON.stringify({
          instituteId: billInstId,
          planType: billPlanType,
          planName: billPlanName.trim(),
          billingCycle: billCycle,
          maxTeachers: Number(billMaxTeachers) || 30,
          maxStudents: Number(billMaxStudents) || 500,
          aiDailyLimit: Number(billAiLimit) || 500,
          customFeatures: billFeatures
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          subtotal: Number(billSubtotal) || 0,
          discount: Number(billDiscount) || 0,
          taxPercent: Number(billTaxPercent) || 0,
          currency: billCurrency,
          status: billStatus,
          paymentMethod: billPayMethod.trim(),
          paymentReference: billPayRef.trim(),
          validFrom: billValidFrom,
          validUntil: billValidUntil,
          notes: billNotes.trim(),
          autoIssueCertificate: billAutoCert,
        }),
      });
      setShowBillModal(false);
      setNotice(
        res.certificate
          ? `Official bill ${res.bill.billNo} and School Certificate ${res.certificate.certNo} issued!`
          : `Official plan bill ${res.bill.billNo} issued to ${res.bill.instituteName}.`
      );
      await loadAll();
      setPreview({ kind: 'bill', data: res.bill });
    } catch (err: any) {
      setError(err?.message || 'Could not issue plan bill.');
    } finally {
      setBusy(false);
    }
  };

  // Founder: Mark Bill Paid
  const handleMarkBillPaid = async (bill: InstitutionPlanBill) => {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/billing-credentials/plan-bills/${bill.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'paid',
          paymentMethod: bill.paymentMethod || 'Confirmed by Admin',
        }),
      });
      setNotice(`Bill ${bill.billNo} marked PAID and institution plan activated.`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not update bill status.');
    } finally {
      setBusy(false);
    }
  };

  // Founder: Quick Issue Certificate from an existing Bill
  const handleQuickCertFromBill = async (bill: InstitutionPlanBill) => {
    setBusy(true);
    setError('');
    try {
      const inst = dirInstitutes.find((i) => i.id === bill.instituteId);
      const res = await apiFetch<{ certificate: InstitutionCertificate }>(
        '/api/billing-credentials/institution-certificates',
        {
          method: 'POST',
          body: JSON.stringify({
            instituteId: bill.instituteId,
            billId: bill.id,
            certificateTitle: 'Official Partner Institution & Plan Certificate',
            planName: bill.planName,
            principalName: inst?.adminName || '',
            instituteAddress: bill.instituteAddress || inst?.address || '',
            validFrom: bill.validFrom || todayDate(),
            validUntil: bill.validUntil || defaultExpiryDate(),
          }),
        }
      );
      setNotice(`Official Certificate ${res.certificate.certNo} issued to ${bill.instituteName}.`);
      await loadAll();
      setPreview({ kind: 'certificate', data: res.certificate });
    } catch (err: any) {
      setError(err?.message || 'Could not issue certificate.');
    } finally {
      setBusy(false);
    }
  };

  // Founder: Create School Certificate
  const handleCreateCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certInstId) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ certificate: InstitutionCertificate }>(
        '/api/billing-credentials/institution-certificates',
        {
          method: 'POST',
          body: JSON.stringify({
            instituteId: certInstId,
            certificateTitle: certTitle.trim(),
            planName: certPlanName.trim(),
            principalName: certPrincipal.trim(),
            instituteAddress: certAddress.trim(),
            summaryText: certSummary.trim(),
            validFrom: certValidFrom,
            validUntil: certValidUntil,
          }),
        }
      );
      setShowCertModal(false);
      setNotice(`Official Certificate ${res.certificate.certNo} issued.`);
      await loadAll();
      setPreview({ kind: 'certificate', data: res.certificate });
    } catch (err: any) {
      setError(err?.message || 'Could not issue school certificate.');
    } finally {
      setBusy(false);
    }
  };

  // Founder: Issue Teacher or Student ID Card
  const handleCreateIdCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idTargetUserId) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ card: OfficialIdCard }>('/api/billing-credentials/id-cards', {
        method: 'POST',
        body: JSON.stringify({
          userId: idTargetUserId,
          departmentOrGrade: idDeptOrGrade.trim(),
          designationOrRoll: idDesigOrRoll.trim(),
          bloodGroup: idBloodGroup.trim(),
          emergencyContact: idEmergency.trim(),
          photoUrl: idPhotoUrl.trim(),
          validFrom: idValidFrom,
          validUntil: idValidUntil,
        }),
      });
      setShowIdModal(null);
      setIdDeptOrGrade('');
      setIdDesigOrRoll('');
      setIdBloodGroup('');
      setIdEmergency('');
      setIdPhotoUrl('');
      const roleLabel =
        res.card.cardRole === 'institute'
          ? 'Institution'
          : res.card.cardRole === 'teacher'
          ? 'Teacher'
          : 'Student';
      setNotice(
        `Official ${roleLabel} ID Card ${res.card.cardNo} issued to ${res.card.holderName}.`
      );
      await loadAll();
      setPreview({ kind: 'id_card', data: res.card });
    } catch (err: any) {
      setError(err?.message || 'Could not issue official ID card.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCertStatus = async (cert: InstitutionCertificate) => {
    setBusy(true);
    try {
      const next = cert.status === 'active' ? 'revoked' : 'active';
      await apiFetch(`/api/billing-credentials/institution-certificates/${cert.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not update certificate.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCardStatus = async (card: OfficialIdCard) => {
    setBusy(true);
    try {
      const next = card.status === 'active' ? 'revoked' : 'active';
      await apiFetch(`/api/billing-credentials/id-cards/${card.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not update ID card.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRecord = async (kind: 'bill' | 'certificate' | 'id_card', id: string) => {
    setBusy(true);
    setError('');
    try {
      const path =
        kind === 'bill'
          ? `/api/billing-credentials/plan-bills/${id}`
          : kind === 'certificate'
          ? `/api/billing-credentials/institution-certificates/${id}`
          : `/api/billing-credentials/id-cards/${id}`;
      await apiFetch(path, { method: 'DELETE' });
      setNotice('Record removed.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  // Institute: Submit Plan / Custom Plan Purchase Request
  const handleSubmitPlanRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ bill: InstitutionPlanBill }>(
        '/api/billing-credentials/plan-bills/request',
        {
          method: 'POST',
          body: JSON.stringify({
            planType: reqPlanType,
            planName: reqPlanName.trim(),
            billingCycle: reqCycle,
            maxTeachers: Number(reqTeachers) || 30,
            maxStudents: Number(reqStudents) || 500,
            customFeatures: reqFeatures
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean),
            notes: reqNotes.trim(),
          }),
        }
      );
      setShowRequestModal(false);
      setReqNotes('');
      setNotice(
        `Plan request ${res.bill.billNo} sent to the Founder. Your official bill and certificate will appear here once issued.`
      );
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not submit plan request.');
    } finally {
      setBusy(false);
    }
  };

  const openIdModal = (role: 'institute' | 'teacher' | 'student') => {
    if (role === 'institute') {
      const firstInst = dirInstitutes.find((i) => i.adminUserId);
      setIdTargetUserId(firstInst?.adminUserId || '');
      setIdDeptOrGrade(firstInst?.name || 'Verified Partner Institution');
      setIdDesigOrRoll('Institution Admin / Principal');
    } else {
      const list = role === 'teacher' ? dirTeachers : dirStudents;
      setIdTargetUserId(list[0]?.id || '');
      setIdDeptOrGrade(role === 'teacher' ? 'Science & Mathematics Faculty' : 'Grade 10 · Section A');
      setIdDesigOrRoll(role === 'teacher' ? 'Senior Educator' : 'Roll No. 101');
    }
    setIdBloodGroup('');
    setIdEmergency('');
    setIdPhotoUrl('');
    setIdValidFrom(todayDate());
    setIdValidUntil(defaultExpiryDate());
    setShowIdModal(role);
  };

  // Computed live bill preview total inside Founder Create Bill modal
  const liveCalc = useMemo(() => {
    const sub = Math.max(0, Number(billSubtotal) || 0);
    const disc = Math.min(sub, Math.max(0, Number(billDiscount) || 0));
    const taxable = Math.max(0, sub - disc);
    const tax = Math.round((taxable * Math.max(0, Number(billTaxPercent) || 0)) / 100);
    return { taxable, tax, total: taxable + tax };
  }, [billSubtotal, billDiscount, billTaxPercent]);

  const instituteCards = useMemo(
    () => idCards.filter((c) => c.cardRole === 'institute'),
    [idCards]
  );
  const teacherCards = useMemo(
    () => idCards.filter((c) => c.cardRole === 'teacher'),
    [idCards]
  );
  const studentCards = useMemo(
    () => idCards.filter((c) => c.cardRole === 'student'),
    [idCards]
  );

  const q = search.trim().toLowerCase();
  const filteredBills = useMemo(
    () =>
      bills.filter((b) => {
        if (statusFilter !== 'all' && b.status !== statusFilter) return false;
        if (!q) return true;
        return (
          b.billNo.toLowerCase().includes(q) ||
          b.instituteName.toLowerCase().includes(q) ||
          b.planName.toLowerCase().includes(q)
        );
      }),
    [bills, q, statusFilter]
  );

  const filteredCertificates = useMemo(
    () =>
      certificates.filter((c) => {
        if (!q) return true;
        return (
          c.certNo.toLowerCase().includes(q) ||
          c.instituteName.toLowerCase().includes(q) ||
          c.planName.toLowerCase().includes(q) ||
          c.verificationCode.toLowerCase().includes(q)
        );
      }),
    [certificates, q]
  );

  const filterCards = (list: OfficialIdCard[]) =>
    list.filter((c) => {
      if (!q) return true;
      return (
        c.cardNo.toLowerCase().includes(q) ||
        c.holderName.toLowerCase().includes(q) ||
        c.instituteName.toLowerCase().includes(q) ||
        c.departmentOrGrade.toLowerCase().includes(q) ||
        c.designationOrRoll.toLowerCase().includes(q)
      );
    });

  // =========================================================================
  // PERSONAL ID CARD VIEW (Teacher or Student — Strictly Read-Only)
  // =========================================================================
  if (isPersonalIdMode) {
    const isTeacher = mode === 'teacher';
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {isTeacher ? 'My Official Teacher ID Card' : 'My Official Student ID Card'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Official EDU by DeenJourney identity credential issued and verified exclusively by Platform Admin.
            </p>
          </div>
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            Loading your official ID card...
          </div>
        ) : idCards.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
            <IdCard className="mx-auto h-10 w-10 text-slate-400" />
            <h3 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-white">
              No Official {isTeacher ? 'Teacher' : 'Student'} ID Card Issued Yet
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Official App ID Cards are created and authorized only by the EDU by DeenJourney Admin. Once issued for your account, it will appear here ready for viewing and printing.
            </p>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            {idCards.map((card) => (
              <div
                key={card.id}
                className="flex flex-col items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-6 dark:border-slate-800 dark:bg-slate-900/60"
              >
                <OfficialIdCardDocument card={card} />
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreview({ kind: 'id_card', data: card })}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    <Printer className="h-3.5 w-3.5" /> Open Print / Save PDF View
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {preview && (
          <DocumentPreviewModal
            preview={preview}
            onClose={() => setPreview(null)}
            onPrint={handlePrintPreview}
          />
        )}
      </div>
    );
  }

  // =========================================================================
  // FOUNDER (ADMIN) & INSTITUTE VIEWS
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {isFounder
              ? 'Institution Plan Billing, Certificates & Official ID Cards'
              : 'Plan Bills, Official School Certificate & Campus ID Cards'}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isFounder
              ? 'Admin-only authority to issue Standard & Custom Plan Bills, branded EDU by DeenJourney Institution Certificates, and official Teacher & Student App ID Cards.'
              : 'View and print your Founder-issued plan bills, official branded EDU by DeenJourney certificate, and Admin-issued campus ID cards.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>

          {isFounder && (
            <>
              <button
                type="button"
                onClick={() => setShowBillModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <FilePlus2 className="h-3.5 w-3.5" /> Issue Plan Bill
              </button>
              <button
                type="button"
                onClick={() => setShowCertModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <Award className="h-3.5 w-3.5" /> Issue School Cert
              </button>
              <button
                type="button"
                onClick={() => openIdModal('institute')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <Building2 className="h-3.5 w-3.5" /> Institute ID
              </button>
              <button
                type="button"
                onClick={() => openIdModal('teacher')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <IdCard className="h-3.5 w-3.5" /> Teacher ID
              </button>
              <button
                type="button"
                onClick={() => openIdModal('student')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <GraduationCap className="h-3.5 w-3.5" /> Student ID
              </button>
            </>
          )}

          {isInstitute && (
            <button
              type="button"
              onClick={() => setShowRequestModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Plus className="h-3.5 w-3.5" /> Request Plan / Custom Plan
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">
            {isFounder ? 'Total Plan Revenue Billed' : 'Total Plan Bills'}
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatMoney(billSummary.totalBilled)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {billSummary.paidCount} paid · {billSummary.unpaidCount} unpaid · {billSummary.requestedCount} requested
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Collected / Pending</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatMoney(billSummary.totalCollected)}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-slate-500">
            Pending: {formatMoney(billSummary.totalPending)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Official School Certificates</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {certificates.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {certificates.filter((c) => c.status === 'active').length} active verified certificates
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Official App ID Cards</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {idCards.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {instituteCards.length} institute · {teacherCards.length} teacher · {studentCards.length} student IDs
          </p>
        </div>
      </div>

      {/* Sub-Navigation + Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="flex flex-wrap gap-1.5">
          {isFounder ? (
            <>
              {(
                [
                  { id: 'bills', label: `Plan Bills (${bills.length})`, icon: CreditCard },
                  { id: 'certificates', label: `School Certificates (${certificates.length})`, icon: Award },
                  { id: 'institute_ids', label: `Institute ID Cards (${instituteCards.length})`, icon: Building2 },
                  { id: 'teacher_ids', label: `Teacher ID Cards (${teacherCards.length})`, icon: Users },
                  { id: 'student_ids', label: `Student ID Cards (${studentCards.length})`, icon: GraduationCap },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = founderTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFounderTab(t.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </>
          ) : (
            <>
              {(
                [
                  { id: 'bills', label: `My Plan Bills (${bills.length})`, icon: CreditCard },
                  { id: 'certificates', label: `Official Certificates (${certificates.length})`, icon: Award },
                  { id: 'campus_ids', label: `Campus ID Cards (${idCards.length})`, icon: IdCard },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = instituteTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setInstituteTab(t.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search number, school, or name..."
              className="w-56 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
          {((isFounder && founderTab === 'bills') || (isInstitute && instituteTab === 'bills')) && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="all">All statuses</option>
              <option value="paid">Paid</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partial</option>
              <option value="requested">Requested</option>
              <option value="cancelled">Cancelled</option>
            </select>
          )}
        </div>
      </div>

      {/* TAB CONTENT: PLAN BILLS */}
      {((isFounder && founderTab === 'bills') || (isInstitute && instituteTab === 'bills')) && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {filteredBills.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {isFounder
                ? 'No institution plan bills yet. Click "Issue Plan Bill" to bill a school for a Standard or Custom Plan.'
                : 'No plan bills issued yet. Click "Request Plan / Custom Plan" to request custom pricing from the Founder.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                    <th className="px-4 py-3">Bill No.</th>
                    <th className="px-4 py-3">Institution</th>
                    <th className="px-4 py-3">Plan & Limits</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredBills.map((bill) => (
                    <tr key={bill.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-mono font-semibold text-slate-900 dark:text-white">
                          {bill.billNo}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {formatDisplayDate(bill.createdAt)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {bill.instituteName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{bill.instituteEmail}</p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {bill.planName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {bill.planType === 'custom' ? 'Custom Plan' : 'Standard Plan'} ·{' '}
                          {formatCycle(bill.billingCycle)} · {bill.maxTeachers}T / {bill.maxStudents}S
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right align-top">
                        <p className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                          {formatMoney(bill.totalAmount, bill.currency)}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                          Paid: {formatMoney(bill.paidAmount, bill.currency)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`font-mono text-[11px] font-bold uppercase ${
                            bill.status === 'paid'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : bill.status === 'requested'
                              ? 'text-blue-700 dark:text-blue-400'
                              : bill.status === 'cancelled'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {bill.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right align-top">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreview({ kind: 'bill', data: bill })}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Printer className="h-3 w-3" /> View / Print
                          </button>

                          {isFounder && bill.status !== 'paid' && bill.status !== 'cancelled' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleMarkBillPaid(bill)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Mark Paid
                            </button>
                          )}

                          {isFounder && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleQuickCertFromBill(bill)}
                              title="Issue Official Partner Certificate for this Institution"
                              className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                            >
                              <Award className="h-3 w-3" /> Issue Cert
                            </button>
                          )}

                          {isFounder && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteRecord('bill', bill.id)}
                              title="Delete Bill"
                              className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT: OFFICIAL SCHOOL CERTIFICATES */}
      {((isFounder && founderTab === 'certificates') ||
        (isInstitute && instituteTab === 'certificates')) && (
        <div className="space-y-4">
          {filteredCertificates.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              {isFounder
                ? 'No official institution certificates issued yet. Click "Issue School Cert" to generate one with the EDU by DeenJourney logo.'
                : 'No official school certificate issued yet. Once the Founder authorizes your institution plan, your branded certificate will appear here.'}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredCertificates.map((cert) => (
                <div
                  key={cert.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400">
                          {cert.certNo} · {cert.verificationCode}
                        </p>
                        <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                          {cert.instituteName}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                          {cert.certificateTitle}
                        </p>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-bold uppercase ${
                          cert.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {cert.status}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                      <div>
                        <p className="text-[11px] text-slate-500">Plan</p>
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {cert.planName}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">Valid Until</p>
                        <p className="font-mono font-medium text-slate-900 dark:text-slate-100">
                          {formatDisplayDate(cert.validUntil)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setPreview({ kind: 'certificate', data: cert })}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <Printer className="h-3.5 w-3.5" /> View & Print Certificate
                    </button>

                    {isFounder && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleCertStatus(cert)}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                        >
                          {cert.status === 'active' ? 'Revoke' : 'Reactivate'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteRecord('certificate', cert.id)}
                          className="rounded p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT: INSTITUTE, TEACHER & STUDENT ID CARDS */}
      {((isFounder &&
        (founderTab === 'institute_ids' ||
          founderTab === 'teacher_ids' ||
          founderTab === 'student_ids')) ||
        (isInstitute && instituteTab === 'campus_ids')) && (
        <div className="space-y-4">
          {isInstitute && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                Your Official Institution Admin ID Card is automatically issued upon approval and login. You can upload your Principal photo / logo on your Institution ID Card and print all verified campus ID cards here.
              </span>
            </div>
          )}

          {(() => {
            const list = isFounder
              ? filterCards(
                  founderTab === 'institute_ids'
                    ? instituteCards
                    : founderTab === 'teacher_ids'
                    ? teacherCards
                    : studentCards
                )
              : filterCards(idCards);

            if (list.length === 0) {
              return (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  No official ID cards found in this view.
                  {isFounder && (
                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={() =>
                          openIdModal(
                            founderTab === 'institute_ids'
                              ? 'institute'
                              : founderTab === 'teacher_ids'
                              ? 'teacher'
                              : 'student'
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
                      >
                        <Plus className="h-3.5 w-3.5" /> Issue{' '}
                        {founderTab === 'institute_ids'
                          ? 'Institution'
                          : founderTab === 'teacher_ids'
                          ? 'Teacher'
                          : 'Student'}{' '}
                        ID Card
                      </button>
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div className="grid gap-5 lg:grid-cols-2">
                {list.map((card) => (
                  <div
                    key={card.id}
                    className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-5 dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <OfficialIdCardDocument card={card} />
                    <div className="flex w-full max-w-[440px] flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setPreview({ kind: 'id_card', data: card })}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                      >
                        <Printer className="h-3.5 w-3.5" /> Print / Save PDF
                      </button>

                      {isInstitute && card.cardRole === 'institute' && (
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                          <Upload className="h-3 w-3" />
                          {updatingCardPhotoId === card.id ? 'Uploading...' : 'Upload Photo'}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={updatingCardPhotoId === card.id}
                            className="hidden"
                            onChange={(e) => {
                              handleUpdateExistingCardPhoto(card.id, e.target.files?.[0] || null);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}

                      {isFounder && (
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                            <Upload className="h-3 w-3" />
                            {updatingCardPhotoId === card.id ? 'Uploading...' : 'Update Photo'}
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              disabled={updatingCardPhotoId === card.id}
                              className="hidden"
                              onChange={(e) => {
                                handleUpdateExistingCardPhoto(card.id, e.target.files?.[0] || null);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleCardStatus(card)}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                          >
                            {card.status === 'active' ? 'Revoke Card' : 'Reactivate'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteRecord('id_card', card.id)}
                            className="rounded p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {/* ================================================================= */}
      {/* FOUNDER MODAL 1: ISSUE STANDARD OR CUSTOM PLAN BILL               */}
      {/* ================================================================= */}
      {isFounder && showBillModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleCreateBill}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Issue Institution Plan / Custom Plan Bill
                </h3>
                <p className="text-xs text-slate-500">
                  Admin-only official billing for schools and institutions.
                </p>
              </div>
              <button type="button" onClick={() => setShowBillModal(false)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Select Institution / School
                </label>
                <select
                  required
                  value={billInstId}
                  onChange={(e) => setBillInstId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">Choose an institution...</option>
                  {dirInstitutes.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.name} ({inst.adminEmail}) — {inst.status}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Plan Type
                </label>
                <select
                  value={billPlanType}
                  onChange={(e) => setBillPlanType(e.target.value as 'standard' | 'custom')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="custom">Custom Plan</option>
                  <option value="standard">Standard Plan</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Billing Cycle
                </label>
                <select
                  value={billCycle}
                  onChange={(e) => setBillCycle(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="annual">Annual</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="monthly">Monthly</option>
                  <option value="one_time">One-Time</option>
                  <option value="custom">Custom Term</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Plan Name
                </label>
                <input
                  type="text"
                  required
                  value={billPlanName}
                  onChange={(e) => setBillPlanName(e.target.value)}
                  placeholder="e.g., Custom Campus Enterprise Plan"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Max Teachers
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={billMaxTeachers}
                    onChange={(e) => setBillMaxTeachers(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Max Students
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={billMaxStudents}
                    onChange={(e) => setBillMaxStudents(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Daily AI Limit
                  </label>
                  <input
                    type="number"
                    min={20}
                    value={billAiLimit}
                    onChange={(e) => setBillAiLimit(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Included Custom Features (one per line)
                </label>
                <textarea
                  rows={3}
                  value={billFeatures}
                  onChange={(e) => setBillFeatures(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:col-span-2 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Currency
                  </label>
                  <select
                    value={billCurrency}
                    onChange={(e) => setBillCurrency(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="AED">AED</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Subtotal
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={billSubtotal}
                    onChange={(e) => setBillSubtotal(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Discount
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={billDiscount}
                    onChange={(e) => setBillDiscount(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Tax (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={billTaxPercent}
                    onChange={(e) => setBillTaxPercent(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-2.5 text-xs sm:col-span-2 dark:bg-slate-800/80">
                <span className="text-slate-600 dark:text-slate-300">
                  Taxable: <span className="font-mono font-semibold">{formatMoney(liveCalc.taxable, billCurrency)}</span> · Tax:{' '}
                  <span className="font-mono font-semibold">{formatMoney(liveCalc.tax, billCurrency)}</span>
                </span>
                <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                  Total: {formatMoney(liveCalc.total, billCurrency)}
                </span>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Payment Status
                </label>
                <select
                  value={billStatus}
                  onChange={(e) => setBillStatus(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="paid">Paid (Activates Plan Immediately)</option>
                  <option value="unpaid">Unpaid Invoice</option>
                  <option value="partial">Partially Paid</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Payment Method
                </label>
                <input
                  type="text"
                  value={billPayMethod}
                  onChange={(e) => setBillPayMethod(e.target.value)}
                  placeholder="Bank Transfer / UPI / Card"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Payment Reference (Optional)
                </label>
                <input
                  type="text"
                  value={billPayRef}
                  onChange={(e) => setBillPayRef(e.target.value)}
                  placeholder="UTR / Transaction ID"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Valid From
                  </label>
                  <input
                    type="date"
                    value={billValidFrom}
                    onChange={(e) => setBillValidFrom(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Valid Until
                  </label>
                  <input
                    type="date"
                    value={billValidUntil}
                    onChange={(e) => setBillValidUntil(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Billing Notes (Optional)
                </label>
                <input
                  type="text"
                  value={billNotes}
                  onChange={(e) => setBillNotes(e.target.value)}
                  placeholder="Any custom terms or support notes"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <label className="flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs font-medium text-amber-950 sm:col-span-2 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                <input
                  type="checkbox"
                  checked={billAutoCert}
                  onChange={(e) => setBillAutoCert(e.target.checked)}
                  className="h-4 w-4 accent-amber-600"
                />
                <span>
                  Also issue the Official Partner Institution Certificate (with EDU by DeenJourney logo) immediately
                </span>
              </label>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBillModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {busy ? 'Issuing...' : 'Issue Official Bill'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* FOUNDER MODAL 2: ISSUE OFFICIAL SCHOOL CERTIFICATE                */}
      {/* ================================================================= */}
      {isFounder && showCertModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleCreateCertificate}
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Issue Official Institution Certificate
                </h3>
                <p className="text-xs text-slate-500">
                  Includes the official EDU by DeenJourney logo, verification code & Founder signature.
                </p>
              </div>
              <button type="button" onClick={() => setShowCertModal(false)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Institution / School
                </label>
                <select
                  required
                  value={certInstId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setCertInstId(id);
                    const found = dirInstitutes.find((i) => i.id === id);
                    if (found) {
                      setCertPrincipal(found.adminName || '');
                      setCertAddress(found.address || '');
                      setCertPlanName(found.plan || 'Custom Campus Plan');
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">Choose an institution...</option>
                  {dirInstitutes.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.name} ({inst.adminEmail})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Certificate Title
                </label>
                <input
                  type="text"
                  required
                  value={certTitle}
                  onChange={(e) => setCertTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Authorized Plan Name
                  </label>
                  <input
                    type="text"
                    required
                    value={certPlanName}
                    onChange={(e) => setCertPlanName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Principal / Admin Name
                  </label>
                  <input
                    type="text"
                    value={certPrincipal}
                    onChange={(e) => setCertPrincipal(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Institution Address
                </label>
                <input
                  type="text"
                  value={certAddress}
                  onChange={(e) => setCertAddress(e.target.value)}
                  placeholder="Campus address printed on certificate"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Valid From
                  </label>
                  <input
                    type="date"
                    value={certValidFrom}
                    onChange={(e) => setCertValidFrom(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Valid Until
                  </label>
                  <input
                    type="date"
                    value={certValidUntil}
                    onChange={(e) => setCertValidUntil(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Custom Citation Statement (Optional)
                </label>
                <textarea
                  rows={3}
                  value={certSummary}
                  onChange={(e) => setCertSummary(e.target.value)}
                  placeholder="Leave blank to use the standard official EDU by DeenJourney accreditation statement."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCertModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {busy ? 'Issuing...' : 'Issue Official Certificate'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* FOUNDER MODAL 3: ISSUE OFFICIAL TEACHER OR STUDENT ID CARD        */}
      {/* ================================================================= */}
      {isFounder && showIdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleCreateIdCard}
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Issue Official{' '}
                  {showIdModal === 'institute'
                    ? 'Institution'
                    : showIdModal === 'teacher'
                    ? 'Teacher'
                    : 'Student'}{' '}
                  App ID Card
                </h3>
                <p className="text-xs text-slate-500">
                  Admin-only issuance. Appears immediately in the {showIdModal}&apos;s dashboard.
                </p>
              </div>
              <button type="button" onClick={() => setShowIdModal(null)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Select{' '}
                  {showIdModal === 'institute'
                    ? 'Institution Admin'
                    : showIdModal === 'teacher'
                    ? 'Teacher'
                    : 'Student'}{' '}
                  Account
                </label>
                <select
                  required
                  value={idTargetUserId}
                  onChange={(e) => setIdTargetUserId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">Choose account...</option>
                  {showIdModal === 'institute'
                    ? dirInstitutes
                        .filter((inst) => Boolean(inst.adminUserId))
                        .map((inst) => (
                          <option key={inst.id} value={inst.adminUserId}>
                            {inst.adminName || inst.name} ({inst.adminEmail}) — {inst.name}
                          </option>
                        ))
                    : (showIdModal === 'teacher' ? dirTeachers : dirStudents).map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.name} ({person.email}) — {person.instituteName}
                        </option>
                      ))}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {showIdModal === 'institute'
                      ? 'Institution / Campus'
                      : showIdModal === 'teacher'
                      ? 'Department / Subject'
                      : 'Grade / Class'}
                  </label>
                  <input
                    type="text"
                    required
                    value={idDeptOrGrade}
                    onChange={(e) => setIdDeptOrGrade(e.target.value)}
                    placeholder={
                      showIdModal === 'institute'
                        ? 'Al-Noor International Academy'
                        : showIdModal === 'teacher'
                        ? 'Mathematics Faculty'
                        : 'Grade 10 · Section A'
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {showIdModal === 'institute'
                      ? 'Official Title / Role'
                      : showIdModal === 'teacher'
                      ? 'Designation / Faculty ID'
                      : 'Roll Number / Reg ID'}
                  </label>
                  <input
                    type="text"
                    required
                    value={idDesigOrRoll}
                    onChange={(e) => setIdDesigOrRoll(e.target.value)}
                    placeholder={
                      showIdModal === 'institute'
                        ? 'Institution Admin / Principal'
                        : showIdModal === 'teacher'
                        ? 'Senior Mathematics Teacher'
                        : 'Roll No. 10-A-04'
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Blood Group (Optional)
                  </label>
                  <input
                    type="text"
                    value={idBloodGroup}
                    onChange={(e) => setIdBloodGroup(e.target.value)}
                    placeholder="e.g., O+"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Emergency Contact (Optional)
                  </label>
                  <input
                    type="text"
                    value={idEmergency}
                    onChange={(e) => setIdEmergency(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  ID Card Portrait Photo (Recommended — Uploaded Photo Appears on Official Photo ID Card)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  {idPhotoUrl ? (
                    <div className="relative h-16 w-14 shrink-0 overflow-hidden rounded-lg border-2 border-blue-200 bg-slate-100 shadow-xs">
                      <img
                        src={idPhotoUrl}
                        alt="ID portrait preview"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="flex h-16 w-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-[10px] font-medium text-slate-400 dark:border-slate-700 dark:bg-slate-800">
                      Photo
                    </div>
                  )}
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <Upload className="h-3.5 w-3.5" />
                      {idUploadingPhoto ? 'Uploading...' : idPhotoUrl ? 'Change Photo' : 'Upload Photo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          handleUploadIdPhoto(e.target.files?.[0] || null);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <input
                      type="text"
                      value={idPhotoUrl}
                      onChange={(e) => setIdPhotoUrl(e.target.value)}
                      placeholder="Or paste https:// photo URL"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Valid From
                  </label>
                  <input
                    type="date"
                    value={idValidFrom}
                    onChange={(e) => setIdValidFrom(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Valid Until
                  </label>
                  <input
                    type="date"
                    value={idValidUntil}
                    onChange={(e) => setIdValidUntil(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowIdModal(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || idUploadingPhoto}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {busy
                  ? 'Issuing...'
                  : `Issue Official ${
                      showIdModal === 'institute'
                        ? 'Institution'
                        : showIdModal === 'teacher'
                        ? 'Teacher'
                        : 'Student'
                    } ID`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* INSTITUTE MODAL: REQUEST PLAN OR CUSTOM PLAN FROM FOUNDER         */}
      {/* ================================================================= */}
      {isInstitute && showRequestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleSubmitPlanRequest}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Request Standard or Custom Institution Plan
                </h3>
                <p className="text-xs text-slate-500">
                  The Founder will issue your official bill and EDU by DeenJourney school certificate.
                </p>
              </div>
              <button type="button" onClick={() => setShowRequestModal(false)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Plan Type
                  </label>
                  <select
                    value={reqPlanType}
                    onChange={(e) => setReqPlanType(e.target.value as 'standard' | 'custom')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="custom">Custom Plan</option>
                    <option value="standard">Standard Plan</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Preferred Cycle
                  </label>
                  <select
                    value={reqCycle}
                    onChange={(e) => setReqCycle(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="annual">Annual</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="monthly">Monthly</option>
                    <option value="custom">Custom Term</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Plan Name / Requirement Title
                </label>
                <input
                  type="text"
                  required
                  value={reqPlanName}
                  onChange={(e) => setReqPlanName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Teachers Needed
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={reqTeachers}
                    onChange={(e) => setReqTeachers(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Students Needed
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={reqStudents}
                    onChange={(e) => setReqStudents(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Requested Features (one per line)
                </label>
                <textarea
                  rows={3}
                  value={reqFeatures}
                  onChange={(e) => setReqFeatures(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Notes for Founder (Optional)
                </label>
                <input
                  type="text"
                  value={reqNotes}
                  onChange={(e) => setReqNotes(e.target.value)}
                  placeholder="Preferred start date, campus branch details, etc."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRequestModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {busy ? 'Sending...' : 'Submit Plan Request'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PREVIEW & PRINT MODAL */}
      {preview && (
        <DocumentPreviewModal
          preview={preview}
          onClose={() => setPreview(null)}
          onPrint={handlePrintPreview}
        />
      )}
    </div>
  );
};

const DocumentPreviewModal: React.FC<{
  preview: PreviewItem;
  onClose: () => void;
  onPrint: () => void;
}> = ({ preview, onClose, onPrint }) => {
  const title =
    preview.kind === 'bill'
      ? `Official Plan Bill · ${preview.data.billNo}`
      : preview.kind === 'certificate'
      ? `Official Institution Certificate · ${preview.data.certNo}`
      : `Official ${
          preview.data.cardRole === 'institute'
            ? 'Institution'
            : preview.data.cardRole === 'teacher'
            ? 'Teacher'
            : 'Student'
        } ID Card · ${preview.data.cardNo}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 sm:p-6">
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="no-print flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <BadgeCheck className="h-4 w-4 text-blue-600" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              {title}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Printer className="h-3.5 w-3.5" /> Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div id="official-credential-print-sheet">
            {preview.kind === 'bill' && <InstitutionPlanBillDocument bill={preview.data} />}
            {preview.kind === 'certificate' && (
              <InstitutionCertificateDocument cert={preview.data} />
            )}
            {preview.kind === 'id_card' && <OfficialIdCardDocument card={preview.data} />}
          </div>
        </div>
      </div>
    </div>
  );
};
