import { Router } from 'express';
import crypto from 'crypto';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import {
  db,
  createNotification,
  logAiUsage,
  getTodayAiUsageCount,
  writeAuditLog,
  recordTimelineEvent,
} from './database';
import {
  createRateLimiter,
  requireAuth,
  requireRole,
  type AuthedRequest,
  type SessionPayload,
} from './auth';

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const SUPPORTS_THINKING_LEVEL = /^gemini-[34]/i.test(GEMINI_MODEL);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const eduRouter = Router();
const aiLimiter = createRateLimiter({ windowMs: 60_000, max: 25, keyPrefix: 'edu_ai' });

function stripImagePrefix(imageBase64: string): string {
  return String(imageBase64 || '').replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function checkAiQuota(user: SessionPayload): { allowed: boolean; limit: number } {
  if (user.role === 'founder') return { allowed: true, limit: 99999 };
  let limit = Number(
    (db.prepare("SELECT value FROM platform_settings WHERE key = 'dailyAiLimitFree'").get() as any)
      ?.value || 40
  );
  if (user.instituteId) {
    const inst: any = db
      .prepare('SELECT ai_daily_limit FROM institutes WHERE id = ?')
      .get(user.instituteId);
    if (inst?.ai_daily_limit) limit = Number(inst.ai_daily_limit);
  }
  const used = getTodayAiUsageCount(user.uid);
  return { allowed: used < limit, limit };
}

/**
 * Enforces strict institute-level and role-based isolation on every classroom request.
 */
function assertClassroomAccess(
  user: SessionPayload,
  classroomId: string,
  requireInstructor = false
): { ok: true; classroom: any } | { ok: false; status: number; error: string } {
  const cls: any = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classroomId);
  if (!cls) return { ok: false, status: 404, error: 'Classroom not found.' };

  if (user.role === 'founder') return { ok: true, classroom: cls };

  // Strict institute boundary isolation
  if (cls.institute_id && user.instituteId && cls.institute_id !== user.instituteId) {
    return { ok: false, status: 403, error: 'Cross-institute access is not permitted.' };
  }

  if (user.role === 'institute') {
    if (!user.instituteId || cls.institute_id !== user.instituteId) {
      return { ok: false, status: 403, error: 'Classroom does not belong to your institute.' };
    }
    return { ok: true, classroom: cls };
  }

  if (user.role === 'teacher') {
    const isOwner = cls.owner_uid === user.uid;
    const sameInstitute = Boolean(user.instituteId && cls.institute_id === user.instituteId);
    if (!isOwner && !sameInstitute) {
      return { ok: false, status: 403, error: 'You do not have access to this classroom.' };
    }
    return { ok: true, classroom: cls };
  }

  if (requireInstructor) {
    return { ok: false, status: 403, error: 'Instructor permissions required.' };
  }

  if (user.role === 'student') {
    const enrolled = db
      .prepare('SELECT 1 FROM classroom_enrollments WHERE classroom_id = ? AND student_uid = ?')
      .get(classroomId, user.uid);
    if (!enrolled) {
      return { ok: false, status: 403, error: 'You are not enrolled in this classroom.' };
    }
    return { ok: true, classroom: cls };
  }

  if (user.role === 'parent') {
    if (!user.studentUid) return { ok: false, status: 403, error: 'No linked student.' };
    const enrolled = db
      .prepare('SELECT 1 FROM classroom_enrollments WHERE classroom_id = ? AND student_uid = ?')
      .get(classroomId, user.studentUid);
    if (!enrolled) {
      return { ok: false, status: 403, error: 'Your linked child is not enrolled in this classroom.' };
    }
    return { ok: true, classroom: cls };
  }

  return { ok: false, status: 403, error: 'Access denied.' };
}

function getAuthorizedClassrooms(user: SessionPayload): any[] {
  if (user.role === 'founder') {
    return db.prepare('SELECT * FROM classrooms ORDER BY created_at DESC LIMIT 200').all();
  }
  if (user.role === 'institute') {
    if (!user.instituteId) return [];
    return db
      .prepare('SELECT * FROM classrooms WHERE institute_id = ? ORDER BY created_at DESC')
      .all(user.instituteId);
  }
  if (user.role === 'teacher') {
    if (user.instituteId) {
      return db
        .prepare(
          'SELECT * FROM classrooms WHERE owner_uid = ? OR institute_id = ? ORDER BY created_at DESC'
        )
        .all(user.uid, user.instituteId);
    }
    return db
      .prepare('SELECT * FROM classrooms WHERE owner_uid = ? ORDER BY created_at DESC')
      .all(user.uid);
  }
  if (user.role === 'student') {
    return db
      .prepare(
        `SELECT c.* FROM classrooms c
         JOIN classroom_enrollments e ON e.classroom_id = c.id
         WHERE e.student_uid = ? ORDER BY c.created_at DESC`
      )
      .all(user.uid);
  }
  if (user.role === 'parent' && user.studentUid) {
    return db
      .prepare(
        `SELECT c.* FROM classrooms c
         JOIN classroom_enrollments e ON e.classroom_id = c.id
         WHERE e.student_uid = ? ORDER BY c.created_at DESC`
      )
      .all(user.studentUid);
  }
  return [];
}

function extractBoardEvidence(classroomId: string): {
  typedTexts: string[];
  aiNotes: string[];
  shapesCount: number;
  pageCount: number;
  timelineHighlights: { timeOffsetSec: number; label: string; eventType: string }[];
} {
  const boardRow: any = db
    .prepare('SELECT pages_json FROM board_states WHERE classroom_id = ?')
    .get(classroomId);
  const pages = safeJsonParse<any[]>(boardRow?.pages_json, []);
  const typedTexts: string[] = [];
  const aiNotes: string[] = [];
  let shapesCount = 0;

  for (const p of pages) {
    for (const el of p.elements || []) {
      if (el.type === 'text' && el.text) typedTexts.push(String(el.text));
      else if (el.type === 'sticky' && el.text) typedTexts.push(`[Note] ${String(el.text)}`);
      else if (el.type === 'graph_plot' && el.expression)
        typedTexts.push(`[Graph] ${String(el.expression)}`);
      else if (el.type === 'ai_note') {
        aiNotes.push(`${el.title || ''}: ${(el.lines || []).join(' ')}`);
      } else if (el.type === 'diagram' && el.title) {
        typedTexts.push(
          `[Diagram: ${el.title}] ${(el.nodes || []).map((n: any) => n.label).join(' -> ')}`
        );
      } else {
        shapesCount += 1;
      }
    }
  }

  const events: any[] = db
    .prepare(
      'SELECT event_type, label, created_at FROM board_timeline_events WHERE classroom_id = ? ORDER BY created_at ASC LIMIT 200'
    )
    .all(classroomId);
  const baseTs = events.length > 0 ? Number(events[0].created_at) : Date.now();
  const timelineHighlights = events
    .filter((ev) => ev.label)
    .slice(0, 30)
    .map((ev) => ({
      timeOffsetSec: Math.max(0, Math.round((Number(ev.created_at) - baseTs) / 1000)),
      label: String(ev.label),
      eventType: String(ev.event_type),
    }));

  return {
    typedTexts: typedTexts.slice(0, 60),
    aiNotes: aiNotes.slice(0, 20),
    shapesCount,
    pageCount: pages.length,
    timelineHighlights,
  };
}

// =============================================================================
// 1 & 13 & 14. CLASSROOM BRAIN AI — DASHBOARD, POST-CLASS REPORTS & RECOMMENDATIONS
// =============================================================================
eduRouter.get('/brain/dashboard', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const classrooms = getAuthorizedClassrooms(user);
  const classIds = classrooms.map((c) => c.id);

  const todayStr = new Date().toISOString().slice(0, 10);
  const now = Date.now();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = startOfDay.getTime() + 24 * 60 * 60 * 1000;

  const todaysClasses = classrooms.filter(
    (c) =>
      (c.scheduled_at && Number(c.scheduled_at) >= startOfDay.getTime() && Number(c.scheduled_at) < endOfDay) ||
      c.status === 'active'
  );
  const upcomingClasses = classrooms.filter(
    (c) => c.scheduled_at && Number(c.scheduled_at) > now
  );

  let presentToday = 0;
  let pendingHomework = 0;
  let totalSubmissions = 0;
  let unansweredDoubts = 0;
  let recentReports: any[] = [];
  let recentActivities: { id: string; kind: string; title: string; detail: string; createdAt: number }[] = [];

  if (classIds.length > 0) {
    const placeholders = classIds.map(() => '?').join(',');
    presentToday =
      (
        db
          .prepare(
            `SELECT COUNT(DISTINCT participant_uid) as c FROM attendance_records
             WHERE classroom_id IN (${placeholders}) AND session_date = ? AND status IN ('present', 'late')`
          )
          .get(...classIds, todayStr) as any
      )?.c || 0;

    pendingHomework =
      (
        db
          .prepare(
            `SELECT COUNT(*) as c FROM homework WHERE classroom_id IN (${placeholders}) AND due_date >= ?`
          )
          .get(...classIds, now) as any
      )?.c || 0;

    totalSubmissions =
      (
        db
          .prepare(
            `SELECT COUNT(*) as c FROM homework_submissions s
             JOIN homework h ON h.id = s.homework_id
             WHERE h.classroom_id IN (${placeholders})`
          )
          .get(...classIds) as any
      )?.c || 0;

    unansweredDoubts =
      (
        db
          .prepare(
            `SELECT COUNT(*) as c FROM anonymous_doubts WHERE classroom_id IN (${placeholders}) AND status = 'open'`
          )
          .get(...classIds) as any
      )?.c || 0;

    const repRows: any[] = db
      .prepare(
        `SELECT r.*, c.title as class_title, c.subject
         FROM classroom_reports r
         JOIN classrooms c ON c.id = r.classroom_id
         WHERE r.classroom_id IN (${placeholders})
         ORDER BY r.created_at DESC LIMIT 12`
      )
      .all(...classIds);

    recentReports = repRows.map((r) => ({
      id: r.id,
      classroomId: r.classroom_id,
      classTitle: r.class_title,
      subject: r.subject,
      summary: r.summary,
      topicsCovered: safeJsonParse<string[]>(r.topics_covered_json, []),
      importantConcepts: safeJsonParse<string[]>(r.concepts_json, []),
      questionsSolved: safeJsonParse<string[]>(r.questions_solved_json, []),
      homeworkRecommendations: safeJsonParse<string[]>(r.homework_recommendations_json, []),
      suggestedRevisionTopics: safeJsonParse<string[]>(r.revision_topics_json, []),
      learningObjectives: safeJsonParse<string[]>(r.objectives_json, []),
      needsExplanation: safeJsonParse<string[]>(r.needs_explanation_json, []),
      nextActivities: safeJsonParse<any[]>(r.next_activities_json, []),
      acceptedActivities: safeJsonParse<string[]>(r.accepted_activities_json, []),
      evidenceSummary: r.evidence_summary,
      createdAt: Number(r.created_at),
    }));

    const latestSubs: any[] = db
      .prepare(
        `SELECT s.id, s.student_name, s.submitted_at, h.title as hw_title
         FROM homework_submissions s JOIN homework h ON h.id = s.homework_id
         WHERE h.classroom_id IN (${placeholders})
         ORDER BY s.submitted_at DESC LIMIT 5`
      )
      .all(...classIds);
    for (const s of latestSubs) {
      recentActivities.push({
        id: s.id,
        kind: 'homework',
        title: `${s.student_name} submitted homework`,
        detail: s.hw_title,
        createdAt: Number(s.submitted_at),
      });
    }

    const latestDoubts: any[] = db
      .prepare(
        `SELECT id, topic_tag, question_text, created_at FROM anonymous_doubts
         WHERE classroom_id IN (${placeholders})
         ORDER BY created_at DESC LIMIT 5`
      )
      .all(...classIds);
    for (const d of latestDoubts) {
      recentActivities.push({
        id: d.id,
        kind: 'doubt',
        title: `Anonymous doubt (${d.topic_tag})`,
        detail: String(d.question_text).slice(0, 90),
        createdAt: Number(d.created_at),
      });
    }
  }

  recentActivities.sort((a, b) => b.createdAt - a.createdAt);

  // Aggregate revision topics from reports + open doubts
  const revisionTopics = Array.from(
    new Set(recentReports.flatMap((r) => r.suggestedRevisionTopics || []))
  ).slice(0, 8);

  return res.json({
    metrics: {
      todaysClassesCount: todaysClasses.length,
      upcomingClassesCount: upcomingClasses.length,
      studentsPresentToday: presentToday,
      pendingHomeworkCount: pendingHomework,
      homeworkSubmissionsCount: totalSubmissions,
      unansweredDoubtsCount: unansweredDoubts,
      reportsGeneratedCount: recentReports.length,
    },
    todaysClasses: todaysClasses.slice(0, 8).map((c) => ({
      id: c.id,
      title: c.title,
      subject: c.subject,
      roomCode: c.room_code,
      scheduledAt: c.scheduled_at ? Number(c.scheduled_at) : null,
      meetUri: c.meet_uri || '',
    })),
    upcomingClasses: upcomingClasses.slice(0, 8).map((c) => ({
      id: c.id,
      title: c.title,
      subject: c.subject,
      roomCode: c.room_code,
      scheduledAt: c.scheduled_at ? Number(c.scheduled_at) : null,
    })),
    revisionTopics,
    reports: recentReports,
    recentActivities: recentActivities.slice(0, 10),
  });
});

