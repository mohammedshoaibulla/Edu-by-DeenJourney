import { Router } from 'express';
import express from 'express';
import path from 'path';
import JSZip from 'jszip';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { createRateLimiter, optionalAuth, type AuthedRequest } from './auth';
import { logAiUsage } from './database';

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

const pptRouter = Router();
const pptParseLimiter = createRateLimiter({ windowMs: 60_000, max: 20, keyPrefix: 'ppt_parse' });
const pptExplainLimiter = createRateLimiter({ windowMs: 60_000, max: 25, keyPrefix: 'ppt_explain' });

const MAX_PPT_BYTES = 20 * 1024 * 1024; // 20 MB decoded limit
const MAX_ZIP_ENTRIES = 250;
const MAX_SLIDES = 60;
const MAX_EMBEDDED_IMAGE_BYTES = 1_500_000; // 1.5 MB per embedded slide image

export interface ParsedPptSlide {
  slideNumber: number;
  title: string;
  bullets: string[];
  rawText: string;
  speakerNotes: string;
  images: string[];
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    });
}

function extractParagraphsFromXml(xml: string): string[] {
  const paragraphs: string[] = [];
  const pRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRegex.exec(xml)) !== null) {
    const pBody = pMatch[1];
    const tRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g;
    let tMatch: RegExpExecArray | null;
    const chunks: string[] = [];
    while ((tMatch = tRegex.exec(pBody)) !== null) {
      chunks.push(decodeXmlEntities(tMatch[1]));
    }
    const line = chunks.join('').replace(/\s+/g, ' ').trim();
    if (line) paragraphs.push(line);
  }
  return paragraphs;
}

function extractSlideTitleAndBullets(slideXml: string, slideNumber: number): {
  title: string;
  bullets: string[];
  rawText: string;
} {
  let detectedTitle = '';
  const bodyLines: string[] = [];

  // Inspect each shape (<p:sp>) to separate title placeholder from body text
  const spRegex = /<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/g;
  let spMatch: RegExpExecArray | null;
  let foundAnyShape = false;

  while ((spMatch = spRegex.exec(slideXml)) !== null) {
    foundAnyShape = true;
    const spXml = spMatch[1];
    const paras = extractParagraphsFromXml(spXml);
    if (paras.length === 0) continue;

    const isTitlePlaceholder = /<p:ph\b[^>]*type="(?:title|ctrTitle)"/i.test(spXml);
    const isFooterOrSlideNum = /<p:ph\b[^>]*type="(?:sldNum|ftr|dt)"/i.test(spXml);
    if (isFooterOrSlideNum) continue;

    if (isTitlePlaceholder && !detectedTitle) {
      detectedTitle = paras.join(' — ').slice(0, 140);
    } else {
      bodyLines.push(...paras);
    }
  }

  // Also extract text from tables (<a:tbl>) or SmartArt / grouped text if not captured above
  const tblRegex = /<a:tbl\b[^>]*>([\s\S]*?)<\/a:tbl>/g;
  let tblMatch: RegExpExecArray | null;
  while ((tblMatch = tblRegex.exec(slideXml)) !== null) {
    const trRegex = /<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g;
    let trMatch: RegExpExecArray | null;
    while ((trMatch = trRegex.exec(tblMatch[1])) !== null) {
      const cells: string[] = [];
      const tcRegex = /<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/g;
      let tcMatch: RegExpExecArray | null;
      while ((tcMatch = tcRegex.exec(trMatch[1])) !== null) {
        const cellText = extractParagraphsFromXml(tcMatch[1]).join(' ');
        if (cellText) cells.push(cellText);
      }
      if (cells.length > 0) bodyLines.push(cells.join(' | '));
    }
  }

  if (!foundAnyShape && bodyLines.length === 0) {
    const fallback = extractParagraphsFromXml(slideXml);
    bodyLines.push(...fallback);
  }

  // Deduplicate adjacent identical lines
  const cleanLines = bodyLines.filter((line, idx) => idx === 0 || line !== bodyLines[idx - 1]);

  if (!detectedTitle && cleanLines.length > 0) {
    detectedTitle = cleanLines.shift()!.slice(0, 140);
  }

  const finalTitle = detectedTitle || `Slide ${slideNumber}`;
  const rawText = [finalTitle, ...cleanLines].join('\n');
  return {
    title: finalTitle,
    bullets: cleanLines.slice(0, 24),
    rawText,
  };
}

function getMimeForMediaExt(ext: string): string | null {
  switch (ext.toLowerCase()) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    default:
      return null;
  }
}

