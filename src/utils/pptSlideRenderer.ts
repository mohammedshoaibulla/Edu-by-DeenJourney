import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { apiFetch, fileToBase64 } from '../lib/api';
import type { BoardPage, ImageElement } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedPptSlide {
  slideNumber: number;
  title: string;
  bullets: string[];
  rawText: string;
  speakerNotes: string;
  images: string[];
}

export interface LoadedPptDeck {
  title: string;
  fileName: string;
  slides: ParsedPptSlide[];
  pages: BoardPage[];
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Renders a parsed PPT slide into a crisp 1600x960 presentation slide image
 * so every SmartCanvas drawing, geometry, graph, highlighter, and laser tool
 * works cleanly on top of the slide without altering the original slide layout.
 */
export async function renderSlideToDataUrl(
  slide: ParsedPptSlide,
  deckTitle: string,
  totalSlides: number
): Promise<string> {
  const W = 1600;
  const H = 960;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Slide background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Subtle top accent band
  ctx.fillStyle = '#1D4ED8';
  ctx.fillRect(0, 0, W, 12);

  // Soft slide frame
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 22, W - 36, H - 44);

  // Header metadata bar
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(20, 24, W - 40, 64);
  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(20, 88);
  ctx.lineTo(W - 20, 88);
  ctx.stroke();

  // Deck title label (top-left)
  ctx.fillStyle = '#475569';
  ctx.font = '600 20px "Plus Jakarta Sans", Inter, system-ui, sans-serif';
  ctx.fillText(deckTitle.slice(0, 70), 56, 63);

  // Slide counter pill (top-right)
  const badgeText = `Slide ${slide.slideNumber} of ${totalSlides}`;
  ctx.font = '700 18px "IBM Plex Mono", monospace';
  const badgeW = ctx.measureText(badgeText).width + 32;
  ctx.fillStyle = '#EFF6FF';
  ctx.beginPath();
  ctx.roundRect(W - 56 - badgeW, 38, badgeW, 36, 8);
  ctx.fill();
  ctx.strokeStyle = '#BFDBFE';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#1D4ED8';
  ctx.fillText(badgeText, W - 40 - badgeW, 62);

  const hasImages = slide.images.length > 0;
  const isImageOnlySlide = hasImages && slide.bullets.length === 0 && /^Slide \d+$/i.test(slide.title);