eduRouter.post(
  '/brain/reports/generate',
  requireRole('teacher', 'institute', 'founder'),
  aiLimiter,
  async (req: AuthedRequest, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const user = req.authUser!;
      const quota = checkAiQuota(user);
      if (!quota.allowed) {
        return res.status(429).json({ error: `Daily AI limit (${quota.limit}) reached.` });
      }

      const { classroomId, teacherNotes = '' } = req.body || {};
      if (!classroomId) return res.status(400).json({ error: 'classroomId is required.' });

      const access = assertClassroomAccess(user, String(classroomId), true);
      if (!access.ok) return res.status(access.status).json({ error: access.error });
      const cls = access.classroom;

      // Gather ONLY REAL classroom evidence
      const boardEv = extractBoardEvidence(cls.id);
      const hwRows: any[] = db
        .prepare('SELECT id, title, description, questions_json, max_marks FROM homework WHERE classroom_id = ? ORDER BY created_at DESC LIMIT 8')
        .all(cls.id);
      const subRows: any[] = db
        .prepare(
          `SELECT s.marks, h.max_marks, h.title, s.feedback, s.status
           FROM homework_submissions s JOIN homework h ON h.id = s.homework_id
           WHERE h.classroom_id = ? ORDER BY s.submitted_at DESC LIMIT 30`
        )
        .all(cls.id);
      const doubtRows: any[] = db
        .prepare('SELECT question_text, topic_tag, status, upvotes_count FROM anonymous_doubts WHERE classroom_id = ? ORDER BY upvotes_count DESC, created_at DESC LIMIT 15')
        .all(cls.id);
      const chatQuestions: any[] = db
        .prepare('SELECT text FROM chat_messages WHERE classroom_id = ? AND is_question = 1 ORDER BY created_at DESC LIMIT 15')
        .all(cls.id);
      const examRows: any[] = db
        .prepare(
          `SELECT e.title, e.chapters, e.total_marks, es.total_score
           FROM exam_submissions es JOIN exams e ON e.id = es.exam_id
           WHERE e.classroom_id = ? ORDER BY es.submitted_at DESC LIMIT 30`
        )
        .all(cls.id);

      const hasEvidence =
        boardEv.typedTexts.length > 0 ||
        boardEv.aiNotes.length > 0 ||
        boardEv.shapesCount > 0 ||
        hwRows.length > 0 ||
        doubtRows.length > 0 ||
        chatQuestions.length > 0 ||
        examRows.length > 0 ||
        String(teacherNotes).trim().length > 0;

      if (!hasEvidence) {
        return res.status(400).json({
          error:
            'No actual classroom activity found yet (no whiteboard content, homework, doubts, exams, or teacher notes). Teach on the board or add brief lesson notes so Classroom Brain does not invent content.',
        });
      }

      const evidenceSummary = [
        `Board pages: ${boardEv.pageCount}, text/notes: ${boardEv.typedTexts.length}, AI solutions: ${boardEv.aiNotes.length}, drawn objects: ${boardEv.shapesCount}`,
        `Homework assigned: ${hwRows.length}, submissions: ${subRows.length}`,
        `Student doubts: ${doubtRows.length}, chat questions: ${chatQuestions.length}, exam attempts: ${examRows.length}`,
      ].join(' · ');

      const prompt = `You are Classroom Brain AI for Deskboard.
CRITICAL RULE: Base your report STRICTLY on the actual classroom data provided below. NEVER invent topics, equations, or student struggles that are not evidenced below. If evidence for a section is limited, explicitly say what was observed and keep recommendations conservative.

Classroom: ${cls.title} (Subject: ${cls.subject})
Teacher Session Notes: ${String(teacherNotes || 'None provided').slice(0, 1200)}
Whiteboard Text / Diagrams / Graphs:
${boardEv.typedTexts.length ? boardEv.typedTexts.join('\n') : '(No typed text on board)'}
Solved Equations / AI Board Notes:
${boardEv.aiNotes.length ? boardEv.aiNotes.join('\n') : '(None recorded)'}
Homework Assignments:
${hwRows.length ? hwRows.map((h) => `- ${h.title}: ${h.description}`).join('\n') : '(None yet)'}
Homework Grading Evidence:
${
  subRows.length
    ? subRows
        .map((s) => `- ${s.title}: ${s.marks !== null ? `${s.marks}/${s.max_marks}` : 'ungraded'} (${s.feedback || 'no feedback'})`)
        .join('\n')
    : '(No submissions yet)'
}
Student Anonymous Doubts:
${doubtRows.length ? doubtRows.map((d) => `- [${d.topic_tag}, ${d.upvotes_count} upvotes] ${d.question_text}`).join('\n') : '(None yet)'}
Classroom Chat Questions:
${chatQuestions.length ? chatQuestions.map((q) => `- ${q.text}`).join('\n') : '(None yet)'}
Exam Performance:
${examRows.length ? examRows.map((e) => `- ${e.title} (${e.chapters}): ${e.total_score}/${e.total_marks}`).join('\n') : '(No exams yet)'}

Generate:
1. A grounded post-class report (summary, topicsCovered, importantConcepts, questionsSolved, homeworkRecommendations, suggestedRevisionTopics, learningObjectives, needsExplanation).
2. An ordered 4-to-6 step AI Recommendation Engine plan (nextActivities) for the teacher's next teaching sequence, each with a unique id, step title, rationale grounded in the evidence, and activityType ('revise' | 'explain' | 'visual_example' | 'practice' | 'quiz' | 'review').`;

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          ...(SUPPORTS_THINKING_LEVEL ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              topicsCovered: { type: Type.ARRAY, items: { type: Type.STRING } },
              importantConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
              questionsSolved: { type: Type.ARRAY, items: { type: Type.STRING } },
              homeworkRecommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
              suggestedRevisionTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
              learningObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
              needsExplanation: { type: Type.ARRAY, items: { type: Type.STRING } },
              nextActivities: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    step: { type: Type.STRING },
                    rationale: { type: Type.STRING },
                    activityType: { type: Type.STRING },
                  },
                  required: ['id', 'step', 'rationale', 'activityType'],
                },
              },
            },
            required: [
              'summary',
              'topicsCovered',
              'importantConcepts',
              'questionsSolved',
              'homeworkRecommendations',
              'suggestedRevisionTopics',
              'learningObjectives',
              'needsExplanation',
              'nextActivities',
            ],
          },
        },
      });

      const parsed = safeJsonParse<any>(response.text, {});
      const id = `rep_${crypto.randomBytes(6).toString('hex')}`;
      const now = Date.now();
      const nextActivities = Array.isArray(parsed.nextActivities)
        ? parsed.nextActivities.map((a: any, idx: number) => ({
            id: String(a.id || `act_${idx + 1}`),
            step: String(a.step || ''),
            rationale: String(a.rationale || ''),
            activityType: String(a.activityType || 'revise'),
          }))
        : [];

      db.prepare(
        `INSERT INTO classroom_reports (
          id, classroom_id, institute_id, teacher_uid, summary,
          topics_covered_json, concepts_json, questions_solved_json,
          homework_recommendations_json, revision_topics_json,
          objectives_json, needs_explanation_json, next_activities_json,
          accepted_activities_json, evidence_summary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`
      ).run(
        id,
        cls.id,
        cls.institute_id || user.instituteId || null,
        user.uid,
        String(parsed.summary || 'Classroom report generated from recorded session data.'),
        JSON.stringify(parsed.topicsCovered || []),
        JSON.stringify(parsed.importantConcepts || []),
        JSON.stringify(parsed.questionsSolved || []),
        JSON.stringify(parsed.homeworkRecommendations || []),
        JSON.stringify(parsed.suggestedRevisionTopics || []),
        JSON.stringify(parsed.learningObjectives || []),
        JSON.stringify(parsed.needsExplanation || []),
        JSON.stringify(nextActivities),
        evidenceSummary,
        now
      );

      logAiUsage(user.uid, user.role, 'classroom_brain_report');
      writeAuditLog(user.uid, user.role, user.instituteId, 'generate_classroom_report', 'classroom', cls.id, cls.title);

      return res.status(201).json({
        report: {
          id,
          classroomId: cls.id,
          classTitle: cls.title,
          subject: cls.subject,
          summary: String(parsed.summary || ''),
          topicsCovered: parsed.topicsCovered || [],
          importantConcepts: parsed.importantConcepts || [],
          questionsSolved: parsed.questionsSolved || [],
          homeworkRecommendations: parsed.homeworkRecommendations || [],
          suggestedRevisionTopics: parsed.suggestedRevisionTopics || [],
          learningObjectives: parsed.learningObjectives || [],
          needsExplanation: parsed.needsExplanation || [],
          nextActivities,
          acceptedActivities: [],
          evidenceSummary,
          createdAt: now,
        },
      });
    } catch (err: any) {
      console.error('Classroom Brain report error:', err);
      return res.status(500).json({ error: err?.message || 'Failed to generate Classroom Brain report.' });
    }
  }
);

// Accept or toggle teacher approval of AI Recommendation Engine steps
eduRouter.patch(
  '/brain/reports/:reportId/recommendations',
  requireRole('teacher', 'institute', 'founder'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const reportId = String(req.params.reportId || '');
    const rep: any = db.prepare('SELECT * FROM classroom_reports WHERE id = ?').get(reportId);
    if (!rep) return res.status(404).json({ error: 'Report not found.' });

    const access = assertClassroomAccess(user, rep.classroom_id, true);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const { activityId, accepted } = req.body || {};
    if (!activityId) return res.status(400).json({ error: 'activityId is required.' });

    const current = new Set<string>(safeJsonParse<string[]>(rep.accepted_activities_json, []));
    if (accepted) current.add(String(activityId));
    else current.delete(String(activityId));

    const updated = Array.from(current);
    db.prepare('UPDATE classroom_reports SET accepted_activities_json = ? WHERE id = ?').run(
      JSON.stringify(updated),
      reportId
    );
    return res.json({ acceptedActivities: updated });
  }
);