async function parsePptxBuffer(buffer: Buffer, fileName: string): Promise<{
  title: string;
  slides: ParsedPptSlide[];
}> {
  const zip = await JSZip.loadAsync(buffer);
  const allPaths = Object.keys(zip.files);
  if (allPaths.length > MAX_ZIP_ENTRIES) {
    throw new Error(`Presentation archive has too many entries (${allPaths.length}). Maximum allowed is ${MAX_ZIP_ENTRIES}.`);
  }

  const slideFiles = allPaths
    .map((p) => {
      const match = p.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return match ? { path: p, num: Number(match[1]) } : null;
    })
    .filter((item): item is { path: string; num: number } => Boolean(item))
    .sort((a, b) => a.num - b.num)
    .slice(0, MAX_SLIDES);

  if (slideFiles.length === 0) {
    throw new Error('No slides found inside this .pptx file. Please check that it is a valid PowerPoint presentation.');
  }

  const slides: ParsedPptSlide[] = [];

  for (let i = 0; i < slideFiles.length; i++) {
    const sf = slideFiles[i];
    const slideXml = await zip.files[sf.path].async('string');
    const { title, bullets, rawText } = extractSlideTitleAndBullets(slideXml, i + 1);

    // Try matching speaker notes via rels or direct notesSlideN.xml
    let speakerNotes = '';
    const relsPath = `ppt/slides/_rels/slide${sf.num}.xml.rels`;
    const relsFile = zip.files[relsPath];
    let notesTarget = `ppt/notesSlides/notesSlide${sf.num}.xml`;
    const embeddedImages: string[] = [];

    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const relRegex = /<Relationship\b[^>]*Type="([^"]+)"[^>]*Target="([^"]+)"/g;
      let relMatch: RegExpExecArray | null;
      while ((relMatch = relRegex.exec(relsXml)) !== null) {
        const relType = relMatch[1];
        const rawTarget = relMatch[2];
        // Normalize relative path like ../media/image1.png
        const normalized = path.posix.normalize(path.posix.join('ppt/slides', rawTarget));
        if (normalized.startsWith('..')) continue;

        if (relType.includes('notesSlide')) {
          notesTarget = normalized;
        } else if (relType.includes('/image') && embeddedImages.length < 2) {
          const mediaEntry = zip.files[normalized];
          const ext = path.posix.extname(normalized);
          const mime = getMimeForMediaExt(ext);
          if (mediaEntry && mime) {
            try {
              const imgBuf = await mediaEntry.async('nodebuffer');
              if (imgBuf.byteLength > 0 && imgBuf.byteLength <= MAX_EMBEDDED_IMAGE_BYTES) {
                embeddedImages.push(`data:${mime};base64,${imgBuf.toString('base64')}`);
              }
            } catch {
              // Skip unreadable image asset safely
            }
          }
        }
      }
    }

    const notesFile = zip.files[notesTarget];
    if (notesFile) {
      try {
        const notesXml = await notesFile.async('string');
        const noteParas = extractParagraphsFromXml(notesXml).filter(
          (line) => !/^\d+$/.test(line.trim())
        );
        speakerNotes = noteParas.join('\n').slice(0, 2000);
      } catch {
        speakerNotes = '';
      }
    }

    slides.push({
      slideNumber: i + 1,
      title,
      bullets,
      rawText,
      speakerNotes,
      images: embeddedImages,
    });
  }

  const deckTitle = path.basename(fileName, path.extname(fileName)) || slides[0]?.title || 'Presentation';
  return { title: deckTitle, slides };
}

