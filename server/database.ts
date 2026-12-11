import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DATA_DIR = path.resolve(__dirname, '..', 'data');
export const RECORDINGS_DIR = path.join(DATA_DIR, 'recordings');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const APPROVAL_DOCS_DIR = path.join(DATA_DIR, 'approval_docs');
export const SCHOLARSHIP_DOCS_DIR = path.join(DATA_DIR, 'scholarship_docs');

fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(APPROVAL_DOCS_DIR, { recursive: true });
fs.mkdirSync(SCHOLARSHIP_DOCS_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'deskboard.db');

function openDatabase(): Database.Database {
  const init = () => {
    const conn = new Database(DB_PATH);
    conn.pragma('journal_mode = WAL');
    conn.pragma('foreign_keys = ON');
    return conn;
  };
  try {
    return init();
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code.startsWith('SQLITE_IOERR') || code.startsWith('SQLITE_CORRUPT') || code === 'SQLITE_NOTADB') {
      // Remove orphaned WAL/SHM files first; if the DB file itself is truncated/corrupt, recreate it cleanly.
      for (const suffix of ['-wal', '-shm']) {
        try {
          fs.rmSync(`${DB_PATH}${suffix}`, { force: true });
        } catch {
          // ignore
        }
      }
      try {
        return init();
      } catch {
        try {
          fs.rmSync(DB_PATH, { force: true });
        } catch {
          // ignore
        }
        return init();
      }
    }
    throw err;
  }
}