// =============================================================================
// 2. STUDENT UNDERSTANDING DETECTOR (Evidence-Backed with Confidence Score)
// =============================================================================
function computeStudentUnderstanding(studentUid: string) {
  const student: any = db
    .prepare('SELECT id, name, email, institute_id FROM users WHERE id = ?')
    .get(studentUid);
  if (!student) return null;

  const hwSubs: any[] = db
    .prepare(
      `SELECT s.marks, s.feedback, s.status, s.submitted_at, h.title, h.max_marks, c.subject, c.title as class_title
       FROM homework_submissions s
       JOIN homework h ON h.id = s.homework_id
       JOIN classrooms c ON c.id = h.classroom_id
       WHERE s.student_uid = ? ORDER BY s.submitted_at DESC`
    )
    .all(studentUid);

  const examSubs: any[] = db
    .prepare(
      `SELECT es.total_score, es.objective_score, es.subjective_score, es.teacher_feedback, es.submitted_at,
              e.title, e.subject, e.chapters, e.total_marks
       FROM exam_submissions es
       JOIN exams e ON e.id = es.exam_id
       WHERE es.student_uid = ? ORDER BY es.submitted_at DESC`
    )
    .all(studentUid);

  const arenaSubs: any[] = db
    .prepare(
      `SELECT a.score, a.max_score, a.points, a.submitted_at, g.title, g.subject
       FROM arena_submissions a
       JOIN arena_games g ON g.id = a.game_id
       WHERE a.student_uid = ? ORDER BY a.submitted_at DESC`
    )
    .all(studentUid);

  const attendanceRows: any[] = db
    .prepare('SELECT status, duration_seconds FROM attendance_records WHERE participant_uid = ?')
    .all(studentUid);

  const doubtRows: any[] = db
    .prepare('SELECT topic_tag, question_text, status FROM anonymous_doubts WHERE student_uid = ?')
    .all(studentUid);

  // Build subject-level & topic-level evidence buckets
  type Bucket = {
    name: string;
    totalPct: number;
    count: number;
    sources: string[];
  };
  const bySubject = new Map<string, Bucket>();
  const byTopic = new Map<string, Bucket>();
  const assessmentsUsed: { type: string; title: string; subject: string; scorePct: number; date: number }[] = [];

  const addEvidence = (
    map: Map<string, Bucket>,
    key: string,
    pct: number,
    sourceLabel: string
  ) => {
    const clean = key.trim() || 'General';
    const existing = map.get(clean) || { name: clean, totalPct: 0, count: 0, sources: [] };
    existing.totalPct += pct;
    existing.count += 1;
    if (!existing.sources.includes(sourceLabel)) existing.sources.push(sourceLabel);
    map.set(clean, existing);
  };

  for (const h of hwSubs) {
    if (h.marks !== null && h.max_marks > 0) {
      const pct = Math.round((Number(h.marks) / Number(h.max_marks)) * 100);
      addEvidence(bySubject, h.subject || 'General', pct, `Homework: ${h.title} (${pct}%)`);
      addEvidence(byTopic, h.title, pct, `Homework (${h.marks}/${h.max_marks})`);
      assessmentsUsed.push({
        type: 'Homework',
        title: h.title,
        subject: h.subject || 'General',
        scorePct: pct,
        date: Number(h.submitted_at),
      });
    }
  }

  for (const ex of examSubs) {
    if (ex.total_marks > 0) {
      const pct = Math.round((Number(ex.total_score) / Number(ex.total_marks)) * 100);
      addEvidence(bySubject, ex.subject || 'General', pct, `Exam: ${ex.title} (${pct}%)`);
      const topicName = ex.chapters ? `${ex.subject}: ${ex.chapters}` : ex.title;
      addEvidence(byTopic, topicName, pct, `Exam (${ex.total_score}/${ex.total_marks})`);
      assessmentsUsed.push({
        type: 'Exam',
        title: ex.title,
        subject: ex.subject || 'General',
        scorePct: pct,
        date: Number(ex.submitted_at),
      });
    }
  }

  for (const ar of arenaSubs) {
    if (ar.max_score > 0) {
      const pct = Math.round((Number(ar.score) / Number(ar.max_score)) * 100);
      addEvidence(bySubject, ar.subject || 'General', pct, `Quiz Arena: ${ar.title} (${pct}%)`);
      addEvidence(byTopic, ar.title, pct, `Live Quiz (${ar.score}/${ar.max_score})`);
      assessmentsUsed.push({
        type: 'Live Quiz',
        title: ar.title,
        subject: ar.subject || 'General',
        scorePct: pct,
        date: Number(ar.submitted_at),
      });
    }
  }

  const evidenceCount = assessmentsUsed.length;
  const confidence: 'Insufficient Evidence' | 'Low' | 'Medium' | 'High' =
    evidenceCount === 0
      ? 'Insufficient Evidence'
      : evidenceCount <= 2
        ? 'Low'
        : evidenceCount <= 5
          ? 'Medium'
          : 'High';

  const subjectScores = Array.from(bySubject.values()).map((b) => ({
    subject: b.name,
    averagePct: Math.round(b.totalPct / b.count),
    assessmentCount: b.count,
    sources: b.sources,
  }));

  const topicScores = Array.from(byTopic.values()).map((b) => ({
    topic: b.name,
    averagePct: Math.round(b.totalPct / b.count),
    assessmentCount: b.count,
    sources: b.sources,
  }));

  const topicsUnderstood = topicScores.filter((t) => t.averagePct >= 75);
  const topicsRequiringImprovement = topicScores.filter((t) => t.averagePct < 75);
  const strongSubjects = subjectScores.filter((s) => s.averagePct >= 75);
  const weakSubjects = subjectScores.filter((s) => s.averagePct < 75);

  const presentCount = attendanceRows.filter((a) => a.status === 'present' || a.status === 'late').length;
  const participationRate =
    attendanceRows.length > 0 ? Math.round((presentCount / attendanceRows.length) * 100) : null;

  const recommendedPractice: string[] = [];
  if (evidenceCount === 0) {
    recommendedPractice.push(
      'Complete at least one graded homework, Live Arena quiz, or exam so Deskboard has evidence to measure topic mastery.'
    );
  } else {
    for (const w of topicsRequiringImprovement.slice(0, 4)) {
      recommendedPractice.push(
        `Revise "${w.topic}" (currently ${w.averagePct}% across ${w.assessmentCount} assessment${w.assessmentCount === 1 ? '' : 's'}) using Personal AI Tutor step-by-step practice.`
      );
    }
    if (recommendedPractice.length === 0) {
      recommendedPractice.push(
        'Strong performance across all assessed topics. Try Advanced difficulty worksheets or Live Learning Arena challenges.'
      );
    }
  }

  // Add open student doubts as explicit signals (not disguised as grades)
  const openDoubtTopics = Array.from(
    new Set(doubtRows.filter((d) => d.status === 'open').map((d) => d.topic_tag))
  );

  return {
    student: { id: student.id, name: student.name, email: student.email },
    confidence,
    evidenceCount,
    evidenceExplanation:
      evidenceCount === 0
        ? 'No graded homework, quiz, or exam assessments exist yet for this student. Deskboard does not guess understanding without assessment evidence.'
        : `Computed from ${hwSubs.filter((h) => h.marks !== null).length} graded homework(s), ${examSubs.length} exam(s), ${arenaSubs.length} live quiz(zes), and ${attendanceRows.length} attendance record(s).`,
    participationRate,
    overallAveragePct:
      evidenceCount > 0
        ? Math.round(assessmentsUsed.reduce((acc, a) => acc + a.scorePct, 0) / evidenceCount)
        : null,
    topicsUnderstood,
    topicsRequiringImprovement,
    strongSubjects,
    weakSubjects,
    openDoubtTopics,
    recommendedPractice,
    assessmentsUsed: assessmentsUsed.slice(0, 20),
  };
}

eduRouter.get('/understanding/me', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const targetUid = user.role === 'parent' ? user.studentUid : user.uid;
  if (!targetUid) return res.status(400).json({ error: 'No student linked to this account.' });
  const report = computeStudentUnderstanding(targetUid);
  if (!report) return res.status(404).json({ error: 'Student not found.' });
  return res.json({ report });
});

eduRouter.get(
  '/understanding/classroom/:classroomId',
  requireRole('teacher', 'institute', 'founder'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const classroomId = String(req.params.classroomId || '');
    const access = assertClassroomAccess(user, classroomId, true);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const enrolled: any[] = db
      .prepare(
        `SELECT u.id, u.name, u.email FROM classroom_enrollments e
         JOIN users u ON u.id = e.student_uid
         WHERE e.classroom_id = ? ORDER BY u.name ASC`
      )
      .all(classroomId);

    const studentReports = enrolled
      .map((s) => computeStudentUnderstanding(s.id))
      .filter(Boolean) as NonNullable<ReturnType<typeof computeStudentUnderstanding>>[];

    const withEvidence = studentReports.filter((r) => r.evidenceCount > 0);
    const weakTopicCounter = new Map<string, number>();
    for (const r of withEvidence) {
      for (const t of r.topicsRequiringImprovement) {
        weakTopicCounter.set(t.topic, (weakTopicCounter.get(t.topic) || 0) + 1);
      }
    }

    const classroomWeakTopics = Array.from(weakTopicCounter.entries())
      .map(([topic, strugglingStudents]) => ({ topic, strugglingStudents }))
      .sort((a, b) => b.strugglingStudents - a.strugglingStudents);

    return res.json({
      classroomId,
      classTitle: access.classroom.title,
      totalStudents: studentReports.length,
      assessedStudents: withEvidence.length,
      classroomWeakTopics,
      studentReports,
    });
  }
);

// =============================================================================
// 3. TIME MACHINE WHITEBOARD — RECORDED EVENTS, BOOKMARKS, SEARCH & RESTORE
// =============================================================================
eduRouter.get('/classrooms/:classroomId/timeline', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const classroomId = String(req.params.classroomId || '');
  const access = assertClassroomAccess(user, classroomId, false);
  if (!access.ok) return res.status(access.status).json({ error: access.error });

  const q = String(req.query.q || '').trim().toLowerCase();
  const rows: any[] = db
    .prepare(
      `SELECT * FROM board_timeline_events WHERE classroom_id = ? ORDER BY created_at ASC LIMIT 1200`
    )
    .all(classroomId);

  const baseTs = rows.length > 0 ? Number(rows[0].created_at) : Date.now();
  let events = rows.map((r, index) => ({
    id: r.id,
    index,
    actorUid: r.actor_uid,
    actorName: r.actor_name,
    eventType: r.event_type,
    pageIndex: Number(r.page_index || 0),
    label: r.label,
    payload: safeJsonParse<any>(r.payload_json, {}),
    createdAt: Number(r.created_at),
    offsetSeconds: Math.max(0, Math.round((Number(r.created_at) - baseTs) / 1000)),
  }));

  if (q) {
    events = events.filter(
      (ev) =>
        ev.label.toLowerCase().includes(q) ||
        ev.eventType.toLowerCase().includes(q) ||
        ev.actorName.toLowerCase().includes(q) ||
        JSON.stringify(ev.payload).toLowerCase().includes(q)
    );
  }

  return res.json({ events, totalEvents: rows.length });
});

eduRouter.post(
  '/classrooms/:classroomId/timeline/bookmark',
  requireRole('teacher', 'institute', 'founder'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const classroomId = String(req.params.classroomId || '');
    const access = assertClassroomAccess(user, classroomId, true);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const label = String(req.body?.label || 'Key Lesson Moment').trim().slice(0, 140);
    const pageIndex = Number(req.body?.pageIndex || 0);
    recordTimelineEvent(classroomId, user.uid, user.name, 'bookmark', pageIndex, label, {
      note: label,
    });
    return res.status(201).json({ ok: true });
  }
);

eduRouter.post(
  '/classrooms/:classroomId/timeline/restore',
  requireRole('teacher', 'institute', 'founder'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const classroomId = String(req.params.classroomId || '');
    const access = assertClassroomAccess(user, classroomId, true);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const { pages, surface, customBgColor, activePageIndex = 0 } = req.body || {};
    if (!Array.isArray(pages) || pages.length === 0) {
      return res.status(400).json({ error: 'Valid board pages required to restore state.' });
    }

    db.prepare(
      `INSERT INTO board_states (classroom_id, pages_json, active_page_index, surface, custom_bg_color, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(classroom_id) DO UPDATE SET
         pages_json = excluded.pages_json,
         active_page_index = excluded.active_page_index,
         surface = excluded.surface,
         custom_bg_color = excluded.custom_bg_color,
         updated_at = excluded.updated_at`
    ).run(
      classroomId,
      JSON.stringify(pages),
      Number(activePageIndex || 0),
      String(surface || 'whiteboard'),
      String(customBgColor || '#FFFFFF'),
      Date.now()
    );

    recordTimelineEvent(
      classroomId,
      user.uid,
      user.name,
      'restore',
      Number(activePageIndex || 0),
      'Restored board state from Time Machine',
      { pagesCount: pages.length }
    );
    writeAuditLog(user.uid, user.role, user.instituteId, 'time_machine_restore', 'classroom', classroomId);

    return res.json({ ok: true });
  }
);

// =============================================================================
// 4. PERSONAL AI TUTOR (Scoped Strictly to Student's Own Authorized Data)
// =============================================================================
eduRouter.get('/tutor/history', requireRole('student'), (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const rows: any[] = db
    .prepare(
      'SELECT * FROM student_tutor_messages WHERE student_uid = ? ORDER BY created_at ASC LIMIT 80'
    )
    .all(uid);
  return res.json({
    messages: rows.map((r) => ({
      id: r.id,
      role: r.role,
      mode: r.mode,
      language: r.language,
      content: r.content,
      classroomId: r.classroom_id || null,
      createdAt: Number(r.created_at),
    })),
  });
});

eduRouter.delete('/tutor/history', requireRole('student'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM student_tutor_messages WHERE student_uid = ?').run(req.authUser!.uid);
  return res.json({ ok: true });
});

