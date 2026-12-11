import { Router } from 'express';
import { Type, ThinkingLevel } from '@google/genai';
import { db, logAiUsage, getTodayAiUsageCount } from './database';
import { createRateLimiter, requireAuth, type AuthedRequest } from './auth';
import { formatGeminiError, generateFreeContent, isGeminiConfigured } from './geminiClient';

const aiRouter = Router();
const aiRateLimiter = createRateLimiter({ windowMs: 60_000, max: 20, keyPrefix: 'ai' });
const demoAiRateLimiter = createRateLimiter({ windowMs: 10 * 60_000, max: 6, keyPrefix: 'ai_demo' });
const MAX_IMAGE_BASE64_CHARS = 8_000_000;

function checkDailyQuota(req: AuthedRequest): { allowed: boolean; limit: number; used: number } {
  const uid = req.authUser?.uid || 'public_demo';
  const role = req.authUser?.role || 'student';
  if (role === 'founder') return { allowed: true, limit: 99999, used: 0 };

  let limit = Number(
    (db.prepare("SELECT value FROM platform_settings WHERE key = 'dailyAiLimitFree'").get() as any)
      ?.value || 40
  );
  if (req.authUser?.instituteId) {
    const inst: any = db
      .prepare('SELECT ai_daily_limit FROM institutes WHERE id = ?')
      .get(req.authUser.instituteId);
    if (inst?.ai_daily_limit) limit = Number(inst.ai_daily_limit);
  }
  const used = getTodayAiUsageCount(uid);
  return { allowed: used < limit, limit, used };
}

function stripImagePrefix(imageBase64: string): string {
  return imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
}

/**
 * 1. PROMINENT "SOLVE PROBLEM" — Dedicated AI Mathematics Solver
 * Recognizes handwritten math, converts to expression, solves step-by-step, explains simply.
 */
async function handleSolveMath(req: AuthedRequest, res: any) {
  try {
    if (!isGeminiConfigured()) {
      return res.status(503).json({ error: 'AI service is currently unavailable.' });
    }
    const quota = checkDailyQuota(req);
    if (!quota.allowed) {
      return res.status(429).json({
        error: `Daily AI limit (${quota.limit}) reached for this account.`,
      });
    }

    const { imageBase64, typedTexts = [], subject = 'Mathematics' } = req.body || {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'A whiteboard image snapshot is required.' });
    }
    if (imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
      return res.status(413).json({ error: 'Whiteboard snapshot exceeds the maximum allowed size.' });
    }

    const typedCtx =
      Array.isArray(typedTexts) && typedTexts.length > 0
        ? `Typed text boxes on the board:\n${typedTexts.map((t: string) => `- ${t}`).join('\n')}`
        : 'Read handwritten ink/chalk directly from the board image.';

    const response = await generateFreeContent({
      contents: {
        parts: [
          { inlineData: { mimeType: 'image/png', data: stripImagePrefix(imageBase64) } },
          {
            text: `Subject: ${subject}\n${typedCtx}\n\nYou are an expert Mathematics Solver. Look carefully at this whiteboard image.
1. Recognize every handwritten or typed mathematical equation, expression, word problem, or geometry problem on the board.
2. Convert the handwriting into clean mathematical notation (using Unicode symbols like x², √, π, ÷, ×, ±, ∫, ∑, °, →).
3. Solve each problem completely with clear, numbered step-by-step working.
4. Provide a friendly, simple-language explanation of the underlying concept so students understand WHY each step works.
5. Also note any calculation mistake if the teacher wrote an erroneous intermediate step.`,
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        systemInstruction:
          'You are a rigorous mathematics professor and classroom tutor. Solve problems from arithmetic through calculus, linear algebra, and geometry accurately and clearly.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            equations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  detected: { type: Type.STRING, description: 'Clean recognized mathematical expression or problem.' },
                  answer: { type: Type.STRING, description: 'Final simplified answer.' },
                  steps: { type: Type.ARRAY, items: { type: Type.STRING } },
                  conceptExplanation: {
                    type: Type.STRING,
                    description: 'Simple, student-friendly explanation of the math concept used.',
                  },
                },
                required: ['detected', 'answer', 'steps', 'conceptExplanation'],
              },
            },
            mistakes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  original: { type: Type.STRING },
                  correction: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  category: { type: Type.STRING },
                },
                required: ['original', 'correction', 'explanation', 'category'],
              },
            },
          },
          required: ['summary', 'equations', 'mistakes'],
        },
      },
    });

    logAiUsage(req.authUser?.uid || 'public_demo', req.authUser?.role || 'guest', 'solve_math');
    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json({
      analysis: {
        summary: String(parsed.summary || 'Mathematics problem analyzed.'),
        equations: Array.isArray(parsed.equations) ? parsed.equations : [],
        mistakes: Array.isArray(parsed.mistakes) ? parsed.mistakes : [],
        analyzedAt: Date.now(),
      },
    });
  } catch (err: any) {
    console.error('AI solve-math error:', err);
    return res.status(500).json({ error: formatGeminiError(err, 'AI Math Solver failed.') });
  }
}

