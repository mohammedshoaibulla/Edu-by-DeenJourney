export type UserRole = 'founder' | 'institute' | 'fee_admin' | 'teacher' | 'student' | 'parent';

export type BoardSurface =
  | 'whiteboard'
  | 'blackboard-green'
  | 'blackboard-slate'
  | 'blueboard'
  | 'graph'
  | 'dots'
  | 'ruled'
  | 'coordinate'
  | 'custom';

export type DrawingTool =
  | 'select'
  | 'pan'
  | 'lasso'
  | 'pen'
  | 'pencil'
  | 'marker'
  | 'chalk'
  | 'highlighter'
  | 'circle'
  | 'square'
  | 'rect'
  | 'triangle'
  | 'polygon'
  | 'star'
  | 'line'
  | 'curve'
  | 'arrow'
  | 'text'
  | 'sticky'
  | 'laser'
  | 'eraser'
  | 'smart-eraser';

export interface Point {
  x: number;
  y: number;
}

export interface BoardElementBase {
  id: string;
  authorUid: string;
  color: string;
  strokeWidth: number;
  opacity?: number;
  fill?: string;
  createdAt: number;
}

export interface FreehandElement extends BoardElementBase {
  type: 'freehand' | 'pencil' | 'marker' | 'chalk' | 'highlighter';
  points: Point[];
}

export interface CircleElement extends BoardElementBase {
  type: 'circle';
  cx: number;
  cy: number;
  r: number;
  showMeasurements?: boolean;
}