eduRouter.post('/tutor/chat', requireRole('student'), aiLimiter, async (req: AuthedRequest, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
    }
    const user = req.authUser!;
    const quota = checkAiQuota(user);
    if (!quota.allowed) {
      return res.status(429).json({ error: `Daily AI limit (${quota.limit}) reached.` });
    }

    const {
      message,
      mode = 'explain_simply',
      language = 'English',
      hintFirst = true,
      classroomId = null,
    } = req.body || {};

    const cleanMsg = String(message || '').trim().slice(0, 1500);
    if (!cleanMsg) return res.status(400).json({ error: 'Please enter a question or topic.' });

    // Gather ONLY THIS STUDENT's authorized academic data
    const enrolledClasses = getAuthorizedClassrooms(user);
    const classIds = enrolledClasses.map((c) => c.id);

    let publishedNotesCtx = '';
    if (classIds.length > 0) {
      const ph = classIds.map(() => '?').join(',');
      const notes: any[] = db
        .prepare(
          `SELECT title, summary, revision_notes FROM lesson_notes
           WHERE classroom_id IN (${ph}) AND status = 'published'
           ORDER BY updated_at DESC LIMIT 4`
        )
        .all(...classIds);
      publishedNotesCtx = notes
        .map((n) => `- ${n.title}: ${n.summary} ${n.revision_notes ? `(${n.revision_notes.slice(0, 200)})` : ''}`)
        .join('\n');
    }

    const hwMistakes: any[] = db
      .prepare(
        `SELECT h.title, s.marks, h.max_marks, s.feedback, s.answer_text
         FROM homework_submissions s JOIN homework h ON h.id = s.homework_id
         WHERE s.student_uid = ? ORDER BY s.submitted_at DESC LIMIT 5`
      )
      .all(user.uid);

    const recentChat: any[] = db
      .prepare(
        'SELECT role, content FROM student_tutor_messages WHERE student_uid = ? ORDER BY created_at DESC LIMIT 6'
      )
      .all(user.uid)
      .reverse();

    const modeInstructions: Record<string, string> = {
      explain_simply: 'Explain the concept in very clear, friendly, simple language suited to the student.',
      examples: 'Explain using 2-3 relatable real-world examples and worked examples.',
      step_by_step: 'Teach step by step, checking understanding after each small step.',
      quiz: 'Create a short 4-question interactive practice quiz (without giving away the answers immediately — put a brief hint instead).',
      test_me: 'Ask one targeted diagnostic question first to test the student’s knowledge and wait for their answer.',
      explain_mistake:
        'Look closely at the student’s recent homework/exam feedback and their question to kindly explain where the misconception happened and how to fix it.',
    };

    const studentNow = Date.now();
    const sMsgId = `tut_${crypto.randomBytes(6).toString('hex')}`;
    db.prepare(
      `INSERT INTO student_tutor_messages (id, student_uid, classroom_id, role, mode, language, content, created_at)
       VALUES (?, ?, ?, 'student', ?, ?, ?, ?)`
    ).run(sMsgId, user.uid, classroomId || null, String(mode), String(language), cleanMsg, studentNow);

    const prompt = `Student Name: ${user.name}
Requested Language: ${language}
Teaching Mode: ${mode} — ${modeInstructions[String(mode)] || modeInstructions.explain_simply}
Socratic Hint-First Mode: ${hintFirst ? 'ENABLED — give guiding hints and reasoning prompts before revealing final answers unless the student explicitly asks for the full worked solution.' : 'DISABLED — provide full step-by-step worked explanation directly.'}

Authorized Enrolled Classrooms / Syllabus:
${enrolledClasses.length ? enrolledClasses.map((c) => `- ${c.title} (${c.subject})`).join('\n') : '(No classrooms enrolled yet)'}

Published Classroom Lesson Notes:
${publishedNotesCtx || '(No published notes yet)'}

Student's Recent Homework & Feedback:
${
  hwMistakes.length
    ? hwMistakes
        .map(
          (m) =>
            `- ${m.title}: ${m.marks !== null ? `${m.marks}/${m.max_marks}` : 'pending'} | Feedback: ${m.feedback || 'none'}`
        )
        .join('\n')
    : '(No graded homework yet)'
}

Recent Conversation:
${recentChat.map((m) => `${m.role === 'student' ? 'Student' : 'Tutor'}: ${m.content}`).join('\n')}

Student's New Message:
${cleanMsg}`;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        ...(SUPPORTS_THINKING_LEVEL ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        systemInstruction: `You are Deskboard Personal AI Tutor. Respond strictly in ${language}. Be encouraging, clear, accurate, and age-appropriate. Never invent grades or fake syllabus items not in the student's context. Always end with a short suggested next revision step.`,
      },
    });

    const replyText = (response.text ?? 'I am ready to help you learn. Could you share a bit more detail?').trim();
    const tutorNow = Date.now();
    const tMsgId = `tut_${crypto.randomBytes(6).toString('hex')}`;
    db.prepare(
      `INSERT INTO student_tutor_messages (id, student_uid, classroom_id, role, mode, language, content, created_at)
       VALUES (?, ?, ?, 'tutor', ?, ?, ?, ?)`
    ).run(tMsgId, user.uid, classroomId || null, String(mode), String(language), replyText, tutorNow);

    logAiUsage(user.uid, user.role, 'personal_ai_tutor');
    return res.json({
      studentMessage: { id: sMsgId, role: 'student', mode, language, content: cleanMsg, createdAt: studentNow },
      tutorMessage: { id: tMsgId, role: 'tutor', mode, language, content: replyText, createdAt: tutorNow },
    });
  } catch (err: any) {
    console.error('Personal AI Tutor error:', err);
    return res.status(500).json({ error: err?.message || 'Personal AI Tutor failed.' });
  }
});

// =============================================================================
// 5. ANONYMOUS DOUBT BOX (Privacy-Preserving, AI Grouping & Teacher Approval)
// =============================================================================
eduRouter.get('/doubts', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const classroomId = req.query.classroomId ? String(req.query.classroomId) : '';
  const authorized = getAuthorizedClassrooms(user);
  const allowedIds = classroomId
    ? authorized.filter((c) => c.id === classroomId).map((c) => c.id)
    : authorized.map((c) => c.id);

  if (allowedIds.length === 0) return res.json({ doubts: [] });

  const ph = allowedIds.map(() => '?').join(',');
  const rows: any[] = db
    .prepare(
      `SELECT d.*, c.title as class_title, c.subject
       FROM anonymous_doubts d JOIN classrooms c ON c.id = d.classroom_id
       WHERE d.classroom_id IN (${ph})
       ORDER BY d.is_saved DESC, d.status ASC, d.upvotes_count DESC, d.created_at DESC LIMIT 200`
    )
    .all(...allowedIds);

  const myUpvotes = new Set<string>(
    (
      db
        .prepare('SELECT doubt_id FROM doubt_upvotes WHERE user_uid = ?')
        .all(user.uid) as any[]
    ).map((r) => r.doubt_id)
  );

  // Privacy: student_uid is NEVER returned to any peer or teacher — doubts stay genuinely anonymous!
  return res.json({
    doubts: rows.map((r) => ({
      id: r.id,
      classroomId: r.classroom_id,
      classTitle: r.class_title,
      subject: r.subject,
      questionText: r.question_text,
      topicTag: r.topic_tag,
      clusterLabel: r.cluster_label || '',
      aiSuggestedAnswer: user.role === 'student' ? '' : r.ai_suggested_answer || '',
      approvedAnswer: r.approved_answer || '',
      status: r.status,
      isSaved: Boolean(r.is_saved),
      upvotesCount: Number(r.upvotes_count || 0),
      hasUpvoted: myUpvotes.has(r.id),
      isMine: r.student_uid === user.uid,
      createdAt: Number(r.created_at),
    })),
  });
});

eduRouter.post('/doubts', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const { classroomId, questionText, topicTag = 'General' } = req.body || {};
  const cleanQ = String(questionText || '').trim().slice(0, 1000);
  if (!classroomId || !cleanQ) {
    return res.status(400).json({ error: 'Classroom and question are required.' });
  }

  const access = assertClassroomAccess(user, String(classroomId), false);
  if (!access.ok) return res.status(access.status).json({ error: access.error });

  const id = `dbt_${crypto.randomBytes(6).toString('hex')}`;
  const now = Date.now();
  db.prepare(
    `INSERT INTO anonymous_doubts (
      id, classroom_id, institute_id, student_uid, question_text, topic_tag,
      status, is_saved, upvotes_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'open', 0, 1, ?, ?)`
  ).run(
    id,
    access.classroom.id,
    access.classroom.institute_id || user.instituteId || null,
    user.uid,
    cleanQ,
    String(topicTag || 'General').trim().slice(0, 60),
    now,
    now
  );

  db.prepare('INSERT OR IGNORE INTO doubt_upvotes (doubt_id, user_uid, created_at) VALUES (?, ?, ?)').run(
    id,
    user.uid,
    now
  );

  // Notify classroom teacher without revealing student's identity
  if (access.classroom.owner_uid !== user.uid) {
    createNotification(
      access.classroom.owner_uid,
      'New Anonymous Student Doubt',
      `A student submitted a question in ${access.classroom.title}: "${cleanQ.slice(0, 110)}"`,
      'chat'
    );
  }

  return res.status(201).json({ id, ok: true });
});

eduRouter.post('/doubts/:id/upvote', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const id = String(req.params.id || '');
  const doubt: any = db.prepare('SELECT * FROM anonymous_doubts WHERE id = ?').get(id);
  if (!doubt) return res.status(404).json({ error: 'Doubt not found.' });

  const access = assertClassroomAccess(user, doubt.classroom_id, false);
  if (!access.ok) return res.status(access.status).json({ error: access.error });

  const existing = db
    .prepare('SELECT 1 FROM doubt_upvotes WHERE doubt_id = ? AND user_uid = ?')
    .get(id, user.uid);
  if (existing) {
    db.prepare('DELETE FROM doubt_upvotes WHERE doubt_id = ? AND user_uid = ?').run(id, user.uid);
  } else {
    db.prepare('INSERT INTO doubt_upvotes (doubt_id, user_uid, created_at) VALUES (?, ?, ?)').run(
      id,
      user.uid,
      Date.now()
    );
  }
  const cnt = (db.prepare('SELECT COUNT(*) as c FROM doubt_upvotes WHERE doubt_id = ?').get(id) as any)?.c || 0;
  db.prepare('UPDATE anonymous_doubts SET upvotes_count = ?, updated_at = ? WHERE id = ?').run(cnt, Date.now(), id);
  return res.json({ upvotesCount: cnt, hasUpvoted: !existing });
});