aiRouter.post('/solve-math', requireAuth, aiRateLimiter, handleSolveMath);
aiRouter.post('/demo-solve', demoAiRateLimiter, handleSolveMath);

/**
 * 2. AI Math Follow-up Actions:
 * simple_english | hindi | another_method | similar_questions | check_answer | hint | practice_questions
 */
aiRouter.post('/math-followup', requireAuth, aiRateLimiter, async (req: AuthedRequest, res) => {
  try {
    if (!isGeminiConfigured()) {
      return res.status(503).json({ error: 'AI service is currently unavailable.' });
    }
    const quota = checkDailyQuota(req);
    if (!quota.allowed) {
      return res.status(429).json({ error: `Daily AI limit (${quota.limit}) reached.` });
    }
    const { action, equation, answer, studentAttempt = '' } = req.body || {};
    if (!equation || !action) {
      return res.status(400).json({ error: 'Equation and follow-up action are required.' });
    }

    const prompts: Record<string, string> = {
      simple_english: `Explain how to solve "${equation}" (answer: ${answer}) in very simple, everyday English for a school student.`,
      hindi: `Explain how to solve "${equation}" (answer: ${answer}) clearly in simple Hindi (Devanagari script with clean math notation) so a student understands step-by-step.`,
      another_method: `Solve "${equation}" using a completely different valid mathematical method than the standard first approach, showing clear steps and confirming the answer (${answer}).`,
      similar_questions: `Generate 4 similar mathematics questions at the same difficulty level as "${equation}", with brief final answers.`,
      check_answer: `Check this student attempt for "${equation}": "${studentAttempt || answer}". Verify whether it is correct, pinpoint any error, and give encouraging feedback.`,
      hint: `Give 3 progressive hints to help a student solve "${equation}" on their own without immediately giving away the final answer.`,
      practice_questions: `Create a short 5-question progressive practice worksheet based on "${equation}" (from easy to challenging) with an answer key at the bottom.`,
    };

    const promptText = prompts[String(action)] || prompts.simple_english;
    const response = await generateFreeContent({
      contents: promptText,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'Be clear, structured, accurate, and concise. Use clean plain text with Unicode math symbols (no raw LaTeX backslashes).',
      },
    });

    logAiUsage(req.authUser?.uid || 'public_demo', req.authUser?.role || 'guest', `math_${action}`);
    return res.json({
      output: {
        action,
        title: String(action).replace(/_/g, ' '),
        content: (response.text ?? '').trim(),
        generatedAt: Date.now(),
      },
    });
  } catch (err: any) {
    console.error('AI math-followup error:', err);
    return res.status(500).json({ error: formatGeminiError(err, 'Follow-up generation failed.') });
  }
});

/**
 * 3. AI TEACHING ASSISTANT (Multi-subject: Math, Science, Social Science, English, Hindi, etc.)
 */