export interface EllipseElement extends BoardElementBase {
  type: 'ellipse';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface RectElement extends BoardElementBase {
  type: 'rect' | 'square';
  x: number;
  y: number;
  width: number;
  height: number;
  showMeasurements?: boolean;
}

export interface TriangleElement extends BoardElementBase {
  type: 'triangle';
  p1: Point;
  p2: Point;
  p3: Point;
  showMeasurements?: boolean;
}

export interface PolygonElement extends BoardElementBase {
  type: 'polygon' | 'star';
  cx: number;
  cy: number;
  r: number;
  sides: number;
}

export interface LineElement extends BoardElementBase {
  type: 'line' | 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  showMeasurements?: boolean;
}

export interface CurveElement extends BoardElementBase {
  type: 'curve';
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  x2: number;
  y2: number;
}

export interface TextElement extends BoardElementBase {
  type: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number;
}

export interface StickyNoteElement extends BoardElementBase {
  type: 'sticky';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  noteColor: string;
}

export interface ImageElement extends BoardElementBase {
  type: 'image';
  x: number;
  y: number;
  width: number;
  height: number;
  src: string;
}

export interface GraphPlotElement extends BoardElementBase {
  type: 'graph_plot';
  x: number;
  y: number;
  width: number;
  height: number;
  expression: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  samples: { x: number; y: number }[];
}

export interface Shape3DElement extends BoardElementBase {
  type: 'shape_3d';
  shapeKind: 'cube' | 'cylinder' | 'cone' | 'sphere' | 'pyramid';
  x: number;
  y: number;
  size: number;
}

export interface AiNoteElement extends BoardElementBase {
  type: 'ai_note';
  x: number;
  y: number;
  width: number;
  title: string;
  lines: string[];
  variant: 'math' | 'correction' | 'assistant';
}

export interface DiagramElement extends BoardElementBase {
  type: 'diagram';
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  nodes: { id: string; label: string; x: number; y: number; shape?: 'box' | 'circle' }[];
  edges: { from: string; to: string; label?: string }[];
}

export type BoardElement =
  | FreehandElement
  | CircleElement
  | EllipseElement
  | RectElement
  | TriangleElement
  | PolygonElement
  | LineElement
  | CurveElement
  | TextElement
  | StickyNoteElement
  | ImageElement
  | GraphPlotElement
  | Shape3DElement
  | AiNoteElement
  | DiagramElement;

export interface BoardPage {
  id: string;
  title: string;
  elements: BoardElement[];
}

export interface BoardState {
  pages: BoardPage[];
  activePageIndex: number;
  surface: BoardSurface;
  customBgColor: string;
  allowStudentDrawing: boolean;
  chatRestricted?: boolean;
}

export interface BoardSnapshot {
  id: string;
  classroomId: string;
  label: string;
  createdBy: string;
  createdAt: number;
}

export interface BoardTemplate {
  id: string;
  name: string;
  surface: BoardSurface;
  pages: BoardPage[];
  createdBy: string;
  createdAt: number;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  instituteId: string | null;
  instituteName?: string;
  parentAccessKey?: string;
  studentId?: string;
  studentName?: string;
  status: 'active' | 'pending' | 'suspended';
  createdAt: number;
}

export interface UserIdentity {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
  role: UserRole;
  instituteId?: string | null;
  isGoogleSignedIn: boolean;
}

export type TeachingMode = 'online' | 'offline' | 'both';
export type ClassMode = 'online' | 'offline';

export interface Institute {
  id: string;
  name: string;
  adminUserId: string;
  adminName: string;
  adminEmail: string;
  phone: string;
  address: string;
  plan: 'free' | 'academy' | 'enterprise';
  aiDailyLimit: number;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  teachingMode?: TeachingMode;
  campusRooms?: string;
  campusTimings?: string;
  smartBoardEnabled?: boolean;
  isSuspended?: boolean;
  suspensionReason?: string;
  teacherCount?: number;
  studentCount?: number;
  classroomCount?: number;
  createdAt: number;
}

export interface Classroom {
  id: string;
  roomCode: string;
  title: string;
  subject: string;
  ownerUid: string;
  hostName: string;
  instituteId?: string | null;
  classMode?: ClassMode;
  roomLocation?: string;
  batchTiming?: string;
  smartBoardMode?: boolean;
  scheduledAt?: number | null;
  meetUri: string;
  meetSpaceName: string;
  defaultSurface: BoardSurface;
  customBgColor: string;
  allowStudentDrawing: boolean;
  chatRestricted?: boolean;
  lateThresholdMinutes: number;
  status: 'active' | 'scheduled' | 'ended';
  sessionStartedAt: number;
  createdAt: number;
  activeCount?: number;
}

export interface ParticipantPresence {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  color: string;
  joinedAt: number;
  cursor?: Point;
}

export interface AttendanceRecord {
  id: string;
  classroomId: string;
  classTitle?: string;
  sessionDate: string;
  participantUid: string;
  participantName: string;
  participantEmail: string;
  role: UserRole;
  status: 'present' | 'absent' | 'late' | 'excused' | 'left_early';
  source: 'manual' | 'studio_live';
  joinedAt: number;
  leftAt: number | null;
  durationSeconds: number;
  isOnline: boolean;
  notes?: string;
}

export interface ChatMessage {
  id: string;
  classroomId: string;
  senderUid: string;
  senderName: string;
  role: UserRole;
  recipientUid?: string | null;
  text: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  isQuestion: boolean;
  isAnswered: boolean;
  createdAt: number;
}

export interface RecordingEntry {
  id: string;
  classroomId: string;
  classTitle: string;
  ownerUid: string;
  recordedByName: string;
  title: string;
  durationSeconds: number;
  fileSizeBytes: number;
  driveFileId: string;
  webViewLink: string;
  playbackUrl: string;
  storageType: 'google_drive' | 'cloud_archive';
  thumbnailDataUrl: string;
  createdAt: number;
}

export interface HomeworkAssignment {
  id: string;
  classroomId: string;
  classTitle?: string;
  teacherUid: string;
  teacherName: string;
  title: string;
  description: string;
  questions: string[];
  dueDate: number;
  maxMarks: number;
  attachmentUrl?: string;
  attachmentName?: string;
  assignedStudentUid?: string | null;
  source: 'manual' | 'ai_generated';
  status: 'draft' | 'published';
  submissionCount?: number;
  mySubmission?: HomeworkSubmission | null;
  createdAt: number;
}

export interface HomeworkSubmission {
  id: string;
  homeworkId: string;
  studentUid: string;
  studentName: string;
  studentEmail: string;
  answerText: string;
  attachmentUrl?: string;
  attachmentName?: string;
  marks: number | null;
  feedback: string;
  status: 'submitted' | 'graded';
  submittedAt: number;
  gradedAt: number | null;
}

export interface AiMathSolution {
  detected: string;
  answer: string;
  steps: string[];
  conceptExplanation?: string;
}

export interface AiMistakeItem {
  original: string;
  correction: string;
  explanation: string;
  category: 'math' | 'factual' | 'formula' | 'spelling';
}

export interface AiAnalysisResult {
  summary: string;
  equations: AiMathSolution[];
  mistakes: AiMistakeItem[];
  analyzedAt: number;
}

export interface AiAssistantOutput {
  action: string;
  title: string;
  content: string;
  items?: string[];
  diagram?: {
    title: string;
    nodes: { id: string; label: string; x: number; y: number; shape?: 'box' | 'circle' }[];
    edges: { from: string; to: string; label?: string }[];
  };
  generatedAt: number;
}

export type FormFieldType =
  | 'short_text'
  | 'long_text'
  | 'email'
  | 'phone'
  | 'date'
  | 'number'
  | 'dropdown'
  | 'multiple_choice'
  | 'checkboxes'
  | 'file_upload'
  | 'document_upload'
  | 'address';

export interface CustomFormField {
  id: string;
  type: FormFieldType;
  label: string;
  placeholder?: string;
  required: boolean;
  options?: string[];
  validationRegex?: string;
  validationHint?: string;
}

export interface CustomForm {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: 'institute' | 'teacher' | 'student' | 'employee' | 'general' | 'enquiry';
  targetRole: UserRole | 'none';
  accentColor: string;
  fields: CustomFormField[];
  published: boolean;
  submissionCount?: number;
  createdAt: number;
  updatedAt: number;
}

export interface FormSubmission {
  id: string;
  formId: string;
  formTitle?: string;
  formCategory?: string;
  targetRole?: UserRole | 'none';
  applicantName: string;
  applicantEmail: string;
  answers: Record<string, string | string[]>;
  files: { fieldId: string; fieldLabel: string; url: string; fileName: string }[];
  status: 'pending' | 'approved' | 'rejected' | 'info_requested';
  reviewerNotes: string;
  inviteToken?: string;
  createdAt: number;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  kind: 'homework' | 'class' | 'attendance' | 'chat' | 'registration' | 'announcement';
  isRead: boolean;
  createdAt: number;
}

export interface LaserTrailPoint {
  id: string;
  authorUid: string;
  color: string;
  x: number;
  y: number;
  createdAt: number;
}

export interface GeometryToolState {
  ruler: { active: boolean; x: number; y: number; angle: number };
  protractor: { active: boolean; x: number; y: number };
  compass: { active: boolean; cx: number; cy: number; radius: number };
  setSquare: { active: boolean; x: number; y: number; angle: number };
}

export interface PricingPlanConfig {
  id: string;
  name: string;
  note: string;
  price: string;
  originalPrice: string;
  offerBadge: string;
  offerActive: boolean;
  isFree?: boolean;
  highlighted?: boolean;
  features: string[];
  cta: string;
  role: UserRole;
}

export interface PricingConfig {
  offerBannerEnabled: boolean;
  offerBannerText: string;
  offerCode: string;
  offerExpiry: string;
  whatsappPrimary?: string;
  whatsappSecondary?: string;
  inquiryEmail?: string;
  plans: PricingPlanConfig[];
}

export interface PlanInquiry {
  id: string;
  userId?: string | null;
  instituteId?: string | null;
  name: string;
  email: string;
  phone: string;
  instituteName: string;
  planId: string;
  planName: string;
  planPrice: string;
  preferredChannel: 'whatsapp' | 'email' | 'direct';
  message: string;
  status: 'pending' | 'contacted' | 'activated' | 'closed';
  assignedPlan?: string;
  founderNotes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ApprovalAuditEntry {
  id: string;
  actorName: string;
  actorRole: string;
  fromStage: string;
  toStage: string;
  decision: string;
  notes: string;
  createdAt: number;
}

export interface LoginApprovalRequest {
  id: string;
  trackingId: string;
  userId: string;
  role: 'institute' | 'teacher' | 'student';
  applicantName: string;
  applicantEmail: string;
  requestedInstituteId: string | null;
  requestedInstituteName: string;
  requestedInstituteStatus?: 'pending' | 'approved' | 'rejected' | null;
  requestedTeacherUid: string | null;
  requestedTeacherName: string;
  idCardName: string;
  idCardUrl: string;
  hasIdCard: boolean;
  approvalLetterName: string;
  approvalLetterUrl: string;
  hasApprovalLetterFile: boolean;
  teacherApprovalLetter: string;
  currentStage: 'teacher' | 'institute' | 'founder' | 'approved' | 'rejected';
  teacherStatus: 'not_required' | 'pending' | 'approved' | 'rejected';
  teacherApprovedBy: string | null;
  teacherApprovedName: string;
  teacherApprovedAt: number | null;
  teacherNotes: string;
  instituteStatus: 'not_required' | 'waiting' | 'pending' | 'approved' | 'rejected';
  instituteApprovedBy: string | null;
  instituteApprovedName: string;
  instituteApprovedAt: number | null;
  instituteNotes: string;
  founderStatus: 'waiting' | 'pending' | 'approved' | 'rejected';
  founderApprovedBy: string | null;
  founderApprovedName: string;
  founderApprovedAt: number | null;
  founderNotes: string;
  auditHistory?: ApprovalAuditEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface ApprovalTrackingTimelineItem {
  id: string;
  actorRole: string;
  fromStage: string;
  toStage: string;
  decision: string;
  createdAt: number;
}

export interface PublicApprovalTrackingResult {
  trackingId: string;
  trackingType?: 'account' | 'offer_letter';
  role: 'institute' | 'teacher' | 'student' | 'offer_letter';
  applicantName: string;
  maskedEmail: string;
  requestedInstituteName: string;
  requestedInstituteStatus: 'pending' | 'approved' | 'rejected' | null;
  currentStage: 'teacher' | 'institute' | 'founder' | 'approved' | 'rejected';
  accountActive: boolean;
  statusSummary: string;
  rejectionReason: string;
  teacherStatus: 'not_required' | 'waiting' | 'pending' | 'approved' | 'rejected';
  teacherApprovedAt: number | null;
  instituteStatus: 'not_required' | 'waiting' | 'pending' | 'approved' | 'rejected';
  instituteApprovedAt: number | null;
  founderStatus: 'waiting' | 'pending' | 'approved' | 'rejected';
  founderApprovedAt: number | null;
  hasIdCard: boolean;
  hasApprovalLetter: boolean;
  officialIdCard?: {
    status: 'valid' | 'invalid' | 'not_issued';
    invalidationReason: string;
    card: any | null;
  } | null;
  institutionRegistrationLetter?: {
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
  } | null;
  founderCertificate?: any | null;
  offerDetails?: {
    roleTitle: string;
    subjects: string;
    monthlySalary: number;
    currency: string;
    joiningDate: string;
    offerStatus: TeacherHiringOffer['status'];
    founderApprovedName: string;
    paymentsCount: number;
  };
  timeline: ApprovalTrackingTimelineItem[];
  createdAt: number;
  updatedAt: number;
}

export interface IndependentTeacherSummary {
  id: string;
  name: string;
  createdAt: number;
  classroomCount?: number;
}

export interface TeacherSalaryPayment {
  id: string;
  offerId: string;
  instituteId: string;
  teacherUid: string;
  teacherName: string;
  monthLabel: string;
  amount: number;
  currency: string;
  paymentRef: string;
  notes: string;
  status: 'pending' | 'paid';
  paidAt: number;
}

export interface TeacherHiringOffer {
  id: string;
  offerCode: string;
  instituteId: string;
  instituteName: string;
  instituteAdminUid: string;
  teacherUid: string;
  teacherName: string;
  teacherEmail: string;
  roleTitle: string;
  subjects: string;
  monthlySalary: number;
  currency: string;
  joiningDate: string;
  terms: string;
  status:
    | 'pending_founder'
    | 'pending_teacher'
    | 'accepted'
    | 'declined'
    | 'rejected_by_founder'
    | 'cancelled';
  founderStatus: 'pending' | 'approved' | 'rejected';
  founderReviewedName: string;
  founderReviewedAt: number | null;
  founderNotes: string;
  teacherStatus: 'waiting' | 'pending' | 'accepted' | 'declined';
  teacherRespondedAt: number | null;
  teacherNotes: string;
  offerLetterText: string;
  payments: TeacherSalaryPayment[];
  createdAt: number;
  updatedAt: number;
}

export interface InstituteFeeAdmin {
  id: string;
  instituteId: string;
  name: string;
  email: string;
  status: 'active' | 'suspended';
  createdBy: string;
  createdAt: number;
}

export interface ConductReport {
  id: string;
  reporterUid: string;
  reporterName: string;
  reporterRole: string;
  targetType: 'teacher' | 'institute';
  targetId: string;
  targetName: string;
  instituteId: string | null;
  classroomId: string | null;
  category:
    | 'poor_teaching'
    | 'missed_classes'
    | 'abnormal_behavior'
    | 'student_mistreatment'
    | 'other';
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  status: 'open' | 'under_review' | 'suspended_target' | 'resolved' | 'dismissed';
  resolutionNotes: string;
  reviewedByUid: string | null;
  reviewedByName: string;
  createdAt: number;
  updatedAt: number;
}

export interface ParentReportWarning {
  id: string;
  studentUid: string;
  studentName: string;
  instituteId: string | null;
  daysUnchecked: number;
  warningMessage: string;
  status: 'warned' | 'acknowledged' | 'student_suspended';
  createdAt: number;
  resolvedAt: number | null;
}

export interface ParentComplianceStudent {
  studentUid: string;
  studentName: string;
  studentEmail: string;
  instituteId: string | null;
  instituteName: string;
  studentStatus: 'active' | 'pending' | 'suspended';
  suspensionReason: string;
  lastReviewedAt: number | null;
  daysSinceReview: number | null;
  activeWarningsCount: number;
  latestWarning: ParentReportWarning | null;
}

export type ResourceCategory =
  | 'notes'
  | 'slides'
  | 'worksheet'
  | 'video'
  | 'link'
  | 'reference';

export interface ClassroomResource {
  id: string;
  classroomId: string;
  classroomTitle?: string;
  classroomSubject?: string;
  roomCode?: string;
  instituteId: string | null;
  uploadedByUid: string;
  uploadedByName: string;
  title: string;
  description: string;
  category: ResourceCategory;
  resourceType: 'file' | 'link' | 'note';
  fileUrl: string;
  fileName: string;
  fileMime: string;
  fileSizeBytes: number;
  externalUrl: string;
  noteContent: string;
  pinned: boolean;
  createdAt: number;
}

export interface FeeCalculatorSubject {
  id: string;
  name: string;
  detail: string;
  monthlyFee: number;
}

export interface FeeCalculatorMode {
  id: 'online' | 'offline' | 'hybrid';
  label: string;
  monthlyAddon: number;
  note: string;
}

export interface FeeCalculatorTerm {
  months: number;
  label: string;
  discountPct: number;
  allowedInstallments: number[];
}

export interface FeeCalculatorConcession {
  id: string;
  label: string;
  discountPct: number;
}

export interface FeeCalculatorConfig {
  currencySymbol: string;
  heading: string;
  subheading: string;
  bundle2DiscountPct: number;
  bundle4DiscountPct: number;
  subjects: FeeCalculatorSubject[];
  modes: FeeCalculatorMode[];
  terms: FeeCalculatorTerm[];
  concessions: FeeCalculatorConcession[];
}

export type PublicFaqCategory = 'courses' | 'schedules' | 'certificates' | 'scholarships';

export type PublicFaqActionView =
  | 'pricing'
  | 'verify_cert'
  | 'verify_id'
  | 'track_approval'
  | 'contact'
  | 'scholarships'
  | 'fee_calculator'
  | 'free_classes';

export interface PublicFaqItem {
  id: string;
  category: PublicFaqCategory;
  categoryLabel: string;
  question: string;
  answer: string;
  action?: {
    label: string;
    targetView: PublicFaqActionView;
  };
}

export interface ScholarshipTier {
  id: string;
  name: string;
  waiverPct: number;
  maxAnnualIncome: number;
  description: string;
}

export interface ScholarshipProgramConfig {
  enabled: boolean;
  programTitle: string;
  programSubtitle: string;
  targetGroupLabel: string;
  maxAnnualIncome: number;
  minAcademicPct: number;
  eligibleCategories: string[];
  requireIncomeCasteCert: boolean;
  requireAadhaarCard: boolean;
  nadakacheriPortalUrl: string;
  nadakacheriInstructions: string;
  tiers: ScholarshipTier[];
}

export type ScholarshipStatus =
  | 'pending'
  | 'nadakacheri_verifying'
  | 'approved'
  | 'rejected'
  | 'info_requested';

export type NadakacheriVerifyStatus = 'pending' | 'verified' | 'mismatch';

export interface ScholarshipApplication {
  id: string;
  applicationCode: string;
  awardCode: string;
  source: 'student_application' | 'founder_direct';
  studentUid: string | null;
  studentName: string;
  studentEmail: string;
  studentPhone: string;
  guardianName: string;
  dateOfBirth: string;
  instituteOrSchool: string;
  gradeOrCourse: string;
  previousPercentage: number;
  annualFamilyIncome: number;
  casteCategory: string;
  subCaste: string;
  nadakacheriRdNumber: string;
  certificateType: string;
  issuingTalukDistrict: string;
  aadhaarMasked: string;
  incomeCasteDocName: string;
  incomeCasteDocUrl?: string;
  aadhaarDocName: string;
  aadhaarDocUrl?: string;
  statementOfNeed: string;
  nadakacheriStatus: NadakacheriVerifyStatus;
  aadhaarVerified: boolean;
  status: ScholarshipStatus;
  grantedWaiverPct: number;
  grantedMonthlyWaiver: number;
  validityLabel: string;
  founderNotes: string;
  reviewedByName: string;
  reviewedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface TrialDemoSlotConfig {
  slotId: string;
  title: string;
  timeLabel: string;
  startHour: number;
  startMinute: number;
  durationMinutes: number;
  mode: 'online' | 'offline';
  hostName: string;
  capacity: number;
  summary: string;
}

export interface SiteContentConfig {
  announcementEnabled: boolean;
  announcementText: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  freeClassesHeading: string;
  freeClassesSubtitle: string;
  contactHeading: string;
  contactSubtitle: string;
  officeAddress: string;
  supportHours: string;
  footerTagline: string;
}

export type FounderCmsSubTab =
  | 'pricing_plans'
  | 'fees_emi'
  | 'scholarship_rules'
  | 'trial_classes'
  | 'site_content'
  | 'faqs';