eduRouter.post(
  '/doubts/ai-cluster',
  requireRole('teacher', 'institute', 'founder'),
  aiLimiter,
  async (req: AuthedRequest, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const user = req.authUser!;
      const { classroomId } = req.body || {};
      if (!classroomId) return res.status(400).json({ error: 'classroomId is required.' });

      const access = assertClassroomAccess(user, String(classroomId), true);
      if (!access.ok) return res.status(access.status).json({ error: access.error });

      const openDoubts: any[] = db
        .prepare("SELECT id, question_text, topic_tag FROM anonymous_doubts WHERE classroom_id = ? AND status = 'open' LIMIT 30")
        .all(classroomId);

      if (openDoubts.length === 0) {
        return res.status(400).json({ error: 'No open doubts in this classroom to analyze.' });
      }

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Classroom: ${access.classroom.title} (${access.classroom.subject}).
Group these anonymous student doubts into clean topic cluster labels and draft a clear, accurate teacher-reviewable suggested answer for each doubt ID:
${openDoubts.map((d) => `ID: ${d.id} | Topic: ${d.topic_tag} | Question: ${d.question_text}`).join('\n')}`,
        config: {
          ...(SUPPORTS_THINKING_LEVEL ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    clusterLabel: { type: Type.STRING },
                    suggestedAnswer: { type: Type.STRING },
                  },
                  required: ['id', 'clusterLabel', 'suggestedAnswer'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const parsed = safeJsonParse<any>(response.text, { items: [] });
      const stmt = db.prepare(
        'UPDATE anonymous_doubts SET cluster_label = ?, ai_suggested_answer = ?, updated_at = ? WHERE id = ? AND classroom_id = ?'
      );
      const now = Date.now();
      for (const item of parsed.items || []) {
        stmt.run(
          String(item.clusterLabel || '').slice(0, 80),
          String(item.suggestedAnswer || '').slice(0, 2000),
          now,
          String(item.id),
          classroomId
        );
      }

      logAiUsage(user.uid, user.role, 'doubt_box_ai_cluster');
      return res.json({ updatedCount: (parsed.items || []).length });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'AI doubt grouping failed.' });
    }
  }
);

eduRouter.patch(
  '/doubts/:id',
  requireRole('teacher', 'institute', 'founder'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const id = String(req.params.id || '');
    const doubt: any = db.prepare('SELECT * FROM anonymous_doubts WHERE id = ?').get(id);
    if (!doubt) return res.status(404).json({ error: 'Doubt not found.' });

    const access = assertClassroomAccess(user, doubt.classroom_id, true);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const { approvedAnswer, status, isSaved } = req.body || {};
    const nextAnswer =
      approvedAnswer !== undefined ? String(approvedAnswer).slice(0, 3000) : doubt.approved_answer;
    const nextStatus = status === 'resolved' || status === 'open' ? status : doubt.status;
    const nextSaved = isSaved !== undefined ? (isSaved ? 1 : 0) : doubt.is_saved;

    db.prepare(
      'UPDATE anonymous_doubts SET approved_answer = ?, status = ?, is_saved = ?, updated_at = ? WHERE id = ?'
    ).run(nextAnswer, nextStatus, nextSaved, Date.now(), id);

    return res.json({ ok: true });
  }
);

// =============================================================================
// 6. AI PERSONALIZED WORKSHEET GENERATOR (Differentiated Versions + Homework Assign)
// =============================================================================
eduRouter.get('/worksheets', requireRole('teacher', 'institute', 'founder'), (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const rows: any[] =
    user.role === 'founder'
      ? db.prepare('SELECT * FROM ai_worksheets ORDER BY created_at DESC LIMIT 60').all()
      : user.instituteId
        ? db
            .prepare(
              'SELECT * FROM ai_worksheets WHERE teacher_uid = ? OR institute_id = ? ORDER BY created_at DESC LIMIT 60'
            )
            .all(user.uid, user.instituteId)
        : db
            .prepare('SELECT * FROM ai_worksheets WHERE teacher_uid = ? ORDER BY created_at DESC LIMIT 60')
            .all(user.uid);

  return res.json({
    worksheets: rows.map((w) => ({
      id: w.id,
      classroomId: w.classroom_id || null,
      title: w.title,
      subject: w.subject,
      classLevel: w.class_level,
      chapter: w.chapter,
      topic: w.topic,
      difficulty: w.difficulty,
      totalMarks: Number(w.total_marks),
      questions: safeJsonParse<any[]>(w.questions_json, []),
      answerKey: safeJsonParse<any[]>(w.answer_key_json, []),
      versions: safeJsonParse<any>(w.versions_json, {}),
      assignedHomeworkId: w.assigned_homework_id || '',
      createdAt: Number(w.created_at),
    })),
  });
});

eduRouter.post(
  '/worksheets/generate',
  requireRole('teacher', 'institute', 'founder'),
  aiLimiter,
  async (req: AuthedRequest, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const user = req.authUser!;
      const quota = checkAiQuota(user);
      if (!quota.allowed) return res.status(429).json({ error: `Daily AI limit (${quota.limit}) reached.` });

      const {
        classroomId = null,
        subject = 'Mathematics',
        classLevel = 'Grade 10',
        chapter = '',
        topic = '',
        difficulty = 'Medium',
        questionCount = 8,
        questionTypes = ['MCQ', 'Short Answer', 'Mathematical Problem'],
        totalMarks = 40,
        generateDifferentiated = true,
      } = req.body || {};

      if (!topic && !chapter) {
        return res.status(400).json({ error: 'Please specify a chapter or topic.' });
      }
      if (classroomId) {
        const access = assertClassroomAccess(user, String(classroomId), true);
        if (!access.ok) return res.status(access.status).json({ error: access.error });
      }

      const count = Math.min(20, Math.max(3, Number(questionCount || 8)));
      const marks = Math.min(200, Math.max(5, Number(totalMarks || 40)));
      const typesList = Array.isArray(questionTypes) && questionTypes.length ? questionTypes.join(', ') : 'Mixed';

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Generate a structured academic worksheet:
Subject: ${subject}
Class/Grade: ${classLevel}
Chapter: ${chapter || topic}
Topic: ${topic || chapter}
Primary Difficulty: ${difficulty}
Number of Questions: ${count}
Question Types to include: ${typesList} (supported: MCQ, Fill in the Blanks, True/False, Short Answer, Long Answer, Mathematical Problem)
Total Marks: ${marks} (marks across questions must sum to ${marks})
${
  generateDifferentiated
    ? 'Also provide 3 concise differentiated bonus question sets: easyPractice (3 foundational questions) and advancedChallenge (3 higher-order questions) for differentiated student groups.'
    : ''
}
Keep answer keys and explanations separate in answerKey.`,
        config: {
          ...(SUPPORTS_THINKING_LEVEL ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    num: { type: Type.INTEGER },
                    type: { type: Type.STRING },
                    difficulty: { type: Type.STRING },
                    marks: { type: Type.INTEGER },
                    prompt: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['num', 'type', 'difficulty', 'marks', 'prompt'],
                },
              },
              answerKey: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    num: { type: Type.INTEGER },
                    answer: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                  },
                  required: ['num', 'answer', 'explanation'],
                },
              },
              easyPractice: { type: Type.ARRAY, items: { type: Type.STRING } },
              advancedChallenge: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['title', 'questions', 'answerKey'],
          },
        },
      });

      const parsed = safeJsonParse<any>(response.text, {});
      const id = `wks_${crypto.randomBytes(6).toString('hex')}`;
      const now = Date.now();
      const versions = {
        easyPractice: Array.isArray(parsed.easyPractice) ? parsed.easyPractice : [],
        advancedChallenge: Array.isArray(parsed.advancedChallenge) ? parsed.advancedChallenge : [],
      };

      db.prepare(
        `INSERT INTO ai_worksheets (
          id, classroom_id, institute_id, teacher_uid, title, subject, class_level, chapter, topic,
          difficulty, total_marks, questions_json, answer_key_json, versions_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        classroomId || null,
        user.instituteId || null,
        user.uid,
        String(parsed.title || `${subject} — ${topic || chapter} Worksheet`),
        String(subject),
        String(classLevel),
        String(chapter),
        String(topic),
        String(difficulty),
        marks,
        JSON.stringify(parsed.questions || []),
        JSON.stringify(parsed.answerKey || []),
        JSON.stringify(versions),
        now
      );

      logAiUsage(user.uid, user.role, 'generate_worksheet');
      return res.status(201).json({
        worksheet: {
          id,
          classroomId,
          title: String(parsed.title || `${subject} — ${topic || chapter} Worksheet`),
          subject,
          classLevel,
          chapter,
          topic,
          difficulty,
          totalMarks: marks,
          questions: parsed.questions || [],
          answerKey: parsed.answerKey || [],
          versions,
          assignedHomeworkId: '',
          createdAt: now,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Worksheet generation failed.' });
    }
  }
);

eduRouter.post(
  '/worksheets/:id/assign',
  requireRole('teacher', 'institute', 'founder'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const id = String(req.params.id || '');
    const wks: any = db.prepare('SELECT * FROM ai_worksheets WHERE id = ?').get(id);
    if (!wks) return res.status(404).json({ error: 'Worksheet not found.' });

    const classroomId = String(req.body?.classroomId || wks.classroom_id || '');
    if (!classroomId) return res.status(400).json({ error: 'Select a target classroom.' });

    const access = assertClassroomAccess(user, classroomId, true);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const dueDays = Math.max(1, Math.min(60, Number(req.body?.dueDays || 3)));
    const dueDate = Date.now() + dueDays * 24 * 60 * 60 * 1000;
    const variant = String(req.body?.variant || 'standard');
    const questions = safeJsonParse<any[]>(wks.questions_json, []);
    const versions = safeJsonParse<any>(wks.versions_json, {});

    let formattedQuestions: string[] = questions.map(
      (q) =>
        `[${q.type} · ${q.marks}m] ${q.prompt}${
          Array.isArray(q.options) && q.options.length ? ` (Options: ${q.options.join(' | ')})` : ''
        }`
    );
    if (variant === 'easy' && Array.isArray(versions.easyPractice) && versions.easyPractice.length) {
      formattedQuestions = versions.easyPractice;
    } else if (
      variant === 'advanced' &&
      Array.isArray(versions.advancedChallenge) &&
      versions.advancedChallenge.length
    ) {
      formattedQuestions = versions.advancedChallenge;
    }

    const hwId = `hw_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    db.prepare(
      `INSERT INTO homework (
        id, classroom_id, teacher_uid, teacher_name, title, description, questions_json,
        due_date, max_marks, source, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ai_generated', 'published', ?)`
    ).run(
      hwId,
      classroomId,
      user.uid,
      user.name,
      `${wks.title}${variant !== 'standard' ? ` (${variant.toUpperCase()} Edition)` : ''}`,
      `${wks.subject} · ${wks.class_level} · ${wks.chapter || wks.topic}`,
      JSON.stringify(formattedQuestions),
      dueDate,
      Number(wks.total_marks || 50),
      now
    );

    db.prepare('UPDATE ai_worksheets SET assigned_homework_id = ? WHERE id = ?').run(hwId, id);

    // Notify enrolled students
    const enrolled: any[] = db
      .prepare('SELECT student_uid FROM classroom_enrollments WHERE classroom_id = ?')
      .all(classroomId);
    for (const e of enrolled) {
      createNotification(
        e.student_uid,
        'New Worksheet Assigned',
        `${wks.title} has been assigned in ${access.classroom.title}.`,
        'homework'
      );
    }

    return res.status(201).json({ homeworkId: hwId, ok: true });
  }
);

// =============================================================================
// 7. CLASS-TO-NOTES CONVERTER (Requires Recording Consent + Editable Before Publish)
// =============================================================================
eduRouter.get('/notes', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const authorized = getAuthorizedClassrooms(user);
  const ids = authorized.map((c) => c.id);
  if (ids.length === 0) return res.json({ notes: [] });

  const ph = ids.map(() => '?').join(',');
  const onlyPublished = user.role === 'student' || user.role === 'parent';
  const rows: any[] = db
    .prepare(
      `SELECT n.*, c.title as class_title, c.subject
       FROM lesson_notes n JOIN classrooms c ON c.id = n.classroom_id
       WHERE n.classroom_id IN (${ph}) ${onlyPublished ? "AND n.status = 'published'" : ''}
       ORDER BY n.updated_at DESC LIMIT 80`
    )
    .all(...ids);

  return res.json({
    notes: rows.map((r) => ({
      id: r.id,
      classroomId: r.classroom_id,
      classTitle: r.class_title,
      subject: r.subject,
      title: r.title,
      summary: r.summary,
      importantPoints: safeJsonParse<string[]>(r.important_points_json, []),
      definitions: safeJsonParse<{ term: string; definition: string }[]>(r.definitions_json, []),
      examples: safeJsonParse<string[]>(r.examples_json, []),
      qa: safeJsonParse<{ q: string; a: string }[]>(r.qa_json, []),
      revisionNotes: r.revision_notes,
      timestamps: safeJsonParse<{ timeLabel: string; topic: string }[]>(r.timestamps_json, []),
      quiz: safeJsonParse<{ question: string; answer: string }[]>(r.quiz_json, []),
      recordingConsent: Boolean(r.recording_consent),
      status: r.status,
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
    })),
  });
});

eduRouter.post(
  '/notes/generate',
  requireRole('teacher', 'institute', 'founder'),
  aiLimiter,
  async (req: AuthedRequest, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const user = req.authUser!;
      const { classroomId, transcript = '', recordingConsent = false } = req.body || {};
      if (!classroomId) return res.status(400).json({ error: 'classroomId is required.' });
      if (!recordingConsent) {
        return res.status(400).json({
          error: 'Please confirm classroom recording/transcription consent before converting a session into notes.',
        });
      }

      const access = assertClassroomAccess(user, String(classroomId), true);
      if (!access.ok) return res.status(access.status).json({ error: access.error });

      const boardEv = extractBoardEvidence(access.classroom.id);
      if (
        boardEv.typedTexts.length === 0 &&
        boardEv.aiNotes.length === 0 &&
        String(transcript || '').trim().length === 0
      ) {
        return res.status(400).json({
          error:
            'No board text or lesson transcript available yet. Write on the whiteboard or paste session notes/transcript first.',
        });
      }

      // Record explicit consent
      db.prepare(
        `INSERT INTO recording_consents (id, classroom_id, user_id, user_name, role, consented, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`
      ).run(
        `cns_${crypto.randomBytes(6).toString('hex')}`,
        access.classroom.id,
        user.uid,
        user.name,
        user.role,
        Date.now()
      );

      const timelineCtx = boardEv.timelineHighlights
        .map((t) => `[${Math.floor(t.timeOffsetSec / 60)}:${String(t.timeOffsetSec % 60).padStart(2, '0')}] ${t.label}`)
        .join('\n');

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Convert this actual classroom session into structured student-ready lesson notes. Do NOT invent concepts outside the session evidence.
Classroom: ${access.classroom.title} (${access.classroom.subject})
Board Content:
${boardEv.typedTexts.join('\n')}
Solved Board Notes:
${boardEv.aiNotes.join('\n')}
Timeline Moments:
${timelineCtx || '0:00 Session Start'}
Session Transcript / Teacher Notes:
${String(transcript || '').slice(0, 4000)}`,
        config: {
          ...(SUPPORTS_THINKING_LEVEL ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              importantPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
              definitions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: { term: { type: Type.STRING }, definition: { type: Type.STRING } },
                  required: ['term', 'definition'],
                },
              },
              examples: { type: Type.ARRAY, items: { type: Type.STRING } },
              qa: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: { q: { type: Type.STRING }, a: { type: Type.STRING } },
                  required: ['q', 'a'],
                },
              },
              revisionNotes: { type: Type.STRING },
              timestamps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: { timeLabel: { type: Type.STRING }, topic: { type: Type.STRING } },
                  required: ['timeLabel', 'topic'],
                },
              },
              quiz: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: { question: { type: Type.STRING }, answer: { type: Type.STRING } },
                  required: ['question', 'answer'],
                },
              },
            },
            required: [
              'title',
              'summary',
              'importantPoints',
              'definitions',
              'examples',
              'qa',
              'revisionNotes',
              'timestamps',
              'quiz',
            ],
          },
        },
      });

      const parsed = safeJsonParse<any>(response.text, {});
      const id = `nts_${crypto.randomBytes(6).toString('hex')}`;
      const now = Date.now();
      db.prepare(
        `INSERT INTO lesson_notes (
          id, classroom_id, institute_id, teacher_uid, title, summary,
          important_points_json, definitions_json, examples_json, qa_json,
          revision_notes, timestamps_json, quiz_json, recording_consent, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'draft', ?, ?)`
      ).run(
        id,
        access.classroom.id,
        access.classroom.institute_id || user.instituteId || null,
        user.uid,
        String(parsed.title || `${access.classroom.title} — Lesson Notes`),
        String(parsed.summary || ''),
        JSON.stringify(parsed.importantPoints || []),
        JSON.stringify(parsed.definitions || []),
        JSON.stringify(parsed.examples || []),
        JSON.stringify(parsed.qa || []),
        String(parsed.revisionNotes || ''),
        JSON.stringify(parsed.timestamps || []),
        JSON.stringify(parsed.quiz || []),
        now,
        now
      );

      logAiUsage(user.uid, user.role, 'class_to_notes');
      writeAuditLog(user.uid, user.role, user.instituteId, 'generate_lesson_notes', 'classroom', access.classroom.id);

      return res.status(201).json({
        note: {
          id,
          classroomId: access.classroom.id,
          classTitle: access.classroom.title,
          subject: access.classroom.subject,
          title: String(parsed.title || `${access.classroom.title} — Lesson Notes`),
          summary: String(parsed.summary || ''),
          importantPoints: parsed.importantPoints || [],
          definitions: parsed.definitions || [],
          examples: parsed.examples || [],
          qa: parsed.qa || [],
          revisionNotes: String(parsed.revisionNotes || ''),
          timestamps: parsed.timestamps || [],
          quiz: parsed.quiz || [],
          recordingConsent: true,
          status: 'draft',
          createdAt: now,
          updatedAt: now,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Lesson-to-notes conversion failed.' });
    }
  }
);

eduRouter.patch(
  '/notes/:id',
  requireRole('teacher', 'institute', 'founder'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const id = String(req.params.id || '');
    const note: any = db.prepare('SELECT * FROM lesson_notes WHERE id = ?').get(id);
    if (!note) return res.status(404).json({ error: 'Lesson notes not found.' });

    const access = assertClassroomAccess(user, note.classroom_id, true);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const { title, summary, revisionNotes, importantPoints, status } = req.body || {};
    const nextStatus = status === 'published' || status === 'draft' ? status : note.status;
    db.prepare(
      `UPDATE lesson_notes
       SET title = ?, summary = ?, revision_notes = ?, important_points_json = ?, status = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      title !== undefined ? String(title).slice(0, 180) : note.title,
      summary !== undefined ? String(summary).slice(0, 4000) : note.summary,
      revisionNotes !== undefined ? String(revisionNotes).slice(0, 4000) : note.revision_notes,
      importantPoints !== undefined ? JSON.stringify(importantPoints) : note.important_points_json,
      nextStatus,
      Date.now(),
      id
    );

    if (nextStatus === 'published' && note.status !== 'published') {
      const enrolled: any[] = db
        .prepare('SELECT student_uid FROM classroom_enrollments WHERE classroom_id = ?')
        .all(note.classroom_id);
      for (const e of enrolled) {
        createNotification(
          e.student_uid,
          'Lesson Notes Published',
          `New study notes "${title || note.title}" are now available in ${access.classroom.title}.`,
          'announcement'
        );
      }
    }

    return res.json({ ok: true });
  }
);