aiRouter.post('/teach-assist', requireAuth, aiRateLimiter, async (req: AuthedRequest, res) => {
  try {
    if (!isGeminiConfigured()) {
      return res.status(503).json({ error: 'AI service is currently unavailable.' });
    }
    const quota = checkDailyQuota(req);
    if (!quota.allowed) {
      return res.status(429).json({ error: `Daily AI limit (${quota.limit}) reached.` });
    }

    const {
      action,
      subject = 'General',
      topic = '',
      targetLanguage = 'Hindi',
      imageBase64 = '',
      typedTexts = [],
    } = req.body || {};

    if (!action) {
      return res.status(400).json({ error: 'Assistant action is required.' });
    }

    const parts: any[] = [];
    if (imageBase64 && typeof imageBase64 === 'string') {
      if (imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
        return res.status(413).json({ error: 'Board image exceeds the maximum allowed size.' });
      }
      parts.push({
        inlineData: { mimeType: 'image/png', data: stripImagePrefix(imageBase64) },
      });
    }

    const boardNotes =
      Array.isArray(typedTexts) && typedTexts.length > 0
        ? `Typed notes on board: ${typedTexts.join(' | ')}`
        : '';

    // Structured vector diagram generator (drawn safely onto canvas — zero raw SVG/HTML injection!)
    if (action === 'diagram') {
      parts.push({
        text: `Subject: ${subject}. Topic: ${topic || 'Concept currently shown on the board'}. ${boardNotes}
Create a clear educational concept/process diagram with 4 to 7 well-spaced nodes and labeled directed edges suitable for a 600x380 diagram box (node x between 60 and 540, node y between 60 and 330).`,
      });

      const response = await generateFreeContent({
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              explanation: { type: Type.STRING },
              nodes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    label: { type: Type.STRING },
                    x: { type: Type.NUMBER },
                    y: { type: Type.NUMBER },
                    shape: { type: Type.STRING },
                  },
                  required: ['id', 'label', 'x', 'y'],
                },
              },
              edges: {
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
            required: ['title', 'explanation', 'nodes', 'edges'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      logAiUsage(req.authUser?.uid || 'public_demo', req.authUser?.role || 'guest', 'teach_diagram');
      return res.json({
        output: {
          action: 'diagram',
          title: parsed.title || 'Educational Diagram',
          content: parsed.explanation || 'Structured diagram ready to place on board.',
          diagram: {
            title: parsed.title || 'Concept Diagram',
            nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
            edges: Array.isArray(parsed.edges) ? parsed.edges : [],
          },
          generatedAt: Date.now(),
        },
      });
    }

    const actionPrompts: Record<string, string> = {
      explain_board: 'Explain everything currently written or drawn on this classroom board in clear, engaging language suitable for students.',
      handwriting_to_text: 'Transcribe and convert all handwritten notes on the board into clean, well-formatted digital text.',
      lesson_plan: 'Create a structured 45-minute lesson plan (Objectives, Warm-up, Core Teaching, Guided Practice, Wrap-up) based on the board content and topic.',
      quiz: 'Create a 5-question short quiz with answers based on this lesson.',
      mcqs: 'Generate 5 multiple-choice questions (A, B, C, D) with the correct answer key and brief explanations.',
      question_paper: 'Draft a formatted 20-mark mini question paper (Section A: Objective, Section B: Short Answer, Section C: Long Answer) for this topic.',
      notes: 'Generate clean, concise student study notes with key definitions and formulas.',
      summarize: 'Summarize the key takeaways of this lesson in 5 concise bullet points.',
      translate: `Translate the board content and key explanation clearly into ${targetLanguage}.`,
      examples: 'Provide 3 vivid, memorable real-life examples that illustrate the concept on this board.',
    };

    parts.push({
      text: `Subject: ${subject}\nTopic focus: ${topic || 'Current board content'}\n${boardNotes}\n\nInstruction: ${
        actionPrompts[String(action)] || actionPrompts.explain_board
      }`,
    });

    const response = await generateFreeContent({
      contents: { parts },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are an experienced school and academy teaching assistant supporting Mathematics, Science, Social Science, English, Hindi, and general subjects. Keep output clear, classroom-ready, and easy to copy onto a whiteboard.',
      },
    });

    logAiUsage(req.authUser?.uid || 'public_demo', req.authUser?.role || 'guest', `teach_${action}`);
    return res.json({
      output: {
        action,
        title: String(action).replace(/_/g, ' '),
        content: (response.text ?? '').trim(),
        generatedAt: Date.now(),
      },
    });
  } catch (err: any) {
    console.error('AI teach-assist error:', err);
    return res.status(500).json({ error: formatGeminiError(err, 'AI Teaching Assistant failed.') });
  }
});

/**
 * 4. AUTOMATIC AI HOMEWORK GENERATOR (Reads lesson board -> generates editable assignment)
 */