  // If slide is purely an uploaded image (e.g. exported slide PNG/JPG), fit it cleanly full-bleed inside frame
  if (isImageOnlySlide) {
    try {
      const img = await loadHtmlImage(slide.images[0]);
      const availX = 48;
      const availY = 108;
      const availW = W - 96;
      const availH = H - 156;
      const scale = Math.min(availW / img.width, availH / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const drawX = availX + (availW - drawW) / 2;
      const drawY = availY + (availH - drawH) / 2;
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
      return canvas.toDataURL('image/png');
    } catch {
      // Fallback to standard text slide layout
    }
  }

  // Slide Title
  const contentMaxWidth = hasImages ? 920 : 1460;
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 44px "Plus Jakarta Sans", Inter, system-ui, sans-serif';
  const titleLines = wrapCanvasText(ctx, slide.title, contentMaxWidth).slice(0, 3);
  let cursorY = 158;
  for (const line of titleLines) {
    ctx.fillText(line, 64, cursorY);
    cursorY += 54;
  }

  // Accent divider under title
  ctx.fillStyle = '#2563EB';
  ctx.fillRect(64, cursorY - 26, 110, 5);
  cursorY += 26;

  // Bullet / paragraph content
  const bullets = slide.bullets.length > 0 ? slide.bullets : [];
  if (bullets.length > 0) {
    // Auto-scale font size slightly if slide has many bullets
    const fontSize = bullets.length > 9 ? 23 : bullets.length > 6 ? 26 : 30;
    const lineHeight = Math.round(fontSize * 1.48);
    ctx.font = `500 ${fontSize}px Inter, system-ui, sans-serif`;

    for (const bullet of bullets) {
      if (cursorY > H - 90) break;
      const wrapped = wrapCanvasText(ctx, bullet, contentMaxWidth - 44);
      // Bullet dot
      ctx.fillStyle = '#2563EB';
      ctx.beginPath();
      ctx.arc(76, cursorY - fontSize * 0.32, 5.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1E293B';
      for (const wLine of wrapped) {
        if (cursorY > H - 76) break;
        ctx.fillText(wLine, 98, cursorY);
        cursorY += lineHeight;
      }
      cursorY += 12;
    }
  } else if (!hasImages) {
    // Title-only cover slide styling
    ctx.fillStyle = '#64748B';
    ctx.font = '500 24px Inter, system-ui, sans-serif';
    ctx.fillText('Use the whiteboard tools to annotate, sketch diagrams, or ask AI to explain this slide.', 64, cursorY + 24);
  }

  // Render embedded slide images cleanly in the right column
  if (hasImages) {
    const colX = 1020;
    const colW = 520;
    const slotCount = Math.min(slide.images.length, 2);
    const slotH = slotCount === 1 ? 660 : 315;
    for (let i = 0; i < slotCount; i++) {
      try {
        const img = await loadHtmlImage(slide.images[i]);
        const slotY = 148 + i * (slotH + 28);
        // Card container
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.roundRect(colX, slotY, colW, slotH, 16);
        ctx.fill();
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2;
        ctx.stroke();

        const pad = 16;
        const scale = Math.min((colW - pad * 2) / img.width, (slotH - pad * 2) / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, colX + (colW - dw) / 2, slotY + (slotH - dh) / 2, dw, dh);
      } catch {
        // Ignore broken embedded image
      }
    }
  }

  // Subtle bottom footer hint
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 15px Inter, system-ui, sans-serif';
  ctx.fillText('EDU by DeenJourney Explain PPT • Annotate freely with pen, highlighter, shapes, ruler, compass & AI', 56, H - 36);

  return canvas.toDataURL('image/png');
}

export async function slidesToBoardPages(
  slides: ParsedPptSlide[],
  deckTitle: string,
  authorUid = 'ppt_importer'
): Promise<BoardPage[]> {
  const pages: BoardPage[] = [];
  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i];
    const dataUrl = await renderSlideToDataUrl(slide, deckTitle, slides.length);
    const bgEl: ImageElement = {
      id: `ppt_bg_slide_${slide.slideNumber}_${Date.now()}_${i}`,
      type: 'image',
      authorUid,
      color: '#0F172A',
      strokeWidth: 1,
      createdAt: Date.now(),
      x: 0,
      y: 0,
      width: 1600,
      height: 960,
      src: dataUrl,
    };
    pages.push({
      id: `ppt-page-${slide.slideNumber}-${Date.now()}-${i}`,
      title: `Slide ${slide.slideNumber}: ${slide.title.slice(0, 32)}`,
      elements: [bgEl],
    });
  }
  return pages;
}

/**
 * Renders a local PDF document (textbook chapters, notes, worksheets) directly in the browser
 * via pdfjs-dist into crisp 1600x960 whiteboard slides + extracts every page's text for Gemini AI.
 */