// =============================================================================
// 8. LIVE LEARNING ARENA (Individual & Team Competitions, Teacher Ranking Privacy)
// =============================================================================
eduRouter.get('/arena/games', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const authorized = getAuthorizedClassrooms(user);
  const ids = authorized.map((c) => c.id);
  if (ids.length === 0) return res.json({ games: [] });

  const ph = ids.map(() => '?').join(',');
  const rows: any[] = db
    .prepare(
      `SELECT g.*, c.title as class_title
       FROM arena_games g JOIN classrooms c ON c.id = g.classroom_id
       WHERE g.classroom_id IN (${ph}) ORDER BY g.created_at DESC LIMIT 40`
    )
    .all(...ids);

  const isTeacher = user.role !== 'student' && user.role !== 'parent';

  const games = rows.map((g) => {
    const subs: any[] = db
      .prepare('SELECT * FROM arena_submissions WHERE game_id = ? ORDER BY points DESC, time_taken_seconds ASC')
      .all(g.id);
    const mySub = subs.find((s) => s.student_uid === user.uid) || null;
    const rawQuestions = safeJsonParse<any[]>(g.questions_json, []);

    // Respect teacher leaderboard visibility control to avoid humiliating low-scoring students
    let leaderboard: any[] = [];
    if (isTeacher || g.leaderboard_visibility === 'full') {
      leaderboard = subs.map((s, idx) => ({
        rank: idx + 1,
        studentName: s.student_name,
        teamName: s.team_name,
        points: Number(s.points),
        score: Number(s.score),
        maxScore: Number(s.max_score),
        timeTakenSeconds: Number(s.time_taken_seconds),
      }));
    } else if (g.leaderboard_visibility === 'top_3') {
      leaderboard = subs.slice(0, 3).map((s, idx) => ({
        rank: idx + 1,
        studentName: s.student_name,
        teamName: s.team_name,
        points: Number(s.points),
        score: Number(s.score),
        maxScore: Number(s.max_score),
        timeTakenSeconds: Number(s.time_taken_seconds),
      }));
    }

    // Team totals if team mode
    const teamMap = new Map<string, { teamName: string; points: number; members: number }>();
    for (const s of subs) {
      const tName = s.team_name || 'Solo';
      const cur = teamMap.get(tName) || { teamName: tName, points: 0, members: 0 };
      cur.points += Number(s.points);
      cur.members += 1;
      teamMap.set(tName, cur);
    }

    return {
      id: g.id,
      classroomId: g.classroom_id,
      classTitle: g.class_title,
      title: g.title,
      subject: g.subject,
      mode: g.mode,
      timeLimitSeconds: Number(g.time_limit_seconds),
      leaderboardVisibility: g.leaderboard_visibility,
      status: g.status,
      participantCount: subs.length,
      // Hide correctIndex from students who have not submitted yet
      questions: rawQuestions.map((q) =>
        isTeacher || mySub ? q : { id: q.id, prompt: q.prompt, options: q.options }
      ),
      mySubmission: mySub
        ? {
            score: Number(mySub.score),
            maxScore: Number(mySub.max_score),
            points: Number(mySub.points),
            teamName: mySub.team_name,
            timeTakenSeconds: Number(mySub.time_taken_seconds),
          }
        : null,
      leaderboard,
      teamStandings:
        g.mode === 'team' && (isTeacher || g.leaderboard_visibility !== 'private')
          ? Array.from(teamMap.values()).sort((a, b) => b.points - a.points)
          : [],
      createdAt: Number(g.created_at),
    };
  });

  return res.json({ games });
});

eduRouter.post(
  '/arena/games',
  requireRole('teacher', 'institute', 'founder'),
  aiLimiter,
  async (req: AuthedRequest, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const user = req.authUser!;
      const {
        classroomId,
        title,
        subject = 'Mathematics',
        topic = '',
        mode = 'individual',
        timeLimitSeconds = 240,
        leaderboardVisibility = 'top_3',
        questionCount = 6,
      } = req.body || {};

      if (!classroomId || !topic) {
        return res.status(400).json({ error: 'Classroom and competition topic are required.' });
      }
      const access = assertClassroomAccess(user, String(classroomId), true);
      if (!access.ok) return res.status(access.status).json({ error: access.error });

      const count = Math.min(15, Math.max(3, Number(questionCount || 6)));
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Generate ${count} engaging, accurate multiple-choice competition questions for a live classroom learning arena.
Subject: ${subject}
Topic: ${topic}
Each question must have exactly 4 distinct options and a 0-based correctIndex (0, 1, 2, or 3) plus a brief explanation.`,
        config: {
          ...(SUPPORTS_THINKING_LEVEL ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    prompt: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctIndex: { type: Type.INTEGER },
                    explanation: { type: Type.STRING },
                  },
                  required: ['id', 'prompt', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: ['questions'],
          },
        },
      });

      const parsed = safeJsonParse<any>(response.text, { questions: [] });
      const id = `arn_${crypto.randomBytes(6).toString('hex')}`;
      const cleanTitle = String(title || `${subject} Arena: ${topic}`).slice(0, 140);
      const safeMode = mode === 'team' ? 'team' : 'individual';
      const safeVis = ['full', 'top_3', 'private'].includes(leaderboardVisibility)
        ? leaderboardVisibility
        : 'top_3';

      db.prepare(
        `INSERT INTO arena_games (
          id, classroom_id, institute_id, teacher_uid, title, subject, mode,
          time_limit_seconds, leaderboard_visibility, questions_json, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'live', ?)`
      ).run(
        id,
        access.classroom.id,
        access.classroom.institute_id || user.instituteId || null,
        user.uid,
        cleanTitle,
        String(subject),
        safeMode,
        Math.max(60, Math.min(3600, Number(timeLimitSeconds || 240))),
        safeVis,
        JSON.stringify(parsed.questions || []),
        Date.now()
      );

      logAiUsage(user.uid, user.role, 'arena_generate');
      return res.status(201).json({ id, ok: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Could not create Live Learning Arena.' });
    }
  }
);

eduRouter.patch(
  '/arena/games/:id',
  requireRole('teacher', 'institute', 'founder'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const id = String(req.params.id || '');
    const game: any = db.prepare('SELECT * FROM arena_games WHERE id = ?').get(id);
    if (!game) return res.status(404).json({ error: 'Arena game not found.' });

    const access = assertClassroomAccess(user, game.classroom_id, true);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const { leaderboardVisibility, status } = req.body || {};
    const nextVis = ['full', 'top_3', 'private'].includes(leaderboardVisibility)
      ? leaderboardVisibility
      : game.leaderboard_visibility;
    const nextStatus = status === 'ended' || status === 'live' ? status : game.status;

    db.prepare('UPDATE arena_games SET leaderboard_visibility = ?, status = ? WHERE id = ?').run(
      nextVis,
      nextStatus,
      id
    );
    return res.json({ ok: true });
  }
);

eduRouter.post('/arena/games/:id/submit', requireRole('student'), (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const id = String(req.params.id || '');
  const game: any = db.prepare('SELECT * FROM arena_games WHERE id = ?').get(id);
  if (!game) return res.status(404).json({ error: 'Arena game not found.' });
  if (game.status !== 'live') return res.status(400).json({ error: 'This arena challenge has ended.' });

  const access = assertClassroomAccess(user, game.classroom_id, false);
  if (!access.ok) return res.status(access.status).json({ error: access.error });

  const { answers = [], teamName = '', timeTakenSeconds = 60 } = req.body || {};
  const questions = safeJsonParse<any[]>(game.questions_json, []);
  let score = 0;
  questions.forEach((q, idx) => {
    if (Number(answers[idx]) === Number(q.correctIndex)) score += 1;
  });
  const maxScore = questions.length;
  const speedBonus = Math.max(0, Math.round(((game.time_limit_seconds - Number(timeTakenSeconds || 60)) / Math.max(1, game.time_limit_seconds)) * 50));
  const points = score * 100 + (score > 0 ? speedBonus : 0);

  db.prepare(
    `INSERT INTO arena_submissions (
      id, game_id, student_uid, student_name, team_name, answers_json, score, max_score, points, time_taken_seconds, submitted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(game_id, student_uid) DO UPDATE SET
      team_name = excluded.team_name,
      answers_json = excluded.answers_json,
      score = excluded.score,
      points = excluded.points,
      time_taken_seconds = excluded.time_taken_seconds,
      submitted_at = excluded.submitted_at`
  ).run(
    `asub_${crypto.randomBytes(6).toString('hex')}`,
    id,
    user.uid,
    user.name,
    String(teamName || '').slice(0, 40),
    JSON.stringify(answers),
    score,
    maxScore,
    points,
    Math.max(1, Number(timeTakenSeconds || 60)),
    Date.now()
  );

  return res.json({ score, maxScore, points });
});

// =============================================================================
// 9. DRAW-TO-ANIMATION AI (Interactive Educational Simulations — Preserves Board!)
// =============================================================================
eduRouter.post(
  '/animations/generate',
  requireRole('teacher', 'institute', 'founder'),
  aiLimiter,
  async (req: AuthedRequest, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const user = req.authUser!;
      const { classroomId, imageBase64, subject = 'Science', hint = '' } = req.body || {};
      if (!classroomId || !imageBase64) {
        return res.status(400).json({ error: 'Classroom and board snapshot image are required.' });
      }
      const access = assertClassroomAccess(user, String(classroomId), true);
      if (!access.ok) return res.status(access.status).json({ error: access.error });

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: {
          parts: [
            { inlineData: { mimeType: 'image/png', data: stripImagePrefix(imageBase64) } },
            {
              text: `Analyze this educational whiteboard drawing (Subject: ${subject}, Teacher Hint: ${hint || 'auto-detect'}).
Convert it into an interactive animated explanation specification WITHOUT replacing the original drawing.
Choose the closest templateType from:
- 'water_cycle' (evaporation, condensation, precipitation, collection)
- 'solar_system' (orbital planetary motion)
- 'human_heart' (cardiac blood flow & chambers)
- 'geometry_construction' (step-by-step animated compass/triangle/angle construction)
- 'physics_motion' (pendulum / projectile / wave / force vectors)
- 'concept_flow' (custom multi-node animated process diagram with moving signal particles)

Provide 4 to 6 animated steps with narration, plus 4 to 7 positioned nodes (x: 80..720, y: 70..380) and animated flow links so our interactive HTML5 Canvas engine can animate it smoothly.`,
            },
          ],
        },
        config: {
          ...(SUPPORTS_THINKING_LEVEL ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              templateType: { type: Type.STRING },
              summary: { type: Type.STRING },
              steps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                    highlightNodeId: { type: Type.STRING },
                  },
                  required: ['title', 'explanation'],
                },
              },
              nodes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    label: { type: Type.STRING },
                    x: { type: Type.NUMBER },
                    y: { type: Type.NUMBER },
                    color: { type: Type.STRING },
                    radius: { type: Type.NUMBER },
                  },
                  required: ['id', 'label', 'x', 'y'],
                },
              },
              links: {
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
            required: ['title', 'templateType', 'summary', 'steps', 'nodes', 'links'],
          },
        },
      });

      const scene = safeJsonParse<any>(response.text, {});
      const id = `anm_${crypto.randomBytes(6).toString('hex')}`;
      const now = Date.now();
      db.prepare(
        `INSERT INTO board_animations (id, classroom_id, teacher_uid, title, subject, template_type, scene_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        classroomId,
        user.uid,
        String(scene.title || 'Interactive Educational Animation'),
        String(subject),
        String(scene.templateType || 'concept_flow'),
        JSON.stringify(scene),
        now
      );

      logAiUsage(user.uid, user.role, 'draw_to_animation');
      return res.status(201).json({
        animation: {
          id,
          classroomId,
          title: String(scene.title || 'Interactive Educational Animation'),
          subject,
          templateType: String(scene.templateType || 'concept_flow'),
          scene,
          createdAt: now,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Draw-to-Animation generation failed.' });
    }
  }
);

eduRouter.get('/animations/:classroomId', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const classroomId = String(req.params.classroomId || '');
  const access = assertClassroomAccess(user, classroomId, false);
  if (!access.ok) return res.status(access.status).json({ error: access.error });

  const rows: any[] = db
    .prepare('SELECT * FROM board_animations WHERE classroom_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(classroomId);
  return res.json({
    animations: rows.map((r) => ({
      id: r.id,
      classroomId: r.classroom_id,
      title: r.title,
      subject: r.subject,
      templateType: r.template_type,
      scene: safeJsonParse<any>(r.scene_json, {}),
      createdAt: Number(r.created_at),
    })),
  });
});

// =============================================================================
// 10. PARENT CONNECT (Authorized Parent <-> Teacher Messaging & Announcements)
// =============================================================================
eduRouter.get('/parent-connect/messages', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  if (user.role === 'parent') {
    if (!user.studentUid) return res.status(403).json({ error: 'No linked child.' });
    const teachers: any[] = db
      .prepare(
        `SELECT DISTINCT u.id, u.name, u.email, c.id as classroom_id, c.title as class_title, c.subject
         FROM classroom_enrollments e
         JOIN classrooms c ON c.id = e.classroom_id
         JOIN users u ON u.id = c.owner_uid
         WHERE e.student_uid = ?`
      )
      .all(user.studentUid);

    const messages: any[] = db
      .prepare(
        `SELECT m.*, u.name as teacher_name
         FROM parent_teacher_messages m
         JOIN users u ON u.id = m.teacher_uid
         WHERE m.student_uid = ? ORDER BY m.created_at ASC LIMIT 120`
      )
      .all(user.studentUid);

    const announcements: any[] = db
      .prepare(
        `SELECT id, title, body, kind, created_at FROM notifications
         WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`
      )
      .all(user.studentUid);

    return res.json({
      teachers: teachers.map((t) => ({
        id: t.id,
        name: t.name,
        email: t.email,
        classroomId: t.classroom_id,
        classTitle: t.class_title,
        subject: t.subject,
      })),
      messages: messages.map((m) => ({
        id: m.id,
        studentUid: m.student_uid,
        teacherUid: m.teacher_uid,
        teacherName: m.teacher_name,
        senderRole: m.sender_role,
        senderName: m.sender_name,
        body: m.body,
        createdAt: Number(m.created_at),
      })),
      announcements: announcements.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        kind: a.kind,
        createdAt: Number(a.created_at),
      })),
    });
  }

  if (user.role === 'teacher' || user.role === 'institute' || user.role === 'founder') {
    const messages: any[] = db
      .prepare(
        `SELECT m.*, s.name as student_name, s.email as student_email
         FROM parent_teacher_messages m
         JOIN users s ON s.id = m.student_uid
         WHERE m.teacher_uid = ? ORDER BY m.created_at DESC LIMIT 150`
      )
      .all(user.uid);
    return res.json({
      messages: messages.map((m) => ({
        id: m.id,
        studentUid: m.student_uid,
        studentName: m.student_name,
        studentEmail: m.student_email,
        teacherUid: m.teacher_uid,
        senderRole: m.sender_role,
        senderName: m.sender_name,
        body: m.body,
        createdAt: Number(m.created_at),
      })),
    });
  }

  return res.status(403).json({ error: 'Parent Connect is available to linked parents and teachers.' });
});