function parseLegacyPptBestEffort(buffer: Buffer, fileName: string): {
  title: string;
  slides: ParsedPptSlide[];
} {
  // Legacy binary .ppt (OLE2) stores UTF-16LE and ASCII text runs inside PowerPoint Document stream
  const utf16Text = buffer.toString('utf16le');
  const asciiMatches = buffer
    .toString('latin1')
    .match(/[A-Za-z0-9][A-Za-z0-9 ,.;:()?!%+\-=/'"°]{7,}/g) || [];
  const utf16Matches = utf16Text.match(/[A-Za-z0-9][A-Za-z0-9 ,.;:()?!%+\-=/'"°]{7,}/g) || [];

  const noisePatterns = /^(PowerPoint|Microsoft|Arial|Calibri|Times New Roman|Cambria|Default Design|Click to edit|Root Entry|Current User|DocumentSummary|SummaryInformation|Slide Master)/i;

  const combined = [...utf16Matches, ...asciiMatches]
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 6 && s.length <= 240 && !noisePatterns.test(s) && /[a-zA-Z]{3,}/.test(s));

  const uniqueLines: string[] = [];
  const seen = new Set<string>();
  for (const line of combined) {
    const key = line.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      uniqueLines.push(line);
    }
    if (uniqueLines.length >= 120) break;
  }

  if (uniqueLines.length === 0) {
    throw new Error(
      'This legacy .ppt binary file uses an encrypted or graphics-only format. Please save it as .pptx in PowerPoint / Google Slides and upload again.'
    );
  }

  // Group extracted lines into readable slides of ~6 lines each
  const slides: ParsedPptSlide[] = [];
  const chunkSize = 6;
  for (let i = 0; i < uniqueLines.length && slides.length < MAX_SLIDES; i += chunkSize) {
    const chunk = uniqueLines.slice(i, i + chunkSize);
    const title = chunk[0] || `Slide ${slides.length + 1}`;
    const bullets = chunk.slice(1);
    slides.push({
      slideNumber: slides.length + 1,
      title,
      bullets,
      rawText: chunk.join('\n'),
      speakerNotes: '',
      images: [],
    });
  }

  const deckTitle = path.basename(fileName, path.extname(fileName)) || 'Presentation';
  return { title: deckTitle, slides };
}

function parseOutlineTextToSlides(text: string, fileName: string): {
  title: string;
  slides: ParsedPptSlide[];
} {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    throw new Error('The uploaded outline file is empty.');
  }

  let sections: string[] = [];
  if (/\n---+\n/.test(normalized)) {
    sections = normalized.split(/\n---+\n/);
  } else if (/^#{1,2}\s+/m.test(normalized)) {
    sections = normalized.split(/(?=^#{1,2}\s+)/m);
  } else {
    sections = normalized.split(/\n{2,}/);
  }

  const slides: ParsedPptSlide[] = sections
    .map((sec) => sec.trim())
    .filter(Boolean)
    .slice(0, MAX_SLIDES)
    .map((sec, idx) => {
      const lines = sec
        .split('\n')
        .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*•]\s*/, '').trim())
        .filter(Boolean);
      const title = lines[0] || `Slide ${idx + 1}`;
      const bullets = lines.slice(1, 18);
      return {
        slideNumber: idx + 1,
        title,
        bullets,
        rawText: lines.join('\n'),
        speakerNotes: '',
        images: [],
      };
    });

  const deckTitle = path.basename(fileName, path.extname(fileName)) || 'Presentation';
  return { title: deckTitle, slides };
}

// =========================================================================
// POST /api/ppt/parse — Parse local .pptx, .ppt, .txt, .md files into slides
// =========================================================================
pptRouter.post(
  '/parse',
  express.json({ limit: '30mb' }),
  pptParseLimiter,
  async (req, res) => {
    try {
      const { fileName, dataBase64 } = req.body || {};
      if (!fileName || typeof fileName !== 'string' || !dataBase64 || typeof dataBase64 !== 'string') {
        return res.status(400).json({ error: 'fileName and base64 file data are required.' });
      }

      const safeFileName = path.basename(fileName).slice(0, 160);
      const ext = path.extname(safeFileName).toLowerCase();
      const allowedExts = new Set(['.pptx', '.ppt', '.txt', '.md']);
      if (!allowedExts.has(ext)) {
        return res.status(400).json({
          error: 'Unsupported file type. Upload .pptx, .ppt, .txt, .md, or slide images (.png, .jpg, .webp).',
        });
      }

      const cleanedBase64 = dataBase64.replace(/^data:[^;]+;base64,/, '');
      const buffer = Buffer.from(cleanedBase64, 'base64');
      if (buffer.byteLength === 0) {
        return res.status(400).json({ error: 'Uploaded file is empty.' });
      }
      if (buffer.byteLength > MAX_PPT_BYTES) {
        return res.status(413).json({ error: 'File exceeds the 20 MB maximum size limit.' });
      }

      let parsed: { title: string; slides: ParsedPptSlide[] };
      if (ext === '.pptx') {
        parsed = await parsePptxBuffer(buffer, safeFileName);
      } else if (ext === '.ppt') {
        parsed = parseLegacyPptBestEffort(buffer, safeFileName);
      } else {
        parsed = parseOutlineTextToSlides(buffer.toString('utf8'), safeFileName);
      }

      return res.json({
        title: parsed.title,
        fileName: safeFileName,
        totalSlides: parsed.slides.length,
        slides: parsed.slides,
      });
    } catch (err: any) {
      return res.status(400).json({
        error: err?.message || 'Could not parse the uploaded presentation.',
      });
    }
  }
);

