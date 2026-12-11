import { db } from './database';
import { hashPassword } from './auth';

/**
 * Idempotently seeds one approved demo institution, a fee-collector sub-admin,
 * demo teachers (including an independent teacher for hiring tests), demo students
 * with Parent Access Keys, classrooms, homework, attendance, and sample fee invoices.
 *
 * Uses INSERT OR IGNORE and checks a sentinel institution row so any edits,
 * suspensions, or fee collections performed during testing are preserved across restarts.
 */
export function ensureDemoTestingDataset(): void {
  const instId = 'inst_demo_alnoor';
  const alreadySeeded = db
    .prepare('SELECT 1 FROM institutes WHERE id = ?')
    .get(instId);

  const now = Date.now();
  const demoPassword = process.env.DEMO_TEST_PASSWORD || 'Demo@1234';
  const pw = hashPassword(demoPassword);

  const founder: any = db
    .prepare("SELECT id, name FROM users WHERE role = 'founder' LIMIT 1")
    .get();
  const founderId = founder?.id || 'usr_founder_demo';
  const founderName = founder?.name || 'Mohammed Suhaib Ulla';
  const adminUid = 'usr_demo_inst_admin';

  const tx = db.transaction(() => {
    if (!alreadySeeded) {
      // 1. Institute Admin
      db.prepare(
        `INSERT OR IGNORE INTO users (
          id, name, email, password_hash, role, institute_id, status, privacy_accepted_at, suspension_reason, created_at
        ) VALUES (?, ?, ?, ?, 'institute', ?, 'active', ?, '', ?)`
      ).run(adminUid, 'Tariq Mahmood', 'admin@alnoor-demo.edu', pw, instId, now, now - 86400000 * 14);

      // 2. Approved Demo Institution
      db.prepare(
        `INSERT OR IGNORE INTO institutes (
          id, name, admin_user_id, admin_name, admin_email, phone, address, plan, ai_daily_limit,
          status, is_suspended, suspension_reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'academy', 250, 'approved', 0, '', ?)`
      ).run(
        instId,
        'Al-Noor International Academy (Demo)',
        adminUid,
        'Tariq Mahmood',
        'admin@alnoor-demo.edu',
        '+91 98765 43210',
        'Bengaluru, India',
        now - 86400000 * 14
      );

      db.prepare(
        `INSERT OR IGNORE INTO login_approval_requests (
          id, user_id, role, applicant_name, applicant_email,
          requested_institute_id, requested_institute_name,
          current_stage, teacher_status, institute_status, founder_status,
          founder_approved_by, founder_approved_name, founder_approved_at,
          created_at, updated_at, tracking_id
        ) VALUES (?, ?, 'institute', ?, ?, ?, ?, 'approved', 'not_required', 'not_required', 'approved', ?, ?, ?, ?, ?, ?)`
      ).run(
        'req_demo_inst_admin',
        adminUid,
        'Tariq Mahmood',
        'admin@alnoor-demo.edu',
        instId,
        'Al-Noor International Academy (Demo)',
        founderId,
        founderName,
        now - 86400000 * 13,
        now - 86400000 * 14,
        now - 86400000 * 13,
        'TRK-INST-DEMO01'
      );

      // 3. 1 Demo Fee Admin (1 of 5 slots used)
      db.prepare(
        `INSERT OR IGNORE INTO institute_fee_admins (
          id, institute_id, name, email, password_hash, status, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`
      ).run(
        'fa_demo_01',
        instId,
        'Zainab Siddiqui (Fee Desk)',
        'fees1@alnoor-demo.edu',
        pw,
        adminUid,
        now - 86400000 * 10
      );

      // 4. 3 Demo Institute Teachers
      const teachers = [
        {
          id: 'usr_demo_tchr_1',
          name: 'Prof. Amina Rahman',
          email: 'amina.teacher@alnoor-demo.edu',
          trk: 'TRK-TCHR-DEMO01',
        },
        {
          id: 'usr_demo_tchr_2',
          name: 'Mr. Bilal Ahmed',
          email: 'bilal.teacher@alnoor-demo.edu',
          trk: 'TRK-TCHR-DEMO02',
        },
        {
          id: 'usr_demo_tchr_3',
          name: 'Ms. Fatima Zahra',
          email: 'fatima.teacher@alnoor-demo.edu',
          trk: 'TRK-TCHR-DEMO03',
        },
      ];

      for (const t of teachers) {
        db.prepare(
          `INSERT OR IGNORE INTO users (
            id, name, email, password_hash, role, institute_id, status, privacy_accepted_at, suspension_reason, created_at
          ) VALUES (?, ?, ?, ?, 'teacher', ?, 'active', ?, '', ?)`
        ).run(t.id, t.name, t.email, pw, instId, now, now - 86400000 * 12);

        db.prepare(
          `INSERT OR IGNORE INTO login_approval_requests (
            id, user_id, role, applicant_name, applicant_email,
            requested_institute_id, requested_institute_name,
            current_stage, teacher_status,
            institute_status, institute_approved_by, institute_approved_name, institute_approved_at,
            founder_status, founder_approved_by, founder_approved_name, founder_approved_at,
            created_at, updated_at, tracking_id
          ) VALUES (?, ?, 'teacher', ?, ?, ?, ?, 'approved', 'not_required', 'approved', ?, ?, ?, 'approved', ?, ?, ?, ?, ?, ?)`
        ).run(
          `req_${t.id}`,
          t.id,
          t.name,
          t.email,
          instId,
          'Al-Noor International Academy (Demo)',
          adminUid,
          'Tariq Mahmood',
          now - 86400000 * 11,
          founderId,
          founderName,
          now - 86400000 * 11,
          now - 86400000 * 12,
          now - 86400000 * 11,
          t.trk
        );
      }

      // 5. 5 Demo Students with Parent Access Keys
      const students = [
        {
          id: 'usr_demo_stud_1',
          name: 'Yusuf Khan',
          email: 'yusuf.student@alnoor-demo.edu',
          pkey: 'PRT-DEMO-1001',
          trk: 'TRK-STUD-DEMO01',
        },
        {
          id: 'usr_demo_stud_2',
          name: 'Ayesha Patel',
          email: 'ayesha.student@alnoor-demo.edu',
          pkey: 'PRT-DEMO-1002',
          trk: 'TRK-STUD-DEMO02',
        },
        {
          id: 'usr_demo_stud_3',
          name: 'Omar Farooq',
          email: 'omar.student@alnoor-demo.edu',
          pkey: 'PRT-DEMO-1003',
          trk: 'TRK-STUD-DEMO03',
        },
        {
          id: 'usr_demo_stud_4',
          name: 'Maryam Ali',
          email: 'maryam.student@alnoor-demo.edu',
          pkey: 'PRT-DEMO-1004',
          trk: 'TRK-STUD-DEMO04',
        },
        {
          id: 'usr_demo_stud_5',
          name: 'Hamza Qureshi',
          email: 'hamza.student@alnoor-demo.edu',
          pkey: 'PRT-DEMO-1005',
          trk: 'TRK-STUD-DEMO05',
        },
      ];

      for (const s of students) {
        db.prepare(
          `INSERT OR IGNORE INTO users (
            id, name, email, password_hash, role, institute_id, status, parent_access_key,
            privacy_accepted_at, suspension_reason, created_at
          ) VALUES (?, ?, ?, ?, 'student', ?, 'active', ?, ?, '', ?)`
        ).run(s.id, s.name, s.email, pw, instId, s.pkey, now, now - 86400000 * 10);

        db.prepare(
          `INSERT OR IGNORE INTO login_approval_requests (
            id, user_id, role, applicant_name, applicant_email,
            requested_institute_id, requested_institute_name,
            requested_teacher_uid, requested_teacher_name,
            current_stage,
            teacher_status, teacher_approved_by, teacher_approved_name, teacher_approved_at,
            institute_status, institute_approved_by, institute_approved_name, institute_approved_at,
            founder_status, founder_approved_by, founder_approved_name, founder_approved_at,
            created_at, updated_at, tracking_id
          ) VALUES (?, ?, 'student', ?, ?, ?, ?, ?, ?, 'approved', 'approved', ?, ?, ?, 'approved', ?, ?, ?, 'approved', ?, ?, ?, ?, ?, ?)`
        ).run(
          `req_${s.id}`,
          s.id,
          s.name,
          s.email,
          instId,
          'Al-Noor International Academy (Demo)',
          'usr_demo_tchr_1',
          'Prof. Amina Rahman',
          'usr_demo_tchr_1',
          'Prof. Amina Rahman',
          now - 86400000 * 9,
          adminUid,
          'Tariq Mahmood',
          now - 86400000 * 9,
          founderId,
          founderName,
          now - 86400000 * 9,
          now - 86400000 * 10,
          now - 86400000 * 9,
          s.trk
        );
      }

      // 6. 3 Demo Classrooms & Enrollments
      const classrooms = [
        {
          id: 'cls_demo_math10',
          code: 'MATH10',
          title: 'Grade 10 Mathematics — Algebra & Geometry',
          subject: 'Mathematics',
          owner: 'usr_demo_tchr_1',
          host: 'Prof. Amina Rahman',
          surface: 'whiteboard',
        },
        {
          id: 'cls_demo_phys10',
          code: 'PHYS10',
          title: 'Grade 10 Physics — Optics & Electricity',
          subject: 'Physics',
          owner: 'usr_demo_tchr_2',
          host: 'Mr. Bilal Ahmed',
          surface: 'blackboard-green',
        },
        {
          id: 'cls_demo_arab10',
          code: 'ARAB10',
          title: 'Quranic Arabic & Tajweed Foundations',
          subject: 'Arabic & Islamic Studies',
          owner: 'usr_demo_tchr_3',
          host: 'Ms. Fatima Zahra',
          surface: 'whiteboard',
        },
      ];

      for (const c of classrooms) {
        db.prepare(
          `INSERT OR IGNORE INTO classrooms (
            id, room_code, title, subject, owner_uid, host_name, institute_id,
            default_surface, custom_bg_color, allow_student_drawing, status, session_started_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '#FFFFFF', 1, 'active', ?, ?)`
        ).run(c.id, c.code, c.title, c.subject, c.owner, c.host, instId, c.surface, now, now - 86400000 * 8);

        for (const s of students) {
          db.prepare(
            `INSERT OR IGNORE INTO classroom_enrollments (classroom_id, student_uid, enrolled_at)
             VALUES (?, ?, ?)`
          ).run(c.id, s.id, now - 86400000 * 7);
        }
      }

      // 7. Sample Homework, Attendance & Fee Invoices
      db.prepare(
        `INSERT OR IGNORE INTO homework (
          id, classroom_id, teacher_uid, teacher_name, title, description,
          questions_json, due_date, max_marks, source, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 100, 'manual', 'published', ?)`
      ).run(
        'hw_demo_math_01',
        'cls_demo_math10',
        'usr_demo_tchr_1',
        'Prof. Amina Rahman',
        'Quadratic Equations Practice Set 1',
        'Solve the quadratic equations using factoring and the quadratic formula.',
        JSON.stringify([
          'Solve x^2 - 5x + 6 = 0',
          'Solve 2x^2 + 3x - 2 = 0',
          'Find the discriminant of x^2 + 4x + 4 = 0',
        ]),
        now + 86400000 * 5,
        now - 86400000 * 2
      );

      const todayStr = new Date().toISOString().slice(0, 10);
      students.forEach((s, idx) => {
        db.prepare(
          `INSERT OR IGNORE INTO attendance_records (
            id, classroom_id, session_date, participant_uid, participant_name, participant_email,
            role, status, source, joined_at, duration_seconds, is_online, notes
          ) VALUES (?, 'cls_demo_math10', ?, ?, ?, ?, 'student', ?, 'manual', ?, 2700, 0, 'Demo class session')`
        ).run(`att_demo_${idx}`, todayStr, s.id, s.name, s.email, idx === 4 ? 'late' : 'present', now - 3600000);

        const isPaid = idx < 2;
        db.prepare(
          `INSERT OR IGNORE INTO fee_invoices (
            id, institute_id, student_uid, student_name, student_email, title,
            amount_cents, discount_cents, promo_code, final_amount_cents, currency,
            due_date, status, paid_amount_cents, receipt_no, notes, created_by, created_at, paid_at
          ) VALUES (?, ?, ?, ?, ?, ?, 250000, 0, '', 250000, 'INR', ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `fee_demo_${idx}`,
          instId,
          s.id,
          s.name,
          s.email,
          'Term 1 Tuition Fee (Demo)',
          now + 86400000 * 10,
          isPaid ? 'paid' : 'unpaid',
          isPaid ? 250000 : 0,
          isPaid ? `RCPT-DEMO-00${idx + 1}` : '',
          'Demo tuition fee invoice for testing',
          adminUid,
          now - 86400000 * 5,
          isPaid ? now - 86400000 * 2 : null
        );
      });

      db.prepare(
        `INSERT OR IGNORE INTO parent_report_reviews (
          id, student_uid, institute_id, parent_label, acknowledged_note, reviewed_at
        ) VALUES ('prr_demo_1', 'usr_demo_stud_1', ?, 'Parent of Yusuf Khan', 'Reviewed weekly progress report.', ?)`
      ).run(instId, now - 86400000);
    }

    // Also ensure 1 Independent Demo Teacher exists for the Hire Independent Teachers tab
    db.prepare(
      `INSERT OR IGNORE INTO users (
        id, name, email, password_hash, role, institute_id, status, privacy_accepted_at, suspension_reason, created_at
      ) VALUES ('usr_demo_tchr_indep', 'Dr. Salman Siddiqui', 'salman.independent@alnoor-demo.edu', ?, 'teacher', NULL, 'active', ?, '', ?)`
    ).run(pw, now, now - 86400000 * 6);

    db.prepare(
      `INSERT OR IGNORE INTO login_approval_requests (
        id, user_id, role, applicant_name, applicant_email,
        requested_institute_id, requested_institute_name,
        current_stage, teacher_status, institute_status,
        founder_status, founder_approved_by, founder_approved_name, founder_approved_at,
        created_at, updated_at, tracking_id
      ) VALUES (
        'req_usr_demo_tchr_indep', 'usr_demo_tchr_indep', 'teacher',
        'Dr. Salman Siddiqui', 'salman.independent@alnoor-demo.edu',
        NULL, '',
        'approved', 'not_required', 'not_required',
        'approved', ?, ?, ?, ?, ?, 'TRK-TCHR-DEMO04'
      )`
    ).run(founderId, founderName, now - 86400000 * 5, now - 86400000 * 6, now - 86400000 * 5);

    // Ensure 2 sample learning resources exist for the demo classrooms
    db.prepare(
      `INSERT OR IGNORE INTO classroom_resources (
        id, classroom_id, institute_id, uploaded_by_uid, uploaded_by_name,
        title, description, category, resource_type, note_content, pinned, created_at
      ) VALUES (
        'res_demo_math_formulas', 'cls_demo_math10', ?, 'usr_demo_tchr_1', 'Prof. Amina Rahman',
        'Quadratic Equations Formula Sheet',
        'Quick reference sheet for factoring, completing the square, and discriminant rules.',
        'notes', 'note',
        'Standard Form: ax² + bx + c = 0 (a ≠ 0)\nQuadratic Formula: x = (-b ± √(b² - 4ac)) / 2a\nDiscriminant D = b² - 4ac:\n• D > 0 → Two distinct real roots\n• D = 0 → One repeated real root\n• D < 0 → Two complex conjugate roots\nSum of roots = -b/a | Product of roots = c/a',
        1, ?
      )`
    ).run(instId, now - 86400000 * 3);

    db.prepare(
      `INSERT OR IGNORE INTO classroom_resources (
        id, classroom_id, institute_id, uploaded_by_uid, uploaded_by_name,
        title, description, category, resource_type, external_url, pinned, created_at
      ) VALUES (
        'res_demo_phys_optics', 'cls_demo_phys10', ?, 'usr_demo_tchr_2', 'Mr. Bilal Ahmed',
        'Interactive Optics & Lenses Simulation Guide',
        'Explore concave and convex lenses with ray diagrams before our next lab class.',
        'link', 'link',
        'https://phet.colorado.edu/en/simulations/geometric-optics',
        0, ?
      )`
    ).run(instId, now - 86400000 * 2);

    // Seed sample Founder-issued Institution Custom Plan Bill, School Certificate, Teacher ID Card & Student ID Card
    db.prepare(
      `INSERT OR IGNORE INTO institution_plan_bills (
        id, bill_no, institute_id, institute_name, institute_email, institute_address, institute_phone,
        plan_type, plan_name, billing_cycle, custom_features_json, max_teachers, max_students, ai_daily_limit,
        subtotal_cents, discount_cents, tax_percent, tax_cents, total_cents, paid_cents, currency,
        status, payment_method, payment_reference, valid_from, valid_until, notes,
        issued_by_uid, issued_by_name, created_at, paid_at
      ) VALUES (
        'bill_demo_alnoor_01', 'EDU-BILL-2026-1001', ?, 'Al-Noor Model Academy (Demo)',
        'admin@alnoor-demo.edu', '42 Knowledge Park, Bengaluru', '+91 98765 43210',
        'custom', 'Academy Custom Campus Plan', 'annual', ?, 40, 800, 600,
        4800000, 600000, 18, 756000, 4956000, 4956000, 'INR',
        'paid', 'Bank Transfer', 'NEFT-ALN-2026-8841', '2026-04-01', '2027-03-31',
        'Includes dedicated Fee Admin desks (up to 5), AI Classroom Brain, and Official ID Card issuance.',
        ?, ?, ?, ?
      )`
    ).run(
      instId,
      JSON.stringify([
        'Up to 40 Verified Teachers & 800 Students',
        'AI Classroom Brain, Personal AI Tutor & Live Whiteboard Suite',
        '5 Dedicated Fee Collector Sub-Admin Accounts',
        'Official EDU by DeenJourney Affiliation Certificate & Verified App ID Cards',
      ]),
      founderId,
      founderName,
      now - 86400000 * 9,
      now - 86400000 * 8
    );

    db.prepare(
      `INSERT OR IGNORE INTO institution_certificates (
        id, cert_no, verification_code, institute_id, institute_name, principal_name,
        institute_address, bill_id, certificate_title, plan_name, summary_text,
        valid_from, valid_until, issued_by_uid, issued_by_name, status, issued_at
      ) VALUES (
        'cert_demo_alnoor_01', 'EDU-CERT-2026-4102', 'VRF-ALN26X', ?,
        'Al-Noor Model Academy (Demo)', 'Dr. Tariq Al-Noor', '42 Knowledge Park, Bengaluru',
        'bill_demo_alnoor_01', 'Official Partner Institution & Plan Certificate',
        'Academy Custom Campus Plan',
        'This certifies that Al-Noor Model Academy (Demo) is an officially verified and licensed Partner Institution on EDU by DeenJourney with active Custom Campus Plan entitlements.',
        '2026-04-01', '2027-03-31', ?, ?, 'active', ?
      )`
    ).run(instId, founderId, founderName, now - 86400000 * 8);

    db.prepare(
      `INSERT OR IGNORE INTO official_id_cards (
        id, card_no, verification_code, user_id, card_role, holder_name, holder_email,
        photo_url, institute_id, institute_name, department_or_grade, designation_or_roll,
        emergency_contact, blood_group, valid_from, valid_until, status,
        issued_by_uid, issued_by_name, issued_at
      ) VALUES (
        'idc_demo_tchr_1', 'EDU-TCH-2026-0101', 'IDV-TCH101', 'usr_demo_tchr_1', 'teacher',
        'Prof. Amina Rahman', 'amina.teacher@alnoor-demo.edu', '/assets/demo_teacher_photo.svg',
        ?, 'Al-Noor Model Academy (Demo)', 'Mathematics Department', 'Senior Faculty · FAC-101',
        '+91 98765 43210', 'O+', '2026-04-01', '2027-03-31', 'active',
        ?, ?, ?
      )`
    ).run(instId, founderId, founderName, now - 86400000 * 7);

    db.prepare(
      `INSERT OR IGNORE INTO official_id_cards (
        id, card_no, verification_code, user_id, card_role, holder_name, holder_email,
        photo_url, institute_id, institute_name, department_or_grade, designation_or_roll,
        emergency_contact, blood_group, valid_from, valid_until, status,
        issued_by_uid, issued_by_name, issued_at
      ) VALUES (
        'idc_demo_stud_1', 'EDU-STU-2026-0501', 'IDV-STU501', 'usr_demo_stud_1', 'student',
        'Yusuf Khan', 'yusuf.student@alnoor-demo.edu', '/assets/demo_student_photo.svg',
        ?, 'Al-Noor Model Academy (Demo)', 'Grade 10 · Section A', 'Roll No. 10A-01',
        '+91 98765 43210', 'B+', '2026-04-01', '2027-03-31', 'active',
        ?, ?, ?
      )`
    ).run(instId, founderId, founderName, now - 86400000 * 7);

    // Ensure demo ID cards have portrait photos attached even if seeded earlier without photos
    db.prepare(
      "UPDATE official_id_cards SET photo_url = '/assets/demo_teacher_photo.svg' WHERE id = 'idc_demo_tchr_1' AND (photo_url IS NULL OR photo_url = '')"
    ).run();
    db.prepare(
      "UPDATE official_id_cards SET photo_url = '/assets/demo_student_photo.svg' WHERE id = 'idc_demo_stud_1' AND (photo_url IS NULL OR photo_url = '')"
    ).run();
  });

  tx();
}