eduRouter.post('/parent-connect/messages', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const { teacherUid, studentUid, body, classroomId = null } = req.body || {};
  const cleanBody = String(body || '').trim().slice(0, 1200);
  if (!cleanBody) return res.status(400).json({ error: 'Message cannot be empty.' });

  if (user.role === 'parent') {
    if (!user.studentUid || !teacherUid) {
      return res.status(400).json({ error: 'Select an authorized teacher to message.' });
    }
    // Verify teacher actually teaches this parent's child
    const authorizedTeacher = db
      .prepare(
        `SELECT 1 FROM classroom_enrollments e
         JOIN classrooms c ON c.id = e.classroom_id
         WHERE e.student_uid = ? AND c.owner_uid = ?`
      )
      .get(user.studentUid, String(teacherUid));
    if (!authorizedTeacher) {
      return res.status(403).json({ error: 'You may only message teachers assigned to your child’s classrooms.' });
    }

    const id = `ptm_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    db.prepare(
      `INSERT INTO parent_teacher_messages (id, student_uid, teacher_uid, classroom_id, sender_role, sender_name, body, created_at)
       VALUES (?, ?, ?, ?, 'parent', ?, ?, ?)`
    ).run(id, user.studentUid, String(teacherUid), classroomId || null, user.name, cleanBody, now);

    createNotification(
      String(teacherUid),
      'New Parent Message',
      `${user.name} sent a message: "${cleanBody.slice(0, 100)}"`,
      'chat'
    );
    return res.status(201).json({ id, ok: true });
  }

  if (user.role === 'teacher' || user.role === 'institute' || user.role === 'founder') {
    if (!studentUid) return res.status(400).json({ error: 'studentUid is required.' });
    const id = `ptm_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    db.prepare(
      `INSERT INTO parent_teacher_messages (id, student_uid, teacher_uid, classroom_id, sender_role, sender_name, body, created_at)
       VALUES (?, ?, ?, ?, 'teacher', ?, ?, ?)`
    ).run(id, String(studentUid), user.uid, classroomId || null, user.name, cleanBody, now);
    return res.status(201).json({ id, ok: true });
  }

  return res.status(403).json({ error: 'Not permitted.' });
});

// =============================================================================
// 11. AI EXAMINATION SYSTEM (Multi-Version Papers, Auto-Objective & AI-Assisted Subjective)
// =============================================================================
eduRouter.get('/exams', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const authorized = getAuthorizedClassrooms(user);
  const ids = authorized.map((c) => c.id);
  if (ids.length === 0) return res.json({ exams: [] });

  const ph = ids.map(() => '?').join(',');
  const isStudent = user.role === 'student' || user.role === 'parent';
  const rows: any[] = db
    .prepare(
      `SELECT e.*, c.title as class_title
       FROM exams e JOIN classrooms c ON c.id = e.classroom_id
       WHERE e.classroom_id IN (${ph}) ${isStudent ? "AND e.status != 'draft'" : ''}
       ORDER BY e.created_at DESC LIMIT 50`
    )
    .all(...ids);

  const exams = rows.map((e) => {
    const targetStudentUid = user.role === 'parent' ? user.studentUid : user.uid;
    const mySub: any = isStudent && targetStudentUid
      ? db
          .prepare('SELECT * FROM exam_submissions WHERE exam_id = ? AND student_uid = ?')
          .get(e.id, targetStudentUid)
      : null;

    const submissions: any[] = !isStudent
      ? db
          .prepare('SELECT * FROM exam_submissions WHERE exam_id = ? ORDER BY submitted_at DESC')
          .all(e.id)
      : [];

    const versionA = safeJsonParse<any[]>(e.questions_json, []);
    const versionB = safeJsonParse<any[]>(e.version_b_json, []);
    const answerKey = !isStudent ? safeJsonParse<any[]>(e.answer_key_json, []) : [];

    return {
      id: e.id,
      classroomId: e.classroom_id,
      classTitle: e.class_title,
      title: e.title,
      subject: e.subject,
      chapters: e.chapters,
      durationMinutes: Number(e.duration_minutes),
      difficulty: e.difficulty,
      totalMarks: Number(e.total_marks),
      status: e.status,
      questions: isStudent
        ? versionA.map(({ correctAnswer: _c, ...rest }) => rest)
        : versionA,
      versionB: isStudent
        ? versionB.map(({ correctAnswer: _c, ...rest }) => rest)
        : versionB,
      answerKey,
      mySubmission: mySub
        ? {
            id: mySub.id,
            paperVersion: mySub.paper_version,
            objectiveScore: Number(mySub.objective_score),
            subjectiveScore: Number(mySub.subjective_score),
            totalScore: Number(mySub.total_score),
            status: mySub.status,
            teacherFeedback: mySub.teacher_feedback,
            submittedAt: Number(mySub.submitted_at),
          }
        : null,
      submissions: submissions.map((s) => ({
        id: s.id,
        studentUid: s.student_uid,
        studentName: s.student_name,
        paperVersion: s.paper_version,
        answers: safeJsonParse<Record<string, string>>(s.answers_json, {}),
        objectiveScore: Number(s.objective_score),
        subjectiveScore: Number(s.subjective_score),
        totalScore: Number(s.total_score),
        aiEvaluation: safeJsonParse<any[]>(s.ai_evaluation_json, []),
        teacherFeedback: s.teacher_feedback,
        status: s.status,
        submittedAt: Number(s.submitted_at),
      })),
      createdAt: Number(e.created_at),
    };
  });

  return res.json({ exams });
});

eduRouter.post(
  '/exams/generate',
  requireRole('teacher', 'institute', 'founder'),
  aiLimiter,
  async (req: AuthedRequest, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const user = req.authUser!;
      const {
        classroomId,
        title,
        subject = 'Mathematics',
        chapters = '',
        durationMinutes = 45,
        difficulty = 'Medium',
        objectiveCount = 4,
        subjectiveCount = 2,
        totalMarks = 40,
      } = req.body || {};

      if (!classroomId || !chapters) {
        return res.status(400).json({ error: 'Classroom and chapters are required.' });
      }
      const access = assertClassroomAccess(user, String(classroomId), true);
      if (!access.ok) return res.status(access.status).json({ error: access.error });

      const objN = Math.min(15, Math.max(1, Number(objectiveCount || 4)));
      const subN = Math.min(10, Math.max(1, Number(subjectiveCount || 2)));
      const marks = Math.min(200, Math.max(10, Number(totalMarks || 40)));

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Generate a structured academic examination paper with TWO parallel versions (Version A and Version B — testing the same chapters with different numbers/wording to reduce copying) plus a separate answer key.
Subject: ${subject}
Chapters: ${chapters}
Difficulty: ${difficulty}
Structure: ${objN} objective MCQ questions (kind: 'objective', 4 options each, correctAnswer must EXACTLY match one of the 4 option strings) AND ${subN} subjective questions (kind: 'subjective', requiring written explanation/working).
Marks across questions in each version should sum to ${marks}.`,
        config: {
          ...(SUPPORTS_THINKING_LEVEL ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              versionA: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    kind: { type: Type.STRING },
                    prompt: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    marks: { type: Type.INTEGER },
                    correctAnswer: { type: Type.STRING },
                    rubric: { type: Type.STRING },
                  },
                  required: ['id', 'kind', 'prompt', 'marks', 'correctAnswer'],
                },
              },
              versionB: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    kind: { type: Type.STRING },
                    prompt: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    marks: { type: Type.INTEGER },
                    correctAnswer: { type: Type.STRING },
                    rubric: { type: Type.STRING },
                  },
                  required: ['id', 'kind', 'prompt', 'marks', 'correctAnswer'],
                },
              },
            },
            required: ['title', 'versionA', 'versionB'],
          },
        },
      });

      const parsed = safeJsonParse<any>(response.text, {});
      const id = `exm_${crypto.randomBytes(6).toString('hex')}`;
      const versionA = Array.isArray(parsed.versionA) ? parsed.versionA : [];
      const versionB = Array.isArray(parsed.versionB) ? parsed.versionB : [];
      const answerKey = versionA.map((q: any) => ({
        id: q.id,
        correctAnswer: q.correctAnswer,
        rubric: q.rubric || '',
      }));

      db.prepare(
        `INSERT INTO exams (
          id, classroom_id, institute_id, teacher_uid, title, subject, chapters,
          duration_minutes, difficulty, total_marks, questions_json, version_b_json,
          answer_key_json, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`
      ).run(
        id,
        access.classroom.id,
        access.classroom.institute_id || user.instituteId || null,
        user.uid,
        String(title || parsed.title || `${subject} Examination — ${chapters}`).slice(0, 160),
        String(subject),
        String(chapters).slice(0, 240),
        Math.max(10, Math.min(240, Number(durationMinutes || 45))),
        String(difficulty),
        marks,
        JSON.stringify(versionA),
        JSON.stringify(versionB),
        JSON.stringify(answerKey),
        Date.now()
      );

      logAiUsage(user.uid, user.role, 'exam_generate');
      return res.status(201).json({ id, ok: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Exam generation failed.' });
    }
  }
);

eduRouter.patch(
  '/exams/:id/status',
  requireRole('teacher', 'institute', 'founder'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const id = String(req.params.id || '');
    const exam: any = db.prepare('SELECT * FROM exams WHERE id = ?').get(id);
    if (!exam) return res.status(404).json({ error: 'Exam not found.' });

    const access = assertClassroomAccess(user, exam.classroom_id, true);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const status = req.body?.status;
    if (!['draft', 'published', 'closed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid exam status.' });
    }
    db.prepare('UPDATE exams SET status = ? WHERE id = ?').run(status, id);

    if (status === 'published') {
      const enrolled: any[] = db
        .prepare('SELECT student_uid FROM classroom_enrollments WHERE classroom_id = ?')
        .all(exam.classroom_id);
      for (const e of enrolled) {
        createNotification(
          e.student_uid,
          'Examination Published',
          `${exam.title} (${exam.duration_minutes} mins) is now open in ${access.classroom.title}.`,
          'homework'
        );
      }
    }
    return res.json({ ok: true });
  }
);

eduRouter.post('/exams/:id/submit', requireRole('student'), (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const id = String(req.params.id || '');
  const exam: any = db.prepare('SELECT * FROM exams WHERE id = ?').get(id);
  if (!exam || exam.status !== 'published') {
    return res.status(400).json({ error: 'Exam is not currently accepting submissions.' });
  }

  const access = assertClassroomAccess(user, exam.classroom_id, false);
  if (!access.ok) return res.status(access.status).json({ error: access.error });

  const paperVersion = req.body?.paperVersion === 'B' ? 'B' : 'A';
  const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
  const questions = safeJsonParse<any[]>(
    paperVersion === 'B' && exam.version_b_json ? exam.version_b_json : exam.questions_json,
    []
  );

  // Auto-evaluate objective questions immediately
  let objectiveScore = 0;
  for (const q of questions) {
    if (q.kind === 'objective') {
      const studentAns = String(answers[q.id] || '').trim().toLowerCase();
      const expected = String(q.correctAnswer || '').trim().toLowerCase();
      if (studentAns && studentAns === expected) {
        objectiveScore += Number(q.marks || 0);
      }
    }
  }

  const subId = `esb_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO exam_submissions (
      id, exam_id, student_uid, student_name, paper_version, answers_json,
      objective_score, subjective_score, total_score, status, submitted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 'submitted', ?)
    ON CONFLICT(exam_id, student_uid) DO UPDATE SET
      answers_json = excluded.answers_json,
      objective_score = excluded.objective_score,
      total_score = excluded.objective_score + subjective_score,
      submitted_at = excluded.submitted_at`
  ).run(
    subId,
    id,
    user.uid,
    user.name,
    paperVersion,
    JSON.stringify(answers),
    objectiveScore,
    objectiveScore,
    Date.now()
  );

  return res.json({ objectiveScore, totalMarks: Number(exam.total_marks) });
});

// AI assists teacher with subjective answers — ALWAYS requires teacher review & finalization!
eduRouter.post(
  '/exams/submissions/:subId/ai-evaluate',
  requireRole('teacher', 'institute', 'founder'),
  aiLimiter,
  async (req: AuthedRequest, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const user = req.authUser!;
      const subId = String(req.params.subId || '');
      const sub: any = db.prepare('SELECT * FROM exam_submissions WHERE id = ?').get(subId);
      if (!sub) return res.status(404).json({ error: 'Submission not found.' });
      const exam: any = db.prepare('SELECT * FROM exams WHERE id = ?').get(sub.exam_id);
      if (!exam) return res.status(404).json({ error: 'Exam not found.' });

      const access = assertClassroomAccess(user, exam.classroom_id, true);
      if (!access.ok) return res.status(access.status).json({ error: access.error });

      const questions = safeJsonParse<any[]>(
        sub.paper_version === 'B' ? exam.version_b_json : exam.questions_json,
        []
      );
      const subjectiveQs = questions.filter((q) => q.kind !== 'objective');
      const answers = safeJsonParse<Record<string, string>>(sub.answers_json, {});

      if (subjectiveQs.length === 0) {
        return res.json({ evaluations: [], suggestedSubjectiveScore: 0 });
      }

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Assist the teacher in evaluating a student's subjective exam answers. This is a DRAFT suggestion for teacher review.
${subjectiveQs
  .map(
    (q) =>
      `Question ID: ${q.id} (Max ${q.marks} marks)
Prompt: ${q.prompt}
Model Answer / Rubric: ${q.correctAnswer} ${q.rubric || ''}
Student Answer: ${answers[q.id] || '(No answer submitted)'}`
  )
  .join('\n\n')}`,
        config: {
          ...(SUPPORTS_THINKING_LEVEL ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              evaluations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    questionId: { type: Type.STRING },
                    suggestedMarks: { type: Type.INTEGER },
                    maxMarks: { type: Type.INTEGER },
                    feedback: { type: Type.STRING },
                  },
                  required: ['questionId', 'suggestedMarks', 'maxMarks', 'feedback'],
                },
              },
              overallFeedback: { type: Type.STRING },
            },
            required: ['evaluations', 'overallFeedback'],
          },
        },
      });

      const parsed = safeJsonParse<any>(response.text, { evaluations: [], overallFeedback: '' });
      const evaluations = Array.isArray(parsed.evaluations) ? parsed.evaluations : [];
      const suggestedSubjectiveScore = evaluations.reduce(
        (acc: number, e: any) => acc + Math.max(0, Math.min(Number(e.maxMarks || 0), Number(e.suggestedMarks || 0))),
        0
      );

      db.prepare(
        `UPDATE exam_submissions
         SET ai_evaluation_json = ?, subjective_score = ?, total_score = objective_score + ?,
             teacher_feedback = ?, status = 'ai_reviewed'
         WHERE id = ?`
      ).run(
        JSON.stringify(evaluations),
        suggestedSubjectiveScore,
        suggestedSubjectiveScore,
        String(parsed.overallFeedback || ''),
        subId
      );

      logAiUsage(user.uid, user.role, 'exam_ai_evaluate');
      return res.json({
        evaluations,
        suggestedSubjectiveScore,
        overallFeedback: String(parsed.overallFeedback || ''),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'AI evaluation assistant failed.' });
    }
  }
);