// =========================================================================
// POST /api/ppt/explain — Multimodal AI PPT Slide Explainer (Gemini)
// =========================================================================
pptRouter.post(
  '/explain',
  express.json({ limit: '15mb' }),
  optionalAuth,
  pptExplainLimiter,
  async (req: AuthedRequest, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      }

      const {
        action = 'explain_slide',
        slideNumber = 1,
        totalSlides = 1,
        slideTitle = '',
        slideText = '',
        speakerNotes = '',
        allSlidesOutline = '',
        language = 'English',
        customQuestion = '',
        imageBase64 = '',
      } = req.body || {};

      const actionPrompts: Record<string, string> = {
        explain_slide:
          'Explain this presentation slide thoroughly and clearly as an expert teacher. Break down every concept, define any technical terms, and explain any diagrams, equations, or teacher annotations visible on the slide.',
        speaker_script:
          'Write a natural, engaging spoken teacher presentation script for this slide so a teacher can explain it live to students in 60–90 seconds, including a hook, smooth transitions, and what to point out on the slide.',
        simple_language:
          'Explain this slide in very simple, beginner-friendly language using short sentences and an easy everyday analogy so even a struggling student immediately understands.',
        examples:
          'Provide 3–4 concrete real-world examples, worked illustrations, or practical applications directly connected to the concepts on this slide.',
        slide_quiz:
          'Create 4 quick formative check-for-understanding questions (mix of MCQ and short answer with correct answers) based specifically on this slide so the teacher can test student understanding immediately.',
        deck_summary:
          'Summarize the entire presentation deck or PDF textbook chapter coherently using the provided page outline. Show the logical story arc, core takeaways, and recommended revision points.',
        flashcards:
          'Generate 6 crisp revision flashcards based strictly on this textbook page or slide. Put each flashcard Front (term/concept question) as `question` and concise Back (definition/formula/answer) as `answer` inside the `questions` array, plus summarize key memory hooks in `keyPoints`.',
        solve_exercises:
          'Identify any textbook exercises, math problems, numericals, or review questions visible on this PDF page/slide and solve them step-by-step. Put each exercise and its complete worked solution in the `questions` array (`question` and `answer`), and list formulas/methods used in `keyPoints`.',
        custom_qa: `Answer the user's specific question about this slide or PDF page accurately, using both the extracted text and any handwritten annotations or drawings visible in the snapshot. Question: "${String(customQuestion).slice(0, 600)}"`,
      };

      const taskInstruction = actionPrompts[action] || actionPrompts.explain_slide;

      const contextText = [
        `Target Language: ${String(language).slice(0, 40)}`,
        `Slide ${Number(slideNumber)} of ${Number(totalSlides)}: ${String(slideTitle).slice(0, 200)}`,
        slideText ? `Extracted Slide Text:\n${String(slideText).slice(0, 4000)}` : '',
        speakerNotes ? `Original Speaker Notes:\n${String(speakerNotes).slice(0, 1500)}` : '',
        allSlidesOutline && action === 'deck_summary'
          ? `Complete Presentation Outline:\n${String(allSlidesOutline).slice(0, 8000)}`
          : allSlidesOutline
            ? `Deck Outline Context:\n${String(allSlidesOutline).slice(0, 2000)}`
            : '',
        `\nTask:\n${taskInstruction}`,
        `\nImportant: Respond entirely in ${String(language).slice(0, 40)}. Stay grounded in the actual slide content and visible annotations—do not invent unrelated topics.`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const parts: any[] = [];
      if (typeof imageBase64 === 'string' && imageBase64.length > 50) {
        const cleanedImg = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
        parts.push({
          inlineData: {
            mimeType: 'image/png',
            data: cleanedImg,
          },
        });
      }
      parts.push({ text: contextText });

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: { parts },
        config: {
          ...(SUPPORTS_THINKING_LEVEL ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              explanation: { type: Type.STRING },
              keyPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              teachingTips: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    answer: { type: Type.STRING },
                  },
                  required: ['question', 'answer'],
                },
              },
            },
            required: ['title', 'explanation', 'keyPoints', 'teachingTips', 'questions'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}');

      if (req.authUser?.uid) {
        logAiUsage(req.authUser.uid, req.authUser.role || 'user', `ppt_${action}`);
      }

      return res.json({
        title: parsed.title || slideTitle || `Slide ${slideNumber} Explanation`,
        explanation: parsed.explanation || '',
        keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints : [],
        teachingTips: Array.isArray(parsed.teachingTips) ? parsed.teachingTips : [],
        questions: Array.isArray(parsed.questions) ? parsed.questions : [],
        language,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'AI slide explanation failed. Please try again.',
      });
    }
  }
);

export { pptRouter };