export async function loadLocalPdfFile(
  file: File,
  authorUid = 'pdf_importer'
): Promise<LoadedPptDeck> {
  if (file.size > 30 * 1024 * 1024) {
    throw new Error('PDF file exceeds 30 MB limit. Please upload a smaller chapter PDF.');
  }

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  const totalPages = Math.min(pdf.numPages, 30);
  if (totalPages === 0) {
    throw new Error('This PDF has no readable pages.');
  }

  const deckTitle = file.name.replace(/\.pdf$/i, '') || 'PDF Chapter';
  const slides: ParsedPptSlide[] = [];
  const pages: BoardPage[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });

    // Render crisp high-res page fitted onto a 1600x960 white board canvas
    const targetW = 1600;
    const targetH = 960;
    const pad = 24;
    const fitScale = Math.min((targetW - pad * 2) / baseViewport.width, (targetH - pad * 2) / baseViewport.height);
    const renderViewport = page.getViewport({ scale: Math.max(fitScale, 0.5) });

    const offscreen = document.createElement('canvas');
    offscreen.width = Math.round(renderViewport.width);
    offscreen.height = Math.round(renderViewport.height);
    const offCtx = offscreen.getContext('2d');
    if (offCtx) {
      offCtx.fillStyle = '#FFFFFF';
      offCtx.fillRect(0, 0, offscreen.width, offscreen.height);
      await page.render({ canvasContext: offCtx, viewport: renderViewport, canvas: offscreen } as any).promise;
    }

    const slideCanvas = document.createElement('canvas');
    slideCanvas.width = targetW;
    slideCanvas.height = targetH;
    const ctx = slideCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, targetW, targetH);
      const dx = Math.round((targetW - offscreen.width) / 2);
      const dy = Math.round((targetH - offscreen.height) / 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
      ctx.shadowBlur = 18;
      ctx.fillRect(dx, dy, offscreen.width, offscreen.height);
      ctx.shadowBlur = 0;
      ctx.drawImage(offscreen, dx, dy);
    }

    // Extract clean text layer for AI Explanations, Flashcards & Exercise Solving
    let rawText = '';
    try {
      const textContent = await page.getTextContent();
      rawText = textContent.items
        .map((item: any) => (typeof item?.str === 'string' ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 4000);
    } catch {
      rawText = '';
    }

    const firstSentence = rawText.split(/[.!?\n]/)[0]?.trim().slice(0, 72) || `Page ${pageNum}`;
    const dataUrl = slideCanvas.toDataURL('image/png');

    slides.push({
      slideNumber: pageNum,
      title: `Page ${pageNum}: ${firstSentence}`,
      bullets: rawText ? rawText.split(/(?<=[.!?])\s+/).slice(0, 8) : [],
      rawText: rawText || `PDF Page ${pageNum} of ${deckTitle}`,
      speakerNotes: '',
      images: [],
    });

    const bgEl: ImageElement = {
      id: `ppt_bg_pdf_${pageNum}_${Date.now()}`,
      type: 'image',
      authorUid,
      color: '#0F172A',
      strokeWidth: 1,
      createdAt: Date.now(),
      x: 0,
      y: 0,
      width: 1600,
      height: 960,
      src: dataUrl,
    };

    pages.push({
      id: `pdf-page-${pageNum}-${Date.now()}`,
      title: `Page ${pageNum}: ${firstSentence.slice(0, 28)}`,
      elements: [bgEl],
    });
  }

  return {
    title: deckTitle,
    fileName: file.name,
    slides,
    pages,
  };
}

/**
 * Loads one or more files selected from the user's local storage:
 * - PDF textbook / chapter / notes `.pdf` (rendered client-side with pdfjs-dist)
 * - PowerPoint `.pptx` or `.ppt` (parsed via `/api/ppt/parse`)
 * - Outline `.txt` or `.md` (parsed via `/api/ppt/parse`)
 * - One or multiple slide images `.png`, `.jpg`, `.jpeg`, `.webp`
 */