aiRouter.post('/generate-homework', requireAuth, aiRateLimiter, async (req: AuthedRequest, res) => {
  try {
    if (!isGeminiConfigured()) {
      return res.status(503).json({ error: 'AI service is currently unavailable.' });
    }
    const quota = checkDailyQuota(req);
    if (!quota.allowed) {
      return res.status(429).json({ error: `Daily AI limit (${quota.limit}) reached.` });
    }
    const { imageBase64, subject = 'General', classTitle = 'Class Lesson', typedTexts = [] } =
      req.body || {};

    const parts: any[] = [];
    if (imageBase64 && typeof imageBase64 === 'string') {
      if (imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
        return res.status(413).json({ error: 'Board image exceeds the maximum allowed size.' });
      }
      parts.push({
        inlineData: { mimeType: 'image/png', data: stripImagePrefix(imageBase64) },
      });
    }
    const typedCtx =
      Array.isArray(typedTexts) && typedTexts.length > 0 ? typedTexts.join('\n') : '';

    parts.push({
      text: `Class: ${classTitle}\nSubject: ${subject}\nBoard Text: ${typedCtx}\n\nAnalyze the lesson taught on this board and generate a ready-to-review student homework assignment with 5 clear, progressive questions directly reinforcing what was taught.`,
    });

    const response = await generateFreeContent({
      contents: { parts },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            questions: { type: Type.ARRAY, items: { type: Type.STRING } },
            maxMarks: { type: Type.INTEGER },
          },
          required: ['title', 'description', 'questions', 'maxMarks'],
        },
      },
    });

    logAiUsage(req.authUser!.uid, req.authUser!.role, 'generate_homework');
    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json({
      draft: {
        title: String(parsed.title || `${classTitle} — Practice Homework`),
        description: String(parsed.description || 'Complete the following exercises based on today’s lesson.'),
        questions: Array.isArray(parsed.questions) ? parsed.questions : [],
        maxMarks: Number(parsed.maxMarks || 50),
      },
    });
  } catch (err: any) {
    console.error('AI generate-homework error:', err);
    return res.status(500).json({ error: formatGeminiError(err, 'Failed to generate homework from board.') });
  }
});

/**
 * 5. FAST BOARD CHECKER (Auto-check mistakes & equations on pause)
 */
aiRouter.post('/analyze-board', requireAuth, aiRateLimiter, async (req: AuthedRequest, res) => {
  try {
    if (!isGeminiConfigured()) {
      return res.status(503).json({ error: 'AI service is currently unavailable.' });
    }
    const quota = checkDailyQuota(req);
    if (!quota.allowed) {
      return res.status(429).json({ error: `Daily AI limit (${quota.limit}) reached.` });
    }

    const { imageBase64, mode = 'auto', subject = 'General', typedTexts = [] } = req.body || {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'A board snapshot image is required.' });
    }
    if (imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
      return res.status(413).json({ error: 'Board snapshot exceeds the maximum allowed size.' });
    }

    const typedCtx =
      Array.isArray(typedTexts) && typedTexts.length > 0
        ? `Typed text on board:\n${typedTexts.map((t: string) => `- ${t}`).join('\n')}`
        : 'Read handwritten ink/chalk directly from the board image.';

    const focus =
      mode === 'check_mistakes'
        ? 'Focus strictly on proofreading every calculation, formula, fact, unit, and spelling written by the teacher. Flag genuine mistakes with corrections.'
        : 'Inspect the board for both unsolved math equations and genuine factual/calculation mistakes.';

    const response = await generateFreeContent({
      contents: {
        parts: [
          { inlineData: { mimeType: 'image/png', data: stripImagePrefix(imageBase64) } },
          { text: `Subject: ${subject}\n${typedCtx}\n\n${focus}` },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            equations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  detected: { type: Type.STRING },
                  answer: { type: Type.STRING },
                  steps: { type: Type.ARRAY, items: { type: Type.STRING } },
                  conceptExplanation: { type: Type.STRING },
                },
                required: ['detected', 'answer', 'steps'],
              },
            },
            mistakes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  original: { type: Type.STRING },
                  correction: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  category: { type: Type.STRING },
                },
                required: ['original', 'correction', 'explanation', 'category'],
              },
            },
          },
          required: ['summary', 'equations', 'mistakes'],
        },
      },
    });

    logAiUsage(req.authUser?.uid || 'public_demo', req.authUser?.role || 'guest', `analyze_${mode}`);
    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json({
      analysis: {
        summary: String(parsed.summary || 'Board analyzed.'),
        equations: Array.isArray(parsed.equations) ? parsed.equations : [],
        mistakes: Array.isArray(parsed.mistakes) ? parsed.mistakes : [],
        analyzedAt: Date.now(),
      },
    });
  } catch (err: any) {
    console.error('AI analyze-board error:', err);
    return res.status(500).json({ error: formatGeminiError(err, 'Unable to analyze board.') });
  }
});

export { aiRouter };