eduRouter.patch(
  '/exams/submissions/:subId/finalize',
  requireRole('teacher', 'institute', 'founder'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const subId = String(req.params.subId || '');
    const sub: any = db.prepare('SELECT * FROM exam_submissions WHERE id = ?').get(subId);
    if (!sub) return res.status(404).json({ error: 'Submission not found.' });
    const exam: any = db.prepare('SELECT * FROM exams WHERE id = ?').get(sub.exam_id);
    if (!exam) return res.status(404).json({ error: 'Exam not found.' });

    const access = assertClassroomAccess(user, exam.classroom_id, true);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const subjScore = Math.max(0, Number(req.body?.subjectiveScore ?? sub.subjective_score));
    const feedback = String(req.body?.teacherFeedback ?? sub.teacher_feedback).slice(0, 1500);
    const totalScore = Number(sub.objective_score) + subjScore;

    db.prepare(
      `UPDATE exam_submissions
       SET subjective_score = ?, total_score = ?, teacher_feedback = ?, status = 'published', graded_at = ?
       WHERE id = ?`
    ).run(subjScore, totalScore, feedback, Date.now(), subId);

    createNotification(
      sub.student_uid,
      'Exam Results Published',
      `Your graded result for "${exam.title}" is available: ${totalScore}/${exam.total_marks}.`,
      'homework'
    );
    writeAuditLog(user.uid, user.role, user.instituteId, 'publish_exam_grade', 'exam_submission', subId);
    return res.json({ ok: true, totalScore });
  }
);

// =============================================================================
// 12. OFFLINE CLASSROOM MODE SYNC WITH CONFLICT RESOLUTION
// =============================================================================
eduRouter.post('/offline/sync', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const { boards = [], attendanceDrafts = [], homeworkDrafts = [] } = req.body || {};

  const synced: { kind: string; id: string }[] = [];
  const conflicts: {
    kind: string;
    id: string;
    title: string;
    localUpdatedAt: number;
    serverUpdatedAt: number;
    serverSummary: string;
  }[] = [];

  // 1. Sync offline boards with optimistic timestamp conflict check
  for (const b of Array.isArray(boards) ? boards : []) {
    if (!b.classroomId) continue;
    const access = assertClassroomAccess(user, String(b.classroomId), true);
    if (!access.ok) continue;

    const serverRow: any = db
      .prepare('SELECT updated_at, pages_json FROM board_states WHERE classroom_id = ?')
      .get(b.classroomId);
    const serverUpdatedAt = Number(serverRow?.updated_at || 0);
    const baseUpdatedAt = Number(b.baseUpdatedAt || 0);

    if (!b.forceOverwrite && serverUpdatedAt > baseUpdatedAt && serverUpdatedAt > 0) {
      const serverPages = safeJsonParse<any[]>(serverRow?.pages_json, []);
      conflicts.push({
        kind: 'board',
        id: String(b.classroomId),
        title: access.classroom.title,
        localUpdatedAt: Number(b.savedAt || Date.now()),
        serverUpdatedAt,
        serverSummary: `${serverPages.length} page(s), updated ${new Date(serverUpdatedAt).toLocaleString()}`,
      });
      continue;
    }

    db.prepare(
      `INSERT INTO board_states (classroom_id, pages_json, active_page_index, surface, custom_bg_color, updated_at)
       VALUES (?, ?, 0, ?, ?, ?)
       ON CONFLICT(classroom_id) DO UPDATE SET
         pages_json = excluded.pages_json,
         surface = excluded.surface,
         custom_bg_color = excluded.custom_bg_color,
         updated_at = excluded.updated_at`
    ).run(
      b.classroomId,
      JSON.stringify(Array.isArray(b.pages) ? b.pages : [{ id: 'page-1', title: 'Page 1', elements: [] }]),
      String(b.surface || 'whiteboard'),
      String(b.customBgColor || '#FFFFFF'),
      Date.now()
    );
    synced.push({ kind: 'board', id: String(b.classroomId) });
  }

  // 2. Sync offline attendance drafts
  for (const a of Array.isArray(attendanceDrafts) ? attendanceDrafts : []) {
    if (!a.classroomId || !a.participantName) continue;
    const access = assertClassroomAccess(user, String(a.classroomId), true);
    if (!access.ok) continue;

    const id = `att_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    db.prepare(
      `INSERT INTO attendance_records (
        id, classroom_id, session_date, participant_uid, participant_name,
        participant_email, role, status, source, joined_at, duration_seconds, is_online, notes
      ) VALUES (?, ?, ?, ?, ?, '', 'student', ?, 'manual', ?, 0, 0, ?)`
    ).run(
      id,
      a.classroomId,
      String(a.sessionDate || new Date().toISOString().slice(0, 10)),
      String(a.participantUid || `offline_${crypto.randomBytes(4).toString('hex')}`),
      String(a.participantName).slice(0, 120),
      ['present', 'absent', 'late', 'excused'].includes(a.status) ? a.status : 'present',
      now,
      `Synced from Offline Mode${a.notes ? ` · ${String(a.notes).slice(0, 120)}` : ''}`
    );
    synced.push({ kind: 'attendance', id: String(a.localId || id) });
  }

  // 3. Sync offline homework drafts
  for (const hw of Array.isArray(homeworkDrafts) ? homeworkDrafts : []) {
    if (!hw.classroomId || !hw.title) continue;
    const access = assertClassroomAccess(user, String(hw.classroomId), true);
    if (!access.ok) continue;

    const id = `hw_${crypto.randomBytes(6).toString('hex')}`;
    db.prepare(
      `INSERT INTO homework (
        id, classroom_id, teacher_uid, teacher_name, title, description, questions_json,
        due_date, max_marks, source, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', 'published', ?)`
    ).run(
      id,
      hw.classroomId,
      user.uid,
      user.name,
      String(hw.title).slice(0, 160),
      String(hw.description || '').slice(0, 1500),
      JSON.stringify(Array.isArray(hw.questions) ? hw.questions : []),
      Number(hw.dueDate || Date.now() + 3 * 86400_000),
      Number(hw.maxMarks || 50),
      Date.now()
    );
    synced.push({ kind: 'homework', id: String(hw.localId || id) });
  }

  if (synced.length > 0) {
    writeAuditLog(user.uid, user.role, user.instituteId, 'offline_sync', 'batch', String(synced.length));
  }

  return res.json({ synced, conflicts });
});

// =============================================================================
// 15. PRIVACY, RECORDING CONSENT, AUDIT LOGS & DATA DELETION
// =============================================================================
eduRouter.get(
  '/privacy/audit-logs',
  requireRole('founder', 'institute', 'teacher'),
  (req: AuthedRequest, res) => {
    const user = req.authUser!;
    let rows: any[] = [];
    if (user.role === 'founder') {
      rows = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150').all();
    } else if (user.role === 'institute' && user.instituteId) {
      rows = db
        .prepare('SELECT * FROM audit_logs WHERE institute_id = ? ORDER BY created_at DESC LIMIT 150')
        .all(user.instituteId);
    } else {
      rows = db
        .prepare('SELECT * FROM audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 100')
        .all(user.uid);
    }

    const consents: any[] =
      user.role === 'founder'
        ? db.prepare('SELECT * FROM recording_consents ORDER BY created_at DESC LIMIT 50').all()
        : db
            .prepare('SELECT * FROM recording_consents WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
            .all(user.uid);

    return res.json({
      auditLogs: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        role: r.role,
        action: r.action,
        targetType: r.target_type,
        targetId: r.target_id,
        details: r.details,
        createdAt: Number(r.created_at),
      })),
      recordingConsents: consents.map((c) => ({
        id: c.id,
        classroomId: c.classroom_id,
        userName: c.user_name,
        role: c.role,
        consented: Boolean(c.consented),
        createdAt: Number(c.created_at),
      })),
    });
  }
);

eduRouter.post('/privacy/recording-consent', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const classroomId = String(req.body?.classroomId || '');
  if (!classroomId) return res.status(400).json({ error: 'classroomId is required.' });
  const access = assertClassroomAccess(user, classroomId, false);
  if (!access.ok) return res.status(access.status).json({ error: access.error });

  db.prepare(
    `INSERT INTO recording_consents (id, classroom_id, user_id, user_name, role, consented, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`
  ).run(`cns_${crypto.randomBytes(6).toString('hex')}`, classroomId, user.uid, user.name, user.role, Date.now());
  writeAuditLog(user.uid, user.role, user.instituteId, 'recording_consent_granted', 'classroom', classroomId);
  return res.json({ ok: true });
});

eduRouter.delete('/privacy/my-ai-data', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  db.prepare('DELETE FROM student_tutor_messages WHERE student_uid = ?').run(user.uid);
  db.prepare('DELETE FROM ai_usage_logs WHERE user_id = ?').run(user.uid);
  writeAuditLog(user.uid, user.role, user.instituteId, 'delete_personal_ai_data', 'user', user.uid);
  return res.json({ ok: true });
});

export { eduRouter };