export async function loadLocalPptFiles(
  files: File[],
  authorUid = 'ppt_importer'
): Promise<LoadedPptDeck> {
  if (!files || files.length === 0) {
    throw new Error('Please choose a PDF, PowerPoint (.pptx), or slide images from your device.');
  }

  if (files[0].name.toLowerCase().endsWith('.pdf') || files[0].type === 'application/pdf') {
    return loadLocalPdfFile(files[0], authorUid);
  }

  const imageExts = ['.png', '.jpg', '.jpeg', '.webp'];
  const allAreImages = files.every((f) =>
    imageExts.some((ext) => f.name.toLowerCase().endsWith(ext))
  );

  if (allAreImages) {
    const sorted = [...files].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );
    const slides: ParsedPptSlide[] = [];
    for (let i = 0; i < Math.min(sorted.length, 40); i++) {
      const f = sorted[i];
      const dataUrl = await fileToBase64(f);
      slides.push({
        slideNumber: i + 1,
        title: `Slide ${i + 1}`,
        bullets: [],
        rawText: `Slide ${i + 1} (${f.name})`,
        speakerNotes: '',
        images: [dataUrl],
      });
    }
    const deckTitle = sorted.length === 1 ? sorted[0].name.replace(/\.[^.]+$/, '') : `Slide Deck (${sorted.length} Slides)`;
    const pages = await slidesToBoardPages(slides, deckTitle, authorUid);
    return {
      title: deckTitle,
      fileName: sorted[0].name,
      slides,
      pages,
    };
  }

  // Primary PPT/PPTX/TXT/MD upload
  const file = files[0];
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Presentation file is larger than 20 MB. Please choose a smaller .pptx file.');
  }

  const dataBase64 = await fileToBase64(file);
  const res = await apiFetch<{
    title: string;
    fileName: string;
    totalSlides: number;
    slides: ParsedPptSlide[];
  }>('/api/ppt/parse', {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      dataBase64,
    }),
  });

  const pages = await slidesToBoardPages(res.slides, res.title, authorUid);
  return {
    title: res.title,
    fileName: res.fileName,
    slides: res.slides,
    pages,
  };
}

export async function createSamplePptDeck(authorUid = 'ppt_sample'): Promise<LoadedPptDeck> {
  const title = 'Pythagorean Theorem & Right Triangles';
  const slides: ParsedPptSlide[] = [
    {
      slideNumber: 1,
      title: 'Pythagorean Theorem & Right Triangles',
      bullets: [
        'Objective: Understand the relationship between the three sides of a right-angled triangle.',
        'Key Formula: a² + b² = c² (where c is the hypotenuse opposite the 90° angle).',
        'Real-world uses: Architecture, navigation, ladders, and screen diagonal measurements.',
      ],
      rawText: 'Pythagorean Theorem & Right Triangles\na² + b² = c² where c is the hypotenuse opposite 90 degrees.',
      speakerNotes: 'Ask students to point out the 90 degree angle and identify the longest side before introducing the formula.',
      images: [],
    },
    {
      slideNumber: 2,
      title: 'Worked Example: Finding the Hypotenuse',
      bullets: [
        'Given a right triangle with legs a = 3 cm and b = 4 cm.',
        'Step 1: Square both legs → 3² = 9 and 4² = 16.',
        'Step 2: Add the squares → 9 + 16 = 25.',
        'Step 3: Take the square root → c = √25 = 5 cm.',
        'Classic Pythagorean Triples: (3, 4, 5), (5, 12, 13), and (8, 15, 17).',
      ],
      rawText: 'Worked Example: a = 3 cm, b = 4 cm. a² + b² = c² -> 9 + 16 = 25 -> c = 5 cm.',
      speakerNotes: 'Use the Triangle shape or Ruler & Set Square tools right on this slide to draw the 3-4-5 triangle live!',
      images: [],
    },
    {
      slideNumber: 3,
      title: 'Practice Challenge for the Class',
      bullets: [
        'A 13-meter ladder leans against a vertical wall. Its base is 5 meters from the wall.',
        'Question: How high up the wall does the top of the ladder reach?',
        'Hint: Here c = 13 m and a = 5 m. Solve for b using b² = c² − a².',
        'Try sketching the ladder diagram right here and click SOLVE PROBLEM or Explain Slide!',
      ],
      rawText: 'Practice Challenge: 13m ladder, base 5m from wall. Solve for height b using b² = 13² - 5².',
      speakerNotes: 'Give students 2 minutes to attempt before demonstrating on the slide with highlighter and AI Math Solver.',
      images: [],
    },
  ];
  const pages = await slidesToBoardPages(slides, title, authorUid);
  return {
    title,
    fileName: 'Pythagorean_Theorem_Demo.pptx',
    slides,
    pages,
  };
}