export const db = openDatabase();

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('founder', 'institute', 'teacher', 'student')),
    institute_id TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'pending', 'suspended')),
    invite_token TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS institutes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    admin_user_id TEXT NOT NULL,
    admin_name TEXT NOT NULL,
    admin_email TEXT NOT NULL,
    phone TEXT DEFAULT '',
    address TEXT DEFAULT '',
    plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free', 'academy', 'enterprise')),
    ai_daily_limit INTEGER NOT NULL DEFAULT 100,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS classrooms (
    id TEXT PRIMARY KEY,
    room_code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    subject TEXT NOT NULL,
    owner_uid TEXT NOT NULL,
    host_name TEXT NOT NULL,
    institute_id TEXT,
    scheduled_at INTEGER,
    meet_uri TEXT DEFAULT '',
    meet_space_name TEXT DEFAULT '',
    default_surface TEXT DEFAULT 'whiteboard',
    custom_bg_color TEXT DEFAULT '#FFFFFF',
    allow_student_drawing INTEGER DEFAULT 1,
    chat_restricted INTEGER DEFAULT 0,
    late_threshold_minutes INTEGER DEFAULT 10,
    status TEXT DEFAULT 'active',
    session_started_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS classroom_enrollments (
    classroom_id TEXT NOT NULL,
    student_uid TEXT NOT NULL,
    enrolled_at INTEGER NOT NULL,
    PRIMARY KEY (classroom_id, student_uid)
  );

  CREATE TABLE IF NOT EXISTS board_states (
    classroom_id TEXT PRIMARY KEY,
    pages_json TEXT NOT NULL,
    active_page_index INTEGER DEFAULT 0,
    surface TEXT DEFAULT 'whiteboard',
    custom_bg_color TEXT DEFAULT '#FFFFFF',
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS board_snapshots (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    label TEXT NOT NULL,
    pages_json TEXT NOT NULL,
    surface TEXT NOT NULL,
    custom_bg_color TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS board_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    surface TEXT NOT NULL,
    pages_json TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS attendance_records (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    session_date TEXT NOT NULL DEFAULT '',
    participant_uid TEXT NOT NULL,
    participant_name TEXT NOT NULL,
    participant_email TEXT DEFAULT '',
    role TEXT NOT NULL,
    status TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'studio_live',
    joined_at INTEGER NOT NULL,
    left_at INTEGER,
    duration_seconds INTEGER DEFAULT 0,
    is_online INTEGER DEFAULT 0,
    notes TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    sender_uid TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    role TEXT NOT NULL,
    recipient_uid TEXT,
    text TEXT NOT NULL,
    attachment_url TEXT DEFAULT '',
    attachment_name TEXT DEFAULT '',
    attachment_type TEXT DEFAULT '',
    is_question INTEGER DEFAULT 0,
    is_answered INTEGER DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS recordings (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    class_title TEXT NOT NULL,
    owner_uid TEXT NOT NULL,
    recorded_by_name TEXT NOT NULL,
    title TEXT NOT NULL,
    duration_seconds INTEGER DEFAULT 0,
    file_size_bytes INTEGER DEFAULT 0,
    drive_file_id TEXT DEFAULT '',
    web_view_link TEXT DEFAULT '',
    local_file_name TEXT DEFAULT '',
    storage_type TEXT DEFAULT 'google_drive',
    thumbnail_data_url TEXT DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS homework (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    teacher_uid TEXT NOT NULL,
    teacher_name TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    questions_json TEXT NOT NULL DEFAULT '[]',
    due_date INTEGER NOT NULL,
    max_marks INTEGER NOT NULL DEFAULT 100,
    attachment_url TEXT DEFAULT '',
    attachment_name TEXT DEFAULT '',
    assigned_student_uid TEXT,
    source TEXT NOT NULL DEFAULT 'manual',
    status TEXT NOT NULL DEFAULT 'published',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS homework_submissions (
    id TEXT PRIMARY KEY,
    homework_id TEXT NOT NULL,
    student_uid TEXT NOT NULL,
    student_name TEXT NOT NULL,
    student_email TEXT DEFAULT '',
    answer_text TEXT DEFAULT '',
    attachment_url TEXT DEFAULT '',
    attachment_name TEXT DEFAULT '',
    marks INTEGER,
    feedback TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'submitted',
    submitted_at INTEGER NOT NULL,
    graded_at INTEGER,
    UNIQUE(homework_id, student_uid)
  );

  CREATE TABLE IF NOT EXISTS custom_forms (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    category TEXT NOT NULL DEFAULT 'general',
    target_role TEXT NOT NULL DEFAULT 'none',
    accent_color TEXT NOT NULL DEFAULT '#1D4ED8',
    fields_json TEXT NOT NULL,
    published INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS form_submissions (
    id TEXT PRIMARY KEY,
    form_id TEXT NOT NULL,
    applicant_name TEXT NOT NULL,
    applicant_email TEXT NOT NULL,
    answers_json TEXT NOT NULL,
    files_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'info_requested')),
    reviewer_notes TEXT DEFAULT '',
    invite_token TEXT DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'announcement',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ai_usage_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    action TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS contact_messages (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    organization TEXT DEFAULT '',
    message TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS platform_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- =========================================================================
  -- ADVANCED AI EDUCATION SYSTEM TABLES (Additive, Institute-Isolated)
  -- =========================================================================
  CREATE TABLE IF NOT EXISTS classroom_reports (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    institute_id TEXT,
    teacher_uid TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    topics_covered_json TEXT NOT NULL DEFAULT '[]',
    concepts_json TEXT NOT NULL DEFAULT '[]',
    questions_solved_json TEXT NOT NULL DEFAULT '[]',
    homework_recommendations_json TEXT NOT NULL DEFAULT '[]',
    revision_topics_json TEXT NOT NULL DEFAULT '[]',
    objectives_json TEXT NOT NULL DEFAULT '[]',
    needs_explanation_json TEXT NOT NULL DEFAULT '[]',
    next_activities_json TEXT NOT NULL DEFAULT '[]',
    accepted_activities_json TEXT NOT NULL DEFAULT '[]',
    evidence_summary TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS board_timeline_events (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    actor_uid TEXT NOT NULL,
    actor_name TEXT NOT NULL DEFAULT '',
    event_type TEXT NOT NULL,
    page_index INTEGER NOT NULL DEFAULT 0,
    label TEXT NOT NULL DEFAULT '',
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_timeline_classroom ON board_timeline_events(classroom_id, created_at);

  CREATE TABLE IF NOT EXISTS student_tutor_messages (
    id TEXT PRIMARY KEY,
    student_uid TEXT NOT NULL,
    classroom_id TEXT,
    role TEXT NOT NULL CHECK(role IN ('student', 'tutor')),
    mode TEXT NOT NULL DEFAULT 'general',
    language TEXT NOT NULL DEFAULT 'English',
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tutor_student ON student_tutor_messages(student_uid, created_at);

  CREATE TABLE IF NOT EXISTS anonymous_doubts (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    institute_id TEXT,
    student_uid TEXT NOT NULL,
    question_text TEXT NOT NULL,
    topic_tag TEXT NOT NULL DEFAULT 'General',
    cluster_label TEXT NOT NULL DEFAULT '',
    ai_suggested_answer TEXT NOT NULL DEFAULT '',
    approved_answer TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'resolved')),
    is_saved INTEGER NOT NULL DEFAULT 0,
    upvotes_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS doubt_upvotes (
    doubt_id TEXT NOT NULL,
    user_uid TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (doubt_id, user_uid)
  );

  CREATE TABLE IF NOT EXISTS ai_worksheets (
    id TEXT PRIMARY KEY,
    classroom_id TEXT,
    institute_id TEXT,
    teacher_uid TEXT NOT NULL,
    title TEXT NOT NULL,
    subject TEXT NOT NULL,
    class_level TEXT NOT NULL DEFAULT '',
    chapter TEXT NOT NULL DEFAULT '',
    topic TEXT NOT NULL DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT 'Medium',
    total_marks INTEGER NOT NULL DEFAULT 50,
    questions_json TEXT NOT NULL DEFAULT '[]',
    answer_key_json TEXT NOT NULL DEFAULT '[]',
    versions_json TEXT NOT NULL DEFAULT '{}',
    assigned_homework_id TEXT DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lesson_notes (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    institute_id TEXT,
    teacher_uid TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    important_points_json TEXT NOT NULL DEFAULT '[]',
    definitions_json TEXT NOT NULL DEFAULT '[]',
    examples_json TEXT NOT NULL DEFAULT '[]',
    qa_json TEXT NOT NULL DEFAULT '[]',
    revision_notes TEXT NOT NULL DEFAULT '',
    timestamps_json TEXT NOT NULL DEFAULT '[]',
    quiz_json TEXT NOT NULL DEFAULT '[]',
    recording_consent INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS arena_games (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    institute_id TEXT,
    teacher_uid TEXT NOT NULL,
    title TEXT NOT NULL,
    subject TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'individual' CHECK(mode IN ('individual', 'team')),
    time_limit_seconds INTEGER NOT NULL DEFAULT 300,
    leaderboard_visibility TEXT NOT NULL DEFAULT 'top_3' CHECK(leaderboard_visibility IN ('full', 'top_3', 'private')),
    questions_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'live' CHECK(status IN ('live', 'ended')),
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS arena_submissions (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    student_uid TEXT NOT NULL,
    student_name TEXT NOT NULL,
    team_name TEXT NOT NULL DEFAULT '',
    answers_json TEXT NOT NULL DEFAULT '[]',
    score INTEGER NOT NULL DEFAULT 0,
    max_score INTEGER NOT NULL DEFAULT 0,
    points INTEGER NOT NULL DEFAULT 0,
    time_taken_seconds INTEGER NOT NULL DEFAULT 0,
    submitted_at INTEGER NOT NULL,
    UNIQUE(game_id, student_uid)
  );

  CREATE TABLE IF NOT EXISTS board_animations (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    teacher_uid TEXT NOT NULL,
    title TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT 'Science',
    template_type TEXT NOT NULL DEFAULT 'concept_flow',
    scene_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS parent_teacher_messages (
    id TEXT PRIMARY KEY,
    student_uid TEXT NOT NULL,
    teacher_uid TEXT NOT NULL,
    classroom_id TEXT,
    sender_role TEXT NOT NULL CHECK(sender_role IN ('parent', 'teacher')),
    sender_name TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_pt_msg_student ON parent_teacher_messages(student_uid, created_at);

  CREATE TABLE IF NOT EXISTS exams (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    institute_id TEXT,
    teacher_uid TEXT NOT NULL,
    title TEXT NOT NULL,
    subject TEXT NOT NULL,
    chapters TEXT NOT NULL DEFAULT '',
    duration_minutes INTEGER NOT NULL DEFAULT 45,
    difficulty TEXT NOT NULL DEFAULT 'Medium',
    total_marks INTEGER NOT NULL DEFAULT 50,
    questions_json TEXT NOT NULL DEFAULT '[]',
    version_b_json TEXT NOT NULL DEFAULT '[]',
    answer_key_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published', 'closed')),
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS exam_submissions (
    id TEXT PRIMARY KEY,
    exam_id TEXT NOT NULL,
    student_uid TEXT NOT NULL,
    student_name TEXT NOT NULL,
    paper_version TEXT NOT NULL DEFAULT 'A',
    answers_json TEXT NOT NULL DEFAULT '{}',
    objective_score INTEGER NOT NULL DEFAULT 0,
    subjective_score INTEGER NOT NULL DEFAULT 0,
    total_score INTEGER NOT NULL DEFAULT 0,
    ai_evaluation_json TEXT NOT NULL DEFAULT '[]',
    teacher_feedback TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted', 'ai_reviewed', 'published')),
    submitted_at INTEGER NOT NULL,
    graded_at INTEGER,
    UNIQUE(exam_id, student_uid)
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    institute_id TEXT,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT '',
    target_id TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

  CREATE TABLE IF NOT EXISTS recording_consents (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    role TEXT NOT NULL,
    consented INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  );

  -- =========================================================================
  -- EDU BY DEENJOURNEY SUITE MODULES (Fees, Timetable, Sheet Grader, Certs, Alerts)
  -- =========================================================================
  CREATE TABLE IF NOT EXISTS fee_invoices (
    id TEXT PRIMARY KEY,
    institute_id TEXT,
    student_uid TEXT,
    student_name TEXT NOT NULL,
    student_email TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    amount_cents INTEGER NOT NULL DEFAULT 0,
    discount_cents INTEGER NOT NULL DEFAULT 0,
    promo_code TEXT NOT NULL DEFAULT '',
    final_amount_cents INTEGER NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'INR',
    due_date TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid', 'partial', 'paid')),
    paid_amount_cents INTEGER NOT NULL DEFAULT 0,
    receipt_no TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    paid_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_fee_invoices_student ON fee_invoices(student_uid, created_at DESC);

  CREATE TABLE IF NOT EXISTS timetable_slots (
    id TEXT PRIMARY KEY,
    institute_id TEXT,
    classroom_id TEXT,
    title TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    teacher_uid TEXT NOT NULL,
    teacher_name TEXT NOT NULL DEFAULT '',
    day_of_week INTEGER NOT NULL CHECK(day_of_week >= 0 AND day_of_week <= 6),
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    room_label TEXT NOT NULL DEFAULT '',
    meet_uri TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_timetable_day ON timetable_slots(day_of_week, start_time);

  CREATE TABLE IF NOT EXISTS graded_sheets (
    id TEXT PRIMARY KEY,
    institute_id TEXT,
    classroom_id TEXT,
    teacher_uid TEXT NOT NULL,
    student_uid TEXT,
    student_name TEXT NOT NULL,
    exam_title TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    sheet_type TEXT NOT NULL DEFAULT 'handwritten' CHECK(sheet_type IN ('handwritten', 'omr')),
    total_marks INTEGER NOT NULL DEFAULT 100,
    awarded_marks REAL NOT NULL DEFAULT 0,
    extracted_answers_json TEXT NOT NULL DEFAULT '[]',
    feedback TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published')),
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_graded_sheets_student ON graded_sheets(student_uid, created_at DESC);

  CREATE TABLE IF NOT EXISTS certificates (
    id TEXT PRIMARY KEY,
    institute_id TEXT,
    student_uid TEXT,
    student_name TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Course Completion',
    description TEXT NOT NULL DEFAULT '',
    issued_by_name TEXT NOT NULL DEFAULT '',
    verification_code TEXT UNIQUE NOT NULL,
    issued_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_certificates_student ON certificates(student_uid, issued_at DESC);

  CREATE TABLE IF NOT EXISTS parent_alerts (
    id TEXT PRIMARY KEY,
    institute_id TEXT,
    student_uid TEXT NOT NULL,
    student_name TEXT NOT NULL DEFAULT '',
    teacher_uid TEXT NOT NULL,
    teacher_name TEXT NOT NULL DEFAULT '',
    alert_type TEXT NOT NULL DEFAULT 'weekly_digest' CHECK(alert_type IN ('weekly_digest', 'absence', 'homework', 'marks', 'fee_due')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    whatsapp_text TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_parent_alerts_student ON parent_alerts(student_uid, created_at DESC);

  CREATE TABLE IF NOT EXISTS login_approval_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('institute', 'teacher', 'student')),
    applicant_name TEXT NOT NULL,
    applicant_email TEXT NOT NULL,
    requested_institute_id TEXT,
    requested_institute_name TEXT NOT NULL DEFAULT '',
    requested_teacher_uid TEXT,
    requested_teacher_name TEXT NOT NULL DEFAULT '',
    id_card_file TEXT NOT NULL DEFAULT '',
    id_card_name TEXT NOT NULL DEFAULT '',
    approval_letter_file TEXT NOT NULL DEFAULT '',
    approval_letter_name TEXT NOT NULL DEFAULT '',
    teacher_approval_letter TEXT NOT NULL DEFAULT '',
    current_stage TEXT NOT NULL DEFAULT 'founder' CHECK(current_stage IN ('teacher', 'institute', 'founder', 'approved', 'rejected')),
    teacher_status TEXT NOT NULL DEFAULT 'not_required' CHECK(teacher_status IN ('not_required', 'pending', 'approved', 'rejected')),
    teacher_approved_by TEXT,
    teacher_approved_name TEXT NOT NULL DEFAULT '',
    teacher_approved_at INTEGER,
    teacher_notes TEXT NOT NULL DEFAULT '',
    institute_status TEXT NOT NULL DEFAULT 'not_required' CHECK(institute_status IN ('not_required', 'waiting', 'pending', 'approved', 'rejected')),
    institute_approved_by TEXT,
    institute_approved_name TEXT NOT NULL DEFAULT '',
    institute_approved_at INTEGER,
    institute_notes TEXT NOT NULL DEFAULT '',
    founder_status TEXT NOT NULL DEFAULT 'pending' CHECK(founder_status IN ('waiting', 'pending', 'approved', 'rejected')),
    founder_approved_by TEXT,
    founder_approved_name TEXT NOT NULL DEFAULT '',
    founder_approved_at INTEGER,
    founder_notes TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_login_approvals_stage ON login_approval_requests(current_stage, role, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_login_approvals_inst ON login_approval_requests(requested_institute_id, current_stage);

  CREATE TABLE IF NOT EXISTS approval_audit_log (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    actor_uid TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    actor_name TEXT NOT NULL DEFAULT '',
    from_stage TEXT NOT NULL DEFAULT '',
    to_stage TEXT NOT NULL,
    decision TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    FOREIGN KEY (request_id) REFERENCES login_approval_requests(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_approval_audit_req ON approval_audit_log(request_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS teacher_hiring_offers (
    id TEXT PRIMARY KEY,
    offer_code TEXT UNIQUE NOT NULL,
    institute_id TEXT NOT NULL,
    institute_name TEXT NOT NULL,
    institute_admin_uid TEXT NOT NULL,
    teacher_uid TEXT NOT NULL,
    teacher_name TEXT NOT NULL,
    teacher_email TEXT NOT NULL,
    role_title TEXT NOT NULL DEFAULT 'Faculty Teacher',
    subjects TEXT NOT NULL DEFAULT '',
    monthly_salary INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    joining_date TEXT NOT NULL DEFAULT '',
    terms TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending_founder' CHECK(status IN ('pending_founder', 'pending_teacher', 'accepted', 'declined', 'rejected_by_founder', 'cancelled')),
    founder_status TEXT NOT NULL DEFAULT 'pending' CHECK(founder_status IN ('pending', 'approved', 'rejected')),
    founder_reviewed_by TEXT,
    founder_reviewed_name TEXT NOT NULL DEFAULT '',
    founder_reviewed_at INTEGER,
    founder_notes TEXT NOT NULL DEFAULT '',
    teacher_status TEXT NOT NULL DEFAULT 'waiting' CHECK(teacher_status IN ('waiting', 'pending', 'accepted', 'declined')),
    teacher_responded_at INTEGER,
    teacher_notes TEXT NOT NULL DEFAULT '',
    offer_letter_text TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_hiring_offers_teacher ON teacher_hiring_offers(teacher_uid, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_hiring_offers_inst ON teacher_hiring_offers(institute_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_hiring_offers_status ON teacher_hiring_offers(status, created_at DESC);

  CREATE TABLE IF NOT EXISTS teacher_salary_payments (
    id TEXT PRIMARY KEY,
    offer_id TEXT NOT NULL,
    institute_id TEXT NOT NULL,
    teacher_uid TEXT NOT NULL,
    teacher_name TEXT NOT NULL,
    month_label TEXT NOT NULL,
    amount INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    payment_ref TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'paid' CHECK(status IN ('pending', 'paid')),
    paid_by_uid TEXT NOT NULL,
    paid_at INTEGER NOT NULL,
    FOREIGN KEY (offer_id) REFERENCES teacher_hiring_offers(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_salary_payments_offer ON teacher_salary_payments(offer_id, paid_at DESC);
  CREATE INDEX IF NOT EXISTS idx_salary_payments_teacher ON teacher_salary_payments(teacher_uid, paid_at DESC);

  -- =========================================================================
  -- GOVERNANCE: INSTITUTE FEE ADMINS (MAX 5), CONDUCT REPORTS & PARENT REVIEW
  -- =========================================================================
  CREATE TABLE IF NOT EXISTS institute_fee_admins (
    id TEXT PRIMARY KEY,
    institute_id TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_fee_admins_inst ON institute_fee_admins(institute_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS conduct_reports (
    id TEXT PRIMARY KEY,
    reporter_uid TEXT NOT NULL,
    reporter_name TEXT NOT NULL,
    reporter_role TEXT NOT NULL,
    target_type TEXT NOT NULL CHECK(target_type IN ('teacher', 'institute')),
    target_id TEXT NOT NULL,
    target_name TEXT NOT NULL,
    institute_id TEXT,
    classroom_id TEXT,
    category TEXT NOT NULL DEFAULT 'poor_teaching',
    severity TEXT NOT NULL DEFAULT 'medium' CHECK(severity IN ('low', 'medium', 'high', 'critical')),
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'under_review', 'suspended_target', 'resolved', 'dismissed')),
    resolution_notes TEXT NOT NULL DEFAULT '',
    reviewed_by_uid TEXT,
    reviewed_by_name TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_conduct_reports_status ON conduct_reports(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_conduct_reports_inst ON conduct_reports(institute_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS parent_report_reviews (
    id TEXT PRIMARY KEY,
    student_uid TEXT NOT NULL,
    institute_id TEXT,
    parent_label TEXT NOT NULL DEFAULT 'Parent / Guardian',
    acknowledged_note TEXT NOT NULL DEFAULT '',
    reviewed_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_parent_reviews_student ON parent_report_reviews(student_uid, reviewed_at DESC);

  CREATE TABLE IF NOT EXISTS parent_report_warnings (
    id TEXT PRIMARY KEY,
    student_uid TEXT NOT NULL,
    student_name TEXT NOT NULL,
    institute_id TEXT,
    triggered_by_uid TEXT NOT NULL,
    triggered_by_role TEXT NOT NULL,
    days_unchecked INTEGER NOT NULL DEFAULT 0,
    warning_message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'warned' CHECK(status IN ('warned', 'acknowledged', 'student_suspended')),
    created_at INTEGER NOT NULL,
    resolved_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_parent_warnings_student ON parent_report_warnings(student_uid, created_at DESC);

  -- =========================================================================
  -- CLASSROOM LEARNING RESOURCES (Teacher Uploads, Links & Study Notes)
  -- =========================================================================
  CREATE TABLE IF NOT EXISTS classroom_resources (
    id TEXT PRIMARY KEY,
    classroom_id TEXT NOT NULL,
    institute_id TEXT,
    uploaded_by_uid TEXT NOT NULL,
    uploaded_by_name TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'notes' CHECK(category IN ('notes', 'slides', 'worksheet', 'video', 'link', 'reference')),
    resource_type TEXT NOT NULL DEFAULT 'file' CHECK(resource_type IN ('file', 'link', 'note')),
    file_url TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL DEFAULT '',
    file_mime TEXT NOT NULL DEFAULT '',
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    external_url TEXT NOT NULL DEFAULT '',
    note_content TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_classroom_resources_cls ON classroom_resources(classroom_id, pinned DESC, created_at DESC);

  -- =========================================================================
  -- FOUNDER INSTITUTION PLAN BILLING, OFFICIAL CERTIFICATES & APP ID CARDS
  -- (Strictly Admin/Founder-issued official records)
  -- =========================================================================
  CREATE TABLE IF NOT EXISTS institution_plan_bills (
    id TEXT PRIMARY KEY,
    bill_no TEXT UNIQUE NOT NULL,
    institute_id TEXT NOT NULL,
    institute_name TEXT NOT NULL,
    institute_email TEXT NOT NULL DEFAULT '',
    institute_address TEXT NOT NULL DEFAULT '',
    institute_phone TEXT NOT NULL DEFAULT '',
    plan_type TEXT NOT NULL DEFAULT 'standard' CHECK(plan_type IN ('standard', 'custom')),
    plan_name TEXT NOT NULL,
    billing_cycle TEXT NOT NULL DEFAULT 'annual' CHECK(billing_cycle IN ('monthly', 'quarterly', 'annual', 'one_time', 'custom')),
    custom_features_json TEXT NOT NULL DEFAULT '[]',
    max_teachers INTEGER NOT NULL DEFAULT 25,
    max_students INTEGER NOT NULL DEFAULT 500,
    ai_daily_limit INTEGER NOT NULL DEFAULT 300,
    subtotal_cents INTEGER NOT NULL DEFAULT 0,
    discount_cents INTEGER NOT NULL DEFAULT 0,
    tax_percent REAL NOT NULL DEFAULT 0,
    tax_cents INTEGER NOT NULL DEFAULT 0,
    total_cents INTEGER NOT NULL DEFAULT 0,
    paid_cents INTEGER NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('requested', 'unpaid', 'partial', 'paid', 'cancelled')),
    payment_method TEXT NOT NULL DEFAULT '',
    payment_reference TEXT NOT NULL DEFAULT '',
    valid_from TEXT NOT NULL DEFAULT '',
    valid_until TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    issued_by_uid TEXT NOT NULL,
    issued_by_name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    paid_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_inst_plan_bills_inst ON institution_plan_bills(institute_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_inst_plan_bills_status ON institution_plan_bills(status, created_at DESC);

  CREATE TABLE IF NOT EXISTS institution_certificates (
    id TEXT PRIMARY KEY,
    cert_no TEXT UNIQUE NOT NULL,
    verification_code TEXT UNIQUE NOT NULL,
    institute_id TEXT NOT NULL,
    institute_name TEXT NOT NULL,
    principal_name TEXT NOT NULL DEFAULT '',
    institute_address TEXT NOT NULL DEFAULT '',
    bill_id TEXT,
    certificate_title TEXT NOT NULL DEFAULT 'Official Partner Institution Certificate',
    plan_name TEXT NOT NULL DEFAULT 'Academy Plan',
    summary_text TEXT NOT NULL DEFAULT '',
    valid_from TEXT NOT NULL DEFAULT '',
    valid_until TEXT NOT NULL DEFAULT '',
    issued_by_uid TEXT NOT NULL,
    issued_by_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'revoked')),
    issued_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_inst_certs_inst ON institution_certificates(institute_id, issued_at DESC);

  CREATE TABLE IF NOT EXISTS official_id_cards (
    id TEXT PRIMARY KEY,
    card_no TEXT UNIQUE NOT NULL,
    verification_code TEXT UNIQUE NOT NULL,
    user_id TEXT NOT NULL,
    card_role TEXT NOT NULL CHECK(card_role IN ('student', 'teacher', 'institute')),
    holder_name TEXT NOT NULL,
    holder_email TEXT NOT NULL DEFAULT '',
    photo_url TEXT NOT NULL DEFAULT '',
    institute_id TEXT,
    institute_name TEXT NOT NULL DEFAULT 'EDU by DeenJourney',
    department_or_grade TEXT NOT NULL DEFAULT '',
    designation_or_roll TEXT NOT NULL DEFAULT '',
    emergency_contact TEXT NOT NULL DEFAULT '',
    blood_group TEXT NOT NULL DEFAULT '',
    valid_from TEXT NOT NULL DEFAULT '',
    valid_until TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'revoked')),
    issued_by_uid TEXT NOT NULL,
    issued_by_name TEXT NOT NULL,
    issued_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_official_id_cards_user ON official_id_cards(user_id, issued_at DESC);
  CREATE INDEX IF NOT EXISTS idx_official_id_cards_inst ON official_id_cards(institute_id, card_role);
  CREATE INDEX IF NOT EXISTS idx_official_id_cards_role ON official_id_cards(card_role, issued_at DESC);

  CREATE TABLE IF NOT EXISTS plan_inquiries (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    institute_id TEXT,
    name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    institute_name TEXT NOT NULL DEFAULT '',
    plan_id TEXT NOT NULL DEFAULT '',
    plan_name TEXT NOT NULL,
    plan_price TEXT NOT NULL DEFAULT '',
    preferred_channel TEXT NOT NULL DEFAULT 'whatsapp',
    message TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    assigned_plan TEXT NOT NULL DEFAULT '',
    founder_notes TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_plan_inquiries_status ON plan_inquiries(status, created_at DESC);

  CREATE TABLE IF NOT EXISTS trial_bookings (
    id TEXT PRIMARY KEY,
    session_date TEXT NOT NULL,
    slot_id TEXT NOT NULL,
    session_title TEXT NOT NULL,
    session_time TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'online',
    attendee_name TEXT NOT NULL,
    attendee_email TEXT NOT NULL,
    attendee_phone TEXT NOT NULL DEFAULT '',
    role_interest TEXT NOT NULL DEFAULT 'student',
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'confirmed',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_trial_bookings_slot ON trial_bookings(session_date, slot_id, status);
  CREATE INDEX IF NOT EXISTS idx_trial_bookings_created ON trial_bookings(created_at DESC);

  CREATE TABLE IF NOT EXISTS scholarship_applications (
    id TEXT PRIMARY KEY,
    application_code TEXT UNIQUE NOT NULL,
    award_code TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'student_application' CHECK(source IN ('student_application', 'founder_direct')),
    student_uid TEXT,
    student_name TEXT NOT NULL,
    student_email TEXT NOT NULL DEFAULT '',
    student_phone TEXT NOT NULL DEFAULT '',
    guardian_name TEXT NOT NULL DEFAULT '',
    date_of_birth TEXT NOT NULL DEFAULT '',
    institute_or_school TEXT NOT NULL DEFAULT '',
    grade_or_course TEXT NOT NULL DEFAULT '',
    previous_percentage REAL NOT NULL DEFAULT 0,
    annual_family_income INTEGER NOT NULL DEFAULT 0,
    caste_category TEXT NOT NULL DEFAULT '',
    sub_caste TEXT NOT NULL DEFAULT '',
    nadakacheri_rd_number TEXT NOT NULL DEFAULT '',
    certificate_type TEXT NOT NULL DEFAULT 'Income & Caste Certificate',
    issuing_taluk_district TEXT NOT NULL DEFAULT '',
    aadhaar_masked TEXT NOT NULL DEFAULT '',
    income_caste_doc_file TEXT NOT NULL DEFAULT '',
    income_caste_doc_name TEXT NOT NULL DEFAULT '',
    aadhaar_doc_file TEXT NOT NULL DEFAULT '',
    aadhaar_doc_name TEXT NOT NULL DEFAULT '',
    statement_of_need TEXT NOT NULL DEFAULT '',
    nadakacheri_status TEXT NOT NULL DEFAULT 'pending' CHECK(nadakacheri_status IN ('pending', 'verified', 'mismatch')),
    aadhaar_verified INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'nadakacheri_verifying', 'approved', 'rejected', 'info_requested')),
    granted_waiver_pct INTEGER NOT NULL DEFAULT 0,
    granted_monthly_waiver INTEGER NOT NULL DEFAULT 0,
    validity_label TEXT NOT NULL DEFAULT '',
    founder_notes TEXT NOT NULL DEFAULT '',
    reviewed_by_name TEXT NOT NULL DEFAULT '',
    reviewed_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_scholarships_status ON scholarship_applications(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_scholarships_code ON scholarship_applications(application_code);
`);

// Safe migrations for columns added to pre-existing SQLite tables
function ensureColumn(table: string, colDef: string) {
  const colName = colDef.split(/\s+/)[0];
  const cols: any[] = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === colName)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef}`);
  }
}

ensureColumn('classrooms', 'institute_id TEXT');
ensureColumn('classrooms', 'scheduled_at INTEGER');
ensureColumn('classrooms', 'chat_restricted INTEGER DEFAULT 0');
ensureColumn('attendance_records', "session_date TEXT NOT NULL DEFAULT ''");
ensureColumn('attendance_records', "source TEXT NOT NULL DEFAULT 'studio_live'");
ensureColumn('attendance_records', "notes TEXT DEFAULT ''");
ensureColumn('chat_messages', 'recipient_uid TEXT');
ensureColumn('chat_messages', "attachment_url TEXT DEFAULT ''");
ensureColumn('chat_messages', "attachment_name TEXT DEFAULT ''");
ensureColumn('chat_messages', "attachment_type TEXT DEFAULT ''");
ensureColumn('users', 'parent_access_key TEXT');
ensureColumn('users', "suspension_reason TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'privacy_accepted_at INTEGER');
ensureColumn('institutes', 'is_suspended INTEGER NOT NULL DEFAULT 0');
ensureColumn('institutes', "suspension_reason TEXT NOT NULL DEFAULT ''");
ensureColumn('login_approval_requests', "tracking_id TEXT NOT NULL DEFAULT ''");
ensureColumn('official_id_cards', "invalidation_reason TEXT NOT NULL DEFAULT ''");
ensureColumn('official_id_cards', 'invalidated_at INTEGER');
ensureColumn('institutes', "teaching_mode TEXT NOT NULL DEFAULT 'both'");
ensureColumn('institutes', "campus_rooms TEXT NOT NULL DEFAULT ''");
ensureColumn('institutes', "campus_timings TEXT NOT NULL DEFAULT ''");
ensureColumn('institutes', 'smart_board_enabled INTEGER NOT NULL DEFAULT 1');
ensureColumn('classrooms', "class_mode TEXT NOT NULL DEFAULT 'online'");
ensureColumn('classrooms', "room_location TEXT NOT NULL DEFAULT ''");
ensureColumn('classrooms', "batch_timing TEXT NOT NULL DEFAULT ''");
ensureColumn('classrooms', 'smart_board_mode INTEGER NOT NULL DEFAULT 1');

// Safe one-time migration: widen official_id_cards.card_role CHECK constraint to include 'institute'
(() => {
  const tableRow: any = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'official_id_cards'")
    .get();
  if (tableRow?.sql && !String(tableRow.sql).includes("'institute'")) {
    const migrate = db.transaction(() => {
      db.exec(`
        CREATE TABLE official_id_cards_v2 (
          id TEXT PRIMARY KEY,
          card_no TEXT UNIQUE NOT NULL,
          verification_code TEXT UNIQUE NOT NULL,
          user_id TEXT NOT NULL,
          card_role TEXT NOT NULL CHECK(card_role IN ('student', 'teacher', 'institute')),
          holder_name TEXT NOT NULL,
          holder_email TEXT NOT NULL DEFAULT '',
          photo_url TEXT NOT NULL DEFAULT '',
          institute_id TEXT,
          institute_name TEXT NOT NULL DEFAULT 'EDU by DeenJourney',
          department_or_grade TEXT NOT NULL DEFAULT '',
          designation_or_roll TEXT NOT NULL DEFAULT '',
          emergency_contact TEXT NOT NULL DEFAULT '',
          blood_group TEXT NOT NULL DEFAULT '',
          valid_from TEXT NOT NULL DEFAULT '',
          valid_until TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'revoked')),
          issued_by_uid TEXT NOT NULL,
          issued_by_name TEXT NOT NULL,
          issued_at INTEGER NOT NULL,
          invalidation_reason TEXT NOT NULL DEFAULT '',
          invalidated_at INTEGER
        );
        INSERT INTO official_id_cards_v2 (
          id, card_no, verification_code, user_id, card_role, holder_name, holder_email,
          photo_url, institute_id, institute_name, department_or_grade, designation_or_roll,
          emergency_contact, blood_group, valid_from, valid_until, status,
          issued_by_uid, issued_by_name, issued_at, invalidation_reason, invalidated_at
        )
        SELECT
          id, card_no, verification_code, user_id, card_role, holder_name, holder_email,
          photo_url, institute_id, institute_name, department_or_grade, designation_or_roll,
          emergency_contact, blood_group, valid_from, valid_until, status,
          issued_by_uid, issued_by_name, issued_at,
          COALESCE(invalidation_reason, ''), invalidated_at
        FROM official_id_cards;
        DROP TABLE official_id_cards;
        ALTER TABLE official_id_cards_v2 RENAME TO official_id_cards;
        CREATE INDEX IF NOT EXISTS idx_official_id_cards_user ON official_id_cards(user_id, issued_at DESC);
        CREATE INDEX IF NOT EXISTS idx_official_id_cards_inst ON official_id_cards(institute_id, card_role);
        CREATE INDEX IF NOT EXISTS idx_official_id_cards_role ON official_id_cards(card_role, issued_at DESC);
      `);
    });
    migrate();
  }
})();

export function invalidateUserIdCards(userId: string, reason: string): number {
  if (!userId) return 0;
  const cleanReason = String(reason || 'Account no longer active').trim().slice(0, 240);
  const info = db
    .prepare(
      `UPDATE official_id_cards
       SET status = 'revoked', invalidation_reason = ?, invalidated_at = ?
       WHERE user_id = ? AND status = 'active'`
    )
    .run(cleanReason, Date.now(), userId);
  return Number(info.changes || 0);
}

db.exec(
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_parent_access_key ON users(parent_access_key) WHERE parent_access_key IS NOT NULL'
);
db.exec(
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_login_approvals_tracking_id ON login_approval_requests(tracking_id) WHERE tracking_id <> ''"
);

export function generateUniqueParentKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let seg1 = '';
    let seg2 = '';
    for (let i = 0; i < 4; i++) seg1 += chars[crypto.randomInt(0, chars.length)];
    for (let i = 0; i < 4; i++) seg2 += chars[crypto.randomInt(0, chars.length)];
    const candidate = `PRT-${seg1}-${seg2}`;
    const existing = db
      .prepare('SELECT 1 FROM users WHERE parent_access_key = ?')
      .get(candidate);
    if (!existing) return candidate;
  }
  return `PRT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

// Backfill unique parent access keys for any pre-existing student accounts
const studentsWithoutKey: any[] = db
  .prepare("SELECT id FROM users WHERE role = 'student' AND (parent_access_key IS NULL OR parent_access_key = '')")
  .all();
for (const st of studentsWithoutKey) {
  db.prepare('UPDATE users SET parent_access_key = ? WHERE id = ?').run(
    generateUniqueParentKey(),
    st.id
  );
}

export function generateUniqueTrackingId(role: 'institute' | 'teacher' | 'student' | string): string {
  const prefix =
    role === 'institute' ? 'INST' : role === 'teacher' ? 'TCHR' : 'STUD';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) code += chars[crypto.randomInt(0, chars.length)];
    const candidate = `TRK-${prefix}-${code}`;
    const existing = db
      .prepare('SELECT 1 FROM login_approval_requests WHERE tracking_id = ?')
      .get(candidate);
    if (!existing) return candidate;
  }
  return `TRK-${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6)}`;
}

// Backfill simple Tracking IDs for any pre-existing approval requests
const approvalsWithoutTracking: any[] = db
  .prepare("SELECT id, role FROM login_approval_requests WHERE tracking_id IS NULL OR tracking_id = ''")
  .all();
for (const reqRow of approvalsWithoutTracking) {
  db.prepare('UPDATE login_approval_requests SET tracking_id = ? WHERE id = ?').run(
    generateUniqueTrackingId(reqRow.role),
    reqRow.id
  );
}

export function generateUniqueOfferCode(): string {
  const year = new Date().getFullYear();
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let seg = '';
    for (let i = 0; i < 5; i++) seg += chars[crypto.randomInt(0, chars.length)];
    const candidate = `OFR-${year}-${seg}`;
    const existing = db
      .prepare('SELECT 1 FROM teacher_hiring_offers WHERE offer_code = ?')
      .get(candidate);
    if (!existing) return candidate;
  }
  return `OFR-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

// Reset stale online flags on boot
db.prepare('UPDATE attendance_records SET is_online = 0').run();

// Default platform settings
const defaultSettings: Record<string, string> = {
  platformName: 'EDU by DeenJourney',
  founderName: 'Mohammed Suhaib Ulla',
  allowPublicRegistration: 'true',
  dailyAiLimitFree: '40',
  dailyAiLimitAcademy: '250',
  dailyAiLimitEnterprise: '2000',
};
const insertSetting = db.prepare(
  'INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)'
);
for (const [k, v] of Object.entries(defaultSettings)) {
  insertSetting.run(k, v);
}
db.prepare("UPDATE platform_settings SET value = 'EDU by DeenJourney' WHERE key = 'platformName' AND LOWER(value) IN ('deskboard', 'desk board')").run();
db.prepare("UPDATE custom_forms SET description = REPLACE(description, 'Deskboard', 'EDU by DeenJourney') WHERE description LIKE '%Deskboard%'").run();

// Seed default reusable Custom Forms in the Founder Form Builder (first run only)
const formCount = (db.prepare('SELECT COUNT(*) as cnt FROM custom_forms').get() as any)?.cnt || 0;
if (formCount === 0) {
  const now = Date.now();
  const seedForms = [
    {
      id: 'frm_institute_reg',
      slug: 'institute-registration',
      title: 'Institute Registration Form',
      description: 'Register your school, academy, or coaching institute on EDU by DeenJourney.',
      category: 'institute',
      targetRole: 'institute',
      accentColor: '#1D4ED8',
      fields: [
        { id: 'f_inst_name', type: 'short_text', label: 'Institute Name', placeholder: 'e.g., Horizon Science Academy', required: true },
        { id: 'f_admin_name', type: 'short_text', label: 'Principal / Admin Full Name', placeholder: 'Full name', required: true },
        { id: 'f_email', type: 'email', label: 'Official Email', placeholder: 'admin@institute.edu', required: true },
        { id: 'f_phone', type: 'phone', label: 'Contact Phone', placeholder: '+91 98765 43210', required: true },
        { id: 'f_address', type: 'address', label: 'Campus Address', placeholder: 'Street, City, Postal Code', required: true },
        { id: 'f_plan', type: 'dropdown', label: 'Preferred Plan', required: true, options: ['Free Starter', 'Coaching Academy', 'Full Institute Enterprise'] },
        { id: 'f_doc', type: 'document_upload', label: 'Accreditation / Registration Document', required: false },
      ],
    },
    {
      id: 'frm_teacher_reg',
      slug: 'teacher-registration',
      title: 'Teacher Registration Form',
      description: 'Apply to teach live classes with EDU by DeenJourney Smart Whiteboard & AI Solver.',
      category: 'teacher',
      targetRole: 'teacher',
      accentColor: '#047857',
      fields: [
        { id: 'f_name', type: 'short_text', label: 'Full Name', placeholder: 'Your full name', required: true },
        { id: 'f_email', type: 'email', label: 'Email Address', placeholder: 'teacher@school.edu', required: true },
        { id: 'f_phone', type: 'phone', label: 'Phone Number', placeholder: '+91 ...', required: true },
        { id: 'f_subjects', type: 'checkboxes', label: 'Subjects Taught', required: true, options: ['Mathematics', 'Physics', 'Chemistry', 'Biology', 'Social Science', 'English', 'Hindi'] },
        { id: 'f_exp', type: 'number', label: 'Years of Teaching Experience', placeholder: '3', required: true },
        { id: 'f_bio', type: 'long_text', label: 'Teaching Background', placeholder: 'Brief introduction and grade levels taught', required: false },
      ],
    },
    {
      id: 'frm_student_adm',
      slug: 'student-admission',
      title: 'Student Admission Form',
      description: 'Submit student admission details to join online classes and receive homework access.',
      category: 'student',
      targetRole: 'student',
      accentColor: '#1D4ED8',
      fields: [
        { id: 'f_name', type: 'short_text', label: 'Student Full Name', placeholder: 'Student full name', required: true },
        { id: 'f_email', type: 'email', label: 'Student / Parent Email', placeholder: 'student@example.com', required: true },
        { id: 'f_dob', type: 'date', label: 'Date of Birth', required: true },
        { id: 'f_grade', type: 'dropdown', label: 'Grade / Batch', required: true, options: ['Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12', 'Undergraduate / Competitive'] },
        { id: 'f_mode', type: 'multiple_choice', label: 'Preferred Study Track', required: true, options: ['Mathematics & Science', 'Full Curriculum', 'Exam Prep Coaching'] },
        { id: 'f_phone', type: 'phone', label: 'Guardian Phone', placeholder: '+91 ...', required: true },
      ],
    },
  ];

  const stmt = db.prepare(
    `INSERT INTO custom_forms (id, slug, title, description, category, target_role, accent_color, fields_json, published, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );
  for (const f of seedForms) {
    stmt.run(
      f.id,
      f.slug,
      f.title,
      f.description,
      f.category,
      f.targetRole,
      f.accentColor,
      JSON.stringify(f.fields),
      now,
      now
    );
  }
}

export function createNotification(
  userId: string,
  title: string,
  body: string,
  kind: 'homework' | 'class' | 'attendance' | 'chat' | 'registration' | 'announcement'
) {
  const id = `ntf_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, body, kind, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`
  ).run(id, userId, title.slice(0, 140), body.slice(0, 500), kind, Date.now());
}

export function logAiUsage(userId: string, role: string, action: string) {
  const id = `aiu_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO ai_usage_logs (id, user_id, role, action, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(id, userId, role, action, Date.now());
}

export function getTodayAiUsageCount(userId: string): number {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const row: any = db
    .prepare('SELECT COUNT(*) as cnt FROM ai_usage_logs WHERE user_id = ? AND created_at >= ?')
    .get(userId, startOfDay.getTime());
  return Number(row?.cnt || 0);
}

export function writeAuditLog(
  userId: string,
  role: string,
  instituteId: string | null | undefined,
  action: string,
  targetType = '',
  targetId = '',
  details = ''
) {
  try {
    const id = `aud_${crypto.randomBytes(6).toString('hex')}`;
    db.prepare(
      `INSERT INTO audit_logs (id, user_id, role, institute_id, action, target_type, target_id, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      String(userId || 'system'),
      String(role || 'system'),
      instituteId || null,
      String(action).slice(0, 80),
      String(targetType).slice(0, 60),
      String(targetId).slice(0, 80),
      String(details).slice(0, 400),
      Date.now()
    );
  } catch {
    // non-fatal audit write
  }
}

export function recordTimelineEvent(
  classroomId: string,
  actorUid: string,
  actorName: string,
  eventType: string,
  pageIndex: number,
  label: string,
  payload: unknown
) {
  try {
    const id = `tle_${crypto.randomBytes(6).toString('hex')}`;
    db.prepare(
      `INSERT INTO board_timeline_events (id, classroom_id, actor_uid, actor_name, event_type, page_index, label, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      classroomId,
      actorUid,
      String(actorName || '').slice(0, 100),
      String(eventType).slice(0, 40),
      Number(pageIndex || 0),
      String(label || '').slice(0, 160),
      JSON.stringify(payload ?? {}),
      Date.now()
    );
  } catch {
    // non-fatal timeline event
  }
}

export function logApprovalTransition(params: {
  requestId: string;
  userId: string;
  role: string;
  actorUid: string;
  actorRole: string;
  actorName: string;
  fromStage: string;
  toStage: string;
  decision: string;
  notes?: string;
  createdAt?: number;
}) {
  const id = `aal_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO approval_audit_log (
      id, request_id, user_id, role, actor_uid, actor_role, actor_name,
      from_stage, to_stage, decision, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.requestId,
    params.userId,
    params.role,
    params.actorUid,
    params.actorRole,
    String(params.actorName || '').slice(0, 120),
    String(params.fromStage || '').slice(0, 40),
    String(params.toStage || '').slice(0, 40),
    String(params.decision || '').slice(0, 40),
    String(params.notes || '').slice(0, 600),
    params.createdAt ?? Date.now()
  );
}

