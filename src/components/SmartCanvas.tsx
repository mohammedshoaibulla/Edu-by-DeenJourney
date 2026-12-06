import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type {
  BoardElement,
  BoardSurface,
  DrawingTool,
  GeometryToolState,
  LaserTrailPoint,
  ParticipantPresence,
  Point,
} from '../types';
import { recognizeSmartShape } from '../utils/shapeRecognition';

export interface SmartCanvasHandle {
  exportPngDataUrl: () => string;
  exportJpgDataUrl: () => string;
  exportThumbnailDataUrl: () => string;
  captureVideoStream: (fps?: number) => MediaStream | null;
  resetView: () => void;
}

interface SmartCanvasProps {
  elements: BoardElement[];
  surface: BoardSurface;
  customBgColor: string;
  activeTool: DrawingTool;
  color: string;
  fillColor?: string;
  stickyNoteColor?: string;
  strokeWidth: number;
  opacity?: number;
  smartShapeEnabled: boolean;
  snapToGrid?: boolean;
  canDraw: boolean;
  currentUid: string;
  remoteCursors: Map<string, ParticipantPresence>;
  laserTrails: LaserTrailPoint[];
  geometryTools?: GeometryToolState;
  onGeometryToolsChange?: (next: GeometryToolState) => void;
  selectedId?: string | null;
  onSelectElement?: (id: string | null) => void;
  onAddElement: (
    element: BoardElement,
    snapInfo?: { label: string; originalFreehand: BoardElement }
  ) => void;
  onUpdateElement: (element: BoardElement) => void;
  onDeleteElement: (elementId: string) => void;
  onCursorMove?: (point: Point) => void;
  onLaserPoint?: (point: Point) => void;
  onPermissionBlocked?: () => void;
}

const LOGICAL_WIDTH = 1600;
const LOGICAL_HEIGHT = 960;
const RENDER_SCALE = 2; // Crisp 2x Retina backing canvas (3200x1920)
const PX_PER_UNIT = 32;

export function isDarkBoardSurface(surface: BoardSurface, customBgColor: string): boolean {
  if (surface === 'blackboard-green' || surface === 'blackboard-slate' || surface === 'blueboard') {
    return true;
  }
  if (surface === 'custom') {
    const hex = (customBgColor || '#FFFFFF').replace('#', '');
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.45;
    }
  }
  return false;
}

function getBoardFillColor(surface: BoardSurface, customBgColor: string): string {
  switch (surface) {
    case 'blackboard-green':
      return '#1D3228';
    case 'blackboard-slate':
      return '#1E232A';
    case 'blueboard':
      return '#163156';
    case 'custom':
      return customBgColor || '#FFFFFF';
    default:
      return '#FFFFFF';
  }
}

function drawSurfaceBackground(
  ctx: CanvasRenderingContext2D,
  surface: BoardSurface,
  customBgColor: string
) {
  ctx.fillStyle = getBoardFillColor(surface, customBgColor);
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  if (surface === 'blackboard-green' || surface === 'blackboard-slate' || surface === 'blueboard') {
    const grad = ctx.createRadialGradient(
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.45,
      120,
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.5,
      LOGICAL_WIDTH * 0.72
    );
    grad.addColorStop(0, 'rgba(255,255,255,0.04)');
    grad.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  } else if (surface === 'graph' || surface === 'coordinate') {
    ctx.save();
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= LOGICAL_WIDTH; x += PX_PER_UNIT) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LOGICAL_HEIGHT);
    }
    for (let y = 0; y <= LOGICAL_HEIGHT; y += PX_PER_UNIT) {
      ctx.moveTo(0, y);
      ctx.lineTo(LOGICAL_WIDTH, y);
    }
    ctx.stroke();

    ctx.strokeStyle = '#CBD5E1';
    ctx.beginPath();
    for (let x = 0; x <= LOGICAL_WIDTH; x += PX_PER_UNIT * 5) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LOGICAL_HEIGHT);
    }
    for (let y = 0; y <= LOGICAL_HEIGHT; y += PX_PER_UNIT * 5) {
      ctx.moveTo(0, y);
      ctx.lineTo(LOGICAL_WIDTH, y);
    }
    ctx.stroke();

    if (surface === 'coordinate') {
      const ox = LOGICAL_WIDTH / 2;
      const oy = LOGICAL_HEIGHT / 2;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, oy);
      ctx.lineTo(LOGICAL_WIDTH, oy);
      ctx.moveTo(ox, 0);
      ctx.lineTo(ox, LOGICAL_HEIGHT);
      ctx.stroke();

      ctx.fillStyle = '#475569';
      ctx.font = '500 12px "IBM Plex Mono", monospace';
      for (let i = -20; i <= 20; i += 2) {
        if (i === 0) continue;
        const px = ox + i * PX_PER_UNIT;
        if (px > 20 && px < LOGICAL_WIDTH - 20) {
          ctx.fillText(String(i), px - 6, oy + 16);
        }
      }
      for (let j = -12; j <= 12; j += 2) {
        if (j === 0) continue;
        const py = oy - j * PX_PER_UNIT;
        if (py > 20 && py < LOGICAL_HEIGHT - 20) {
          ctx.fillText(String(j), ox + 8, py + 4);
        }
      }
      ctx.fillText('X', LOGICAL_WIDTH - 24, oy - 10);
      ctx.fillText('Y', ox + 10, 20);
    }
    ctx.restore();
  } else if (surface === 'dots') {
    ctx.save();
    ctx.fillStyle = '#CBD5E1';
    for (let x = 28; x < LOGICAL_WIDTH; x += 28) {
      for (let y = 28; y < LOGICAL_HEIGHT; y += 28) {
        ctx.beginPath();
        ctx.arc(x, y, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  } else if (surface === 'ruled') {
    ctx.save();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = 64; y < LOGICAL_HEIGHT; y += 38) {
      ctx.moveTo(0, y);
      ctx.lineTo(LOGICAL_WIDTH, y);
    }
    ctx.stroke();
    ctx.strokeStyle = '#FECACA';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(96, 0);
    ctx.lineTo(96, LOGICAL_HEIGHT);
    ctx.stroke();
    ctx.restore();
  }
}

function drawTexturedStroke(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  color: string,
  width: number,
  grainMode: 'chalk' | 'pencil'
) {
  if (points.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = grainMode === 'chalk' ? 0.72 : 0.65;
  ctx.lineWidth = grainMode === 'chalk' ? width * 1.45 : Math.max(1, width * 0.75);
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i++) {
    const mx = (points[i].x + points[i + 1].x) / 2;
    const my = (points[i].y + points[i + 1].y) / 2;
    ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
  }
  ctx.lineTo(points[points.length - 1].x, points[points.length - 1].y);
  ctx.stroke();

  ctx.fillStyle = color;
  const spread = grainMode === 'chalk' ? width * 1.6 : width * 0.9;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const seed = Math.abs(Math.sin(p.x * 12.9898 + p.y * 78.233) * 43758.5453);
    const f1 = seed - Math.floor(seed);
    const f2 = seed * 1.7 - Math.floor(seed * 1.7);
    ctx.globalAlpha = grainMode === 'chalk' ? 0.25 + f1 * 0.45 : 0.18 + f1 * 0.3;
    ctx.fillRect(
      p.x + (f1 - 0.5) * spread,
      p.y + (f2 - 0.5) * spread,
      Math.max(1, width * 0.28),
      Math.max(1, width * 0.28)
    );
  }
  ctx.restore();
}

function drawPolygonPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  sides: number,
  isStar: boolean
) {
  ctx.beginPath();
  const count = isStar ? sides * 2 : sides;
  for (let i = 0; i < count; i++) {
    const rad = isStar && i % 2 === 1 ? r * 0.45 : r;
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / count;
    const x = cx + rad * Math.cos(angle);
    const y = cy + rad * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function draw3DShape(
  ctx: CanvasRenderingContext2D,
  kind: 'cube' | 'cylinder' | 'cone' | 'sphere' | 'pyramid',
  x: number,
  y: number,
  s: number,
  color: string,
  strokeWidth: number
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = strokeWidth;
  const off = s * 0.32;

  if (kind === 'cube') {
    ctx.strokeRect(x, y + off, s, s);
    ctx.strokeRect(x + off, y, s, s);
    ctx.beginPath();
    ctx.moveTo(x, y + off);
    ctx.lineTo(x + off, y);
    ctx.moveTo(x + s, y + off);
    ctx.lineTo(x + s + off, y);
    ctx.moveTo(x, y + off + s);
    ctx.lineTo(x + off, y + s);
    ctx.moveTo(x + s, y + off + s);
    ctx.lineTo(x + s + off, y + s);
    ctx.stroke();
  } else if (kind === 'cylinder') {
    const rx = s * 0.5;
    const ry = s * 0.18;
    const cx = x + rx;
    ctx.beginPath();
    ctx.ellipse(cx, y + ry, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y + ry);
    ctx.lineTo(x, y + s);
    ctx.moveTo(x + s, y + ry);
    ctx.lineTo(x + s, y + s);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, y + s, rx, ry, 0, 0, Math.PI);
    ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.ellipse(cx, y + s, rx, ry, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  } else if (kind === 'cone') {
    const rx = s * 0.5;
    const ry = s * 0.18;
    const cx = x + rx;
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(x, y + s);
    ctx.moveTo(cx, y);
    ctx.lineTo(x + s, y + s);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, y + s, rx, ry, 0, 0, Math.PI);
    ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.ellipse(cx, y + s, rx, ry, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  } else if (kind === 'sphere') {
    const r = s * 0.55;
    const cx = x + r;
    const cy = y + r;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.3, 0, 0, Math.PI);
    ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.3, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  } else if (kind === 'pyramid') {
    const apex = { x: x + s * 0.55, y };
    const b1 = { x, y: y + s };
    const b2 = { x: x + s * 0.78, y: y + s };
    const b3 = { x: x + s * 1.1, y: y + s * 0.72 };
    const b4 = { x: x + s * 0.32, y: y + s * 0.72 };
    ctx.beginPath();
    ctx.moveTo(apex.x, apex.y);
    ctx.lineTo(b1.x, b1.y);
    ctx.lineTo(b2.x, b2.y);
    ctx.lineTo(b3.x, b3.y);
    ctx.closePath();
    ctx.moveTo(apex.x, apex.y);
    ctx.lineTo(b2.x, b2.y);
    ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(b1.x, b1.y);
    ctx.lineTo(b4.x, b4.y);
    ctx.lineTo(b3.x, b3.y);
    ctx.moveTo(apex.x, apex.y);
    ctx.lineTo(b4.x, b4.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGeometryOverlays(ctx: CanvasRenderingContext2D, tools?: GeometryToolState) {
  if (!tools) return;

  // Interactive Ruler
  if (tools.ruler.active) {
    ctx.save();
    ctx.translate(tools.ruler.x, tools.ruler.y);
    ctx.rotate((tools.ruler.angle * Math.PI) / 180);
    const w = 480;
    const h = 64;
    ctx.fillStyle = 'rgba(254, 249, 195, 0.85)';
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#78350F';
    ctx.strokeStyle = '#78350F';
    ctx.font = '500 10px "IBM Plex Mono", monospace';
    for (let px = 16; px <= w - 16; px += 8) {
      const unitIdx = (px - 16) / PX_PER_UNIT;
      const isMajor = Math.abs(unitIdx - Math.round(unitIdx)) < 0.01;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, isMajor ? 22 : 11);
      ctx.stroke();
      if (isMajor) {
        ctx.fillText(String(Math.round(unitIdx)), px - 3, 35);
      }
    }
    ctx.restore();
  }

  // Interactive Protractor (180° arc)
  if (tools.protractor.active) {
    ctx.save();
    const { x, y } = tools.protractor;
    const r = 165;
    ctx.fillStyle = 'rgba(219, 234, 254, 0.48)';
    ctx.strokeStyle = '#1D4ED8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1E3A8A';
    ctx.font = '500 10px "IBM Plex Mono", monospace';
    for (let deg = 0; deg <= 180; deg += 10) {
      const rad = Math.PI + (deg * Math.PI) / 180;
      const inner = deg % 30 === 0 ? r - 18 : r - 10;
      ctx.beginPath();
      ctx.moveTo(x + inner * Math.cos(rad), y + inner * Math.sin(rad));
      ctx.lineTo(x + r * Math.cos(rad), y + r * Math.sin(rad));
      ctx.stroke();
      if (deg % 30 === 0) {
        ctx.fillText(
          `${deg}°`,
          x + (r - 34) * Math.cos(rad) - 9,
          y + (r - 34) * Math.sin(rad) + 4
        );
      }
    }
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Interactive Compass preview circle
  if (tools.compass.active) {
    ctx.save();
    const { cx, cy, radius } = tools.compass;
    ctx.strokeStyle = '#047857';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.stroke();
    ctx.fillStyle = '#047857';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 12px "IBM Plex Mono", monospace';
    ctx.fillText(`Compass r = ${(radius / PX_PER_UNIT).toFixed(2)} u`, cx + 10, cy - 8);
    ctx.restore();
  }

  // Interactive Set Square (30°-60°-90°)
  if (tools.setSquare.active) {
    ctx.save();
    ctx.translate(tools.setSquare.x, tools.setSquare.y);
    ctx.rotate((tools.setSquare.angle * Math.PI) / 180);
    ctx.fillStyle = 'rgba(209, 250, 229, 0.5)';
    ctx.strokeStyle = '#047857';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(220, 0);
    ctx.lineTo(0, -340);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#065F46';
    ctx.font = '500 11px "IBM Plex Mono", monospace';
    ctx.fillText('90°', 10, -10);
    ctx.fillText('60°', 178, -10);
    ctx.fillText('30°', 8, -295);
    ctx.restore();
  }
}

const imageCache = new Map<string, HTMLImageElement>();

function drawElement(
  ctx: CanvasRenderingContext2D,
  el: BoardElement,
  isSelected: boolean,
  isDarkBoard: boolean,
  onImageLoaded: () => void
) {
  ctx.save();
  ctx.strokeStyle = el.color;
  ctx.fillStyle = el.color;
  ctx.lineWidth = el.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (el.type === 'highlighter') {
    ctx.globalAlpha = Math.min(0.35, el.opacity ?? 0.32);
    ctx.lineWidth = Math.max(18, el.strokeWidth * 4.5);
  } else if (el.type === 'marker') {
    ctx.globalAlpha = el.opacity ?? 0.88;
    ctx.lineWidth = Math.max(8, el.strokeWidth * 2.2);
  } else if (el.opacity !== undefined) {
    ctx.globalAlpha = el.opacity;
  }

  switch (el.type) {
    case 'chalk':
      drawTexturedStroke(ctx, el.points, el.color, el.strokeWidth, 'chalk');
      break;

    case 'pencil':
      drawTexturedStroke(ctx, el.points, el.color, el.strokeWidth, 'pencil');
      break;

    case 'freehand':
    case 'marker':
    case 'highlighter': {
      if (el.points.length === 1) {
        ctx.beginPath();
        ctx.arc(el.points[0].x, el.points[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (el.points.length > 1) {
        ctx.beginPath();
        ctx.moveTo(el.points[0].x, el.points[0].y);
        for (let i = 1; i < el.points.length - 1; i++) {
          const mx = (el.points[i].x + el.points[i + 1].x) / 2;
          const my = (el.points[i].y + el.points[i + 1].y) / 2;
          ctx.quadraticCurveTo(el.points[i].x, el.points[i].y, mx, my);
        }
        ctx.lineTo(el.points[el.points.length - 1].x, el.points[el.points.length - 1].y);
        ctx.stroke();
      }
      break;
    }

    case 'circle': {
      ctx.beginPath();
      ctx.arc(el.cx, el.cy, Math.max(2, el.r), 0, Math.PI * 2);
      if (el.fill && el.fill !== 'transparent') {
        ctx.fillStyle = el.fill;
        ctx.fill();
      }
      ctx.stroke();
      if (el.showMeasurements || isSelected) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(el.cx, el.cy);
        ctx.lineTo(el.cx + el.r, el.cy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = el.color;
        ctx.beginPath();
        ctx.arc(el.cx, el.cy, 3.5, 0, Math.PI * 2);
        ctx.fill();
        const rU = (el.r / PX_PER_UNIT).toFixed(1);
        const dU = ((el.r * 2) / PX_PER_UNIT).toFixed(1);
        ctx.font = '500 12px "IBM Plex Mono", monospace';
        ctx.fillText(`r=${rU}u  d=${dU}u`, el.cx + 8, el.cy - 8);
        ctx.restore();
      }
      break;
    }

    case 'ellipse': {
      ctx.beginPath();
      ctx.ellipse(el.cx, el.cy, Math.max(2, el.rx), Math.max(2, el.ry), 0, 0, Math.PI * 2);
      if (el.fill && el.fill !== 'transparent') {
        ctx.fillStyle = el.fill;
        ctx.fill();
      }
      ctx.stroke();
      break;
    }

    case 'rect':
    case 'square': {
      if (el.fill && el.fill !== 'transparent') {
        ctx.fillStyle = el.fill;
        ctx.fillRect(el.x, el.y, el.width, el.height);
      }
      ctx.strokeRect(el.x, el.y, el.width, el.height);
      if (el.showMeasurements || isSelected) {
        ctx.save();
        ctx.fillStyle = el.color;
        ctx.font = '500 12px "IBM Plex Mono", monospace';
        const wU = (Math.abs(el.width) / PX_PER_UNIT).toFixed(1);
        const hU = (Math.abs(el.height) / PX_PER_UNIT).toFixed(1);
        ctx.fillText(`${wU}u × ${hU}u`, el.x + 6, el.y - 8);
        ctx.restore();
      }
      break;
    }

    case 'triangle': {
      ctx.beginPath();
      ctx.moveTo(el.p1.x, el.p1.y);
      ctx.lineTo(el.p2.x, el.p2.y);
      ctx.lineTo(el.p3.x, el.p3.y);
      ctx.closePath();
      if (el.fill && el.fill !== 'transparent') {
        ctx.fillStyle = el.fill;
        ctx.fill();
      }
      ctx.stroke();
      break;
    }

    case 'polygon':
    case 'star': {
      drawPolygonPath(ctx, el.cx, el.cy, Math.max(4, el.r), el.sides || 5, el.type === 'star');
      if (el.fill && el.fill !== 'transparent') {
        ctx.fillStyle = el.fill;
        ctx.fill();
      }
      ctx.stroke();
      break;
    }

    case 'line':
    case 'arrow': {
      ctx.beginPath();
      ctx.moveTo(el.x1, el.y1);
      ctx.lineTo(el.x2, el.y2);
      ctx.stroke();
      if (el.type === 'arrow') {
        const angle = Math.atan2(el.y2 - el.y1, el.x2 - el.x1);
        const headLen = Math.max(12, el.strokeWidth * 3.8);
        ctx.beginPath();
        ctx.moveTo(el.x2, el.y2);
        ctx.lineTo(
          el.x2 - headLen * Math.cos(angle - Math.PI / 6),
          el.y2 - headLen * Math.sin(angle - Math.PI / 6)
        );
        ctx.moveTo(el.x2, el.y2);
        ctx.lineTo(
          el.x2 - headLen * Math.cos(angle + Math.PI / 6),
          el.y2 - headLen * Math.sin(angle + Math.PI / 6)
        );
        ctx.stroke();
      }
      break;
    }

    case 'curve': {
      ctx.beginPath();
      ctx.moveTo(el.x1, el.y1);
      ctx.quadraticCurveTo(el.cx, el.cy, el.x2, el.y2);
      ctx.stroke();
      break;
    }

    case 'text': {
      ctx.font = `500 ${el.fontSize}px "DM Sans", sans-serif`;
      ctx.textBaseline = 'top';
      el.text.split('\n').forEach((line, idx) => {
        ctx.fillText(line, el.x, el.y + idx * (el.fontSize * 1.35));
      });
      break;
    }

    case 'sticky': {
      ctx.save();
      ctx.fillStyle = el.noteColor || '#FEF3C7';
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(el.x, el.y, el.width, el.height, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.font = '500 15px "DM Sans", sans-serif';
      ctx.textBaseline = 'top';
      const words = el.text.split(' ');
      let line = '';
      let yCur = el.y + 16;
      const maxW = el.width - 28;
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxW && line) {
          ctx.fillText(line, el.x + 14, yCur);
          line = word;
          yCur += 21;
        } else {
          line = test;
        }
      }
      if (line) ctx.fillText(line, el.x + 14, yCur);
      ctx.restore();
      break;
    }

    case 'image': {
      let img = imageCache.get(el.src);
      if (!img) {
        img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = onImageLoaded;
        img.src = el.src;
        imageCache.set(el.src, img);
      }
      if (img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, el.x, el.y, el.width, el.height);
      } else {
        ctx.strokeStyle = '#94A3B8';
        ctx.strokeRect(el.x, el.y, el.width, el.height);
      }
      break;
    }

    case 'shape_3d': {
      draw3DShape(ctx, el.shapeKind, el.x, el.y, el.size, el.color, el.strokeWidth);
      break;
    }

    case 'graph_plot': {
      ctx.save();
      ctx.fillStyle = isDarkBoard ? '#0F172A' : '#FFFFFF';
      ctx.strokeStyle = isDarkBoard ? '#475569' : '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(el.x, el.y, el.width, el.height, 8);
      ctx.fill();
      ctx.stroke();

      const pad = 28;
      const gx = el.x + pad;
      const gy = el.y + 34;
      const gw = el.width - pad * 2;
      const gh = el.height - 54;

      const mapX = (x: number) => gx + ((x - el.xMin) / (el.xMax - el.xMin)) * gw;
      const mapY = (y: number) => gy + gh - ((y - el.yMin) / (el.yMax - el.yMin)) * gh;

      // Grid & axes
      ctx.strokeStyle = isDarkBoard ? '#1E293B' : '#F1F5F9';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 10; i++) {
        const lx = gx + (gw * i) / 10;
        const ly = gy + (gh * i) / 10;
        ctx.beginPath();
        ctx.moveTo(lx, gy);
        ctx.lineTo(lx, gy + gh);
        ctx.moveTo(gx, ly);
        ctx.lineTo(gx + gw, ly);
        ctx.stroke();
      }
      ctx.strokeStyle = isDarkBoard ? '#94A3B8' : '#334155';
      ctx.lineWidth = 1.5;
      const zeroX = mapX(0);
      const zeroY = mapY(0);
      ctx.beginPath();
      if (zeroY >= gy && zeroY <= gy + gh) {
        ctx.moveTo(gx, zeroY);
        ctx.lineTo(gx + gw, zeroY);
      }
      if (zeroX >= gx && zeroX <= gx + gw) {
        ctx.moveTo(zeroX, gy);
        ctx.lineTo(zeroX, gy + gh);
      }
      ctx.stroke();

      // Curve
      ctx.save();
      ctx.beginPath();
      ctx.rect(gx, gy, gw, gh);
      ctx.clip();
      ctx.strokeStyle = el.color || '#1D4ED8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      let started = false;
      for (const pt of el.samples) {
        if (!Number.isFinite(pt.y)) {
          started = false;
          continue;
        }
        const px = mapX(pt.x);
        const py = mapY(pt.y);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = isDarkBoard ? '#F8FAFC' : '#111827';
      ctx.font = '600 13px "IBM Plex Mono", monospace';
      ctx.fillText(`f(x) = ${el.expression}`, el.x + 14, el.y + 12);
      ctx.restore();
      break;
    }

    case 'diagram': {
      ctx.save();
      ctx.fillStyle = isDarkBoard ? '#111827' : '#FFFFFF';
      ctx.strokeStyle = isDarkBoard ? '#475569' : '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(el.x, el.y, el.width, el.height, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isDarkBoard ? '#F8FAFC' : '#111827';
      ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(el.title, el.x + 16, el.y + 14);

      const nodeMap = new Map(el.nodes.map((n) => [n.id, n]));
      // Draw edges
      ctx.strokeStyle = isDarkBoard ? '#93C5FD' : '#1D4ED8';
      ctx.lineWidth = 1.6;
      for (const edge of el.edges) {
        const a = nodeMap.get(edge.from);
        const b = nodeMap.get(edge.to);
        if (!a || !b) continue;
        const ax = el.x + a.x;
        const ay = el.y + a.y + 18;
        const bx = el.x + b.x;
        const by = el.y + b.y + 18;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        if (edge.label) {
          ctx.fillStyle = isDarkBoard ? '#CBD5E1' : '#4B5563';
          ctx.font = '400 11px "DM Sans", sans-serif';
          ctx.fillText(edge.label, (ax + bx) / 2, (ay + by) / 2 - 4);
        }
      }
      // Draw nodes
      for (const node of el.nodes) {
        const nx = el.x + node.x;
        const ny = el.y + node.y + 18;
        ctx.fillStyle = isDarkBoard ? '#1E293B' : '#EFF6FF';
        ctx.strokeStyle = '#1D4ED8';
        ctx.lineWidth = 1.5;
        if (node.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(nx, ny, 34, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.roundRect(nx - 62, ny - 20, 124, 40, 8);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = isDarkBoard ? '#F8FAFC' : '#1E3A8A';
        ctx.font = '600 12px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(node.label.slice(0, 22), nx, ny, 114);
      }
      ctx.restore();
      break;
    }

    case 'ai_note': {
      const padding = 16;
      const lineHeight = 22;
      const boxWidth = Math.max(320, el.width);
      const boxHeight = padding * 2 + 28 + el.lines.length * lineHeight;
      const cardBg = isDarkBoard ? '#111827' : '#FFFFFF';
      const borderCol =
        el.variant === 'correction' ? '#D97706' : el.variant === 'assistant' ? '#047857' : '#1D4ED8';
      const titleCol =
        el.variant === 'correction'
          ? isDarkBoard ? '#FBBF24' : '#B45309'
          : el.variant === 'assistant'
          ? isDarkBoard ? '#6EE7B7' : '#047857'
          : isDarkBoard ? '#93C5FD' : '#1D4ED8';
      const bodyCol = isDarkBoard ? '#F3F4F6' : '#111827';

      ctx.save();
      ctx.fillStyle = cardBg;
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(el.x, el.y, boxWidth, boxHeight, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = titleCol;
      ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(el.title, el.x + padding, el.y + padding);

      ctx.fillStyle = bodyCol;
      ctx.font = '400 13px "IBM Plex Mono", monospace';
      el.lines.forEach((line, idx) => {
        ctx.fillText(line, el.x + padding, el.y + padding + 26 + idx * lineHeight, boxWidth - padding * 2);
      });
      ctx.restore();
      break;
    }
  }

  if (isSelected) {
    const box = getElementBounds(el);
    if (box) {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#1D4ED8';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(box.minX - 6, box.minY - 6, box.width + 12, box.height + 12);
      ctx.setLineDash([]);
      // Draw crisp resize corner handles
      const corners = [
        { x: box.minX - 6, y: box.minY - 6 },
        { x: box.maxX + 6, y: box.minY - 6 },
        { x: box.minX - 6, y: box.maxY + 6 },
        { x: box.maxX + 6, y: box.maxY + 6 },
      ];
      for (const c of corners) {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#1D4ED8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.rect(c.x - 4.5, c.y - 4.5, 9, 9);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  ctx.restore();
}

function getElementBounds(el: BoardElement) {
  switch (el.type) {
    case 'freehand':
    case 'pencil':
    case 'marker':
    case 'chalk':
    case 'highlighter': {
      if (!el.points.length) return null;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of el.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
    }
    case 'circle':
    case 'polygon':
    case 'star':
      return { minX: el.cx - el.r, minY: el.cy - el.r, maxX: el.cx + el.r, maxY: el.cy + el.r, width: el.r * 2, height: el.r * 2 };
    case 'ellipse':
      return { minX: el.cx - el.rx, minY: el.cy - el.ry, maxX: el.cx + el.rx, maxY: el.cy + el.ry, width: el.rx * 2, height: el.ry * 2 };
    case 'rect':
    case 'square':
    case 'sticky':
    case 'image':
    case 'graph_plot':
    case 'diagram': {
      const minX = Math.min(el.x, el.x + el.width);
      const minY = Math.min(el.y, el.y + el.height);
      const width = Math.abs(el.width);
      const height = Math.abs(el.height);
      return { minX, minY, maxX: minX + width, maxY: minY + height, width, height };
    }
    case 'shape_3d':
      return { minX: el.x, minY: el.y, maxX: el.x + el.size * 1.4, maxY: el.y + el.size * 1.4, width: el.size * 1.4, height: el.size * 1.4 };
    case 'triangle': {
      const minX = Math.min(el.p1.x, el.p2.x, el.p3.x);
      const minY = Math.min(el.p1.y, el.p2.y, el.p3.y);
      const maxX = Math.max(el.p1.x, el.p2.x, el.p3.x);
      const maxY = Math.max(el.p1.y, el.p2.y, el.p3.y);
      return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
    }
    case 'line':
    case 'arrow':
    case 'curve': {
      const minX = Math.min(el.x1, el.x2);
      const minY = Math.min(el.y1, el.y2);
      const maxX = Math.max(el.x1, el.x2);
      const maxY = Math.max(el.y1, el.y2);
      return { minX, minY, maxX, maxY, width: Math.max(12, maxX - minX), height: Math.max(12, maxY - minY) };
    }
    case 'text': {
      const lines = el.text.split('\n');
      const maxLen = Math.max(...lines.map((l) => l.length), 1);
      const width = maxLen * el.fontSize * 0.62;
      const height = lines.length * el.fontSize * 1.35;
      return { minX: el.x, minY: el.y, maxX: el.x + width, maxY: el.y + height, width, height };
    }
    case 'ai_note': {
      const width = Math.max(320, el.width);
      const height = 32 + 28 + el.lines.length * 22;
      return { minX: el.x, minY: el.y, maxX: el.x + width, maxY: el.y + height, width, height };
    }
  }
}

function hitTestElement(el: BoardElement, pt: Point): boolean {
  const pad = Math.max(10, el.strokeWidth + 6);
  const b = getElementBounds(el);
  if (!b) return false;
  if (pt.x < b.minX - pad || pt.x > b.maxX + pad || pt.y < b.minY - pad || pt.y > b.maxY + pad) {
    return false;
  }
  if (
    el.type === 'freehand' ||
    el.type === 'pencil' ||
    el.type === 'marker' ||
    el.type === 'chalk' ||
    el.type === 'highlighter'
  ) {
    return el.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) <= pad);
  }
  return true;
}

function translateElement(el: BoardElement, dx: number, dy: number): BoardElement {
  switch (el.type) {
    case 'freehand':
    case 'pencil':
    case 'marker':
    case 'chalk':
    case 'highlighter':
      return { ...el, points: el.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
    case 'circle':
    case 'ellipse':
    case 'polygon':
    case 'star':
      return { ...el, cx: el.cx + dx, cy: el.cy + dy };
    case 'rect':
    case 'square':
    case 'text':
    case 'sticky':
    case 'image':
    case 'graph_plot':
    case 'shape_3d':
    case 'ai_note':
    case 'diagram':
      return { ...el, x: el.x + dx, y: el.y + dy };
    case 'triangle':
      return {
        ...el,
        p1: { x: el.p1.x + dx, y: el.p1.y + dy },
        p2: { x: el.p2.x + dx, y: el.p2.y + dy },
        p3: { x: el.p3.x + dx, y: el.p3.y + dy },
      };
    case 'line':
    case 'arrow':
      return { ...el, x1: el.x1 + dx, y1: el.y1 + dy, x2: el.x2 + dx, y2: el.y2 + dy };
    case 'curve':
      return {
        ...el,
        x1: el.x1 + dx,
        y1: el.y1 + dy,
        cx: el.cx + dx,
        cy: el.cy + dy,
        x2: el.x2 + dx,
        y2: el.y2 + dy,
      };
  }
}

function hitTestGeometryInstrument(
  tools: GeometryToolState | undefined,
  pt: Point
): 'ruler' | 'protractor' | 'compass' | 'setSquare' | null {
  if (!tools) return null;
  if (tools.compass.active) {
    const d = Math.hypot(pt.x - tools.compass.cx, pt.y - tools.compass.cy);
    if (d <= Math.max(40, tools.compass.radius * 0.45)) return 'compass';
  }
  if (tools.protractor.active) {
    const dx = pt.x - tools.protractor.x;
    const dy = pt.y - tools.protractor.y;
    if (dy <= 14 && dy >= -170 && Math.hypot(dx, dy) <= 170) return 'protractor';
  }
  if (tools.ruler.active) {
    const rad = (-tools.ruler.angle * Math.PI) / 180;
    const dx = pt.x - tools.ruler.x;
    const dy = pt.y - tools.ruler.y;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    if (lx >= -10 && lx <= 490 && ly >= -10 && ly <= 74) return 'ruler';
  }
  if (tools.setSquare.active) {
    const rad = (-tools.setSquare.angle * Math.PI) / 180;
    const dx = pt.x - tools.setSquare.x;
    const dy = pt.y - tools.setSquare.y;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    if (lx >= -10 && lx <= 260 && ly >= -250 && ly <= 10) return 'setSquare';
  }
  return null;
}

function hitTestResizeHandle(el: BoardElement, pt: Point): boolean {
  const box = getElementBounds(el);
  if (!box) return false;
  const corners = [
    { x: box.minX - 6, y: box.minY - 6 },
    { x: box.maxX + 6, y: box.minY - 6 },
    { x: box.minX - 6, y: box.maxY + 6 },
    { x: box.maxX + 6, y: box.maxY + 6 },
  ];
  return corners.some((c) => Math.hypot(pt.x - c.x, pt.y - c.y) <= 14);
}

function resizeElementToPoint(el: BoardElement, pt: Point): BoardElement {
  switch (el.type) {
    case 'circle':
    case 'polygon':
    case 'star':
      return { ...el, r: Math.max(16, Math.hypot(pt.x - el.cx, pt.y - el.cy)) };
    case 'ellipse':
      return {
        ...el,
        rx: Math.max(16, Math.abs(pt.x - el.cx)),
        ry: Math.max(16, Math.abs(pt.y - el.cy)),
      };
    case 'square': {
      const side = Math.max(24, Math.max(Math.abs(pt.x - el.x), Math.abs(pt.y - el.y)));
      return { ...el, width: side, height: side };
    }
    case 'rect':
    case 'sticky':
    case 'image':
    case 'graph_plot':
    case 'diagram':
      return {
        ...el,
        width: Math.max(60, pt.x - el.x),
        height: Math.max(48, pt.y - el.y),
      };
    case 'shape_3d':
      return { ...el, size: Math.max(48, Math.min(360, Math.hypot(pt.x - el.x, pt.y - el.y) * 0.7)) };
    case 'ai_note':
      return { ...el, width: Math.max(280, pt.x - el.x) };
    case 'text':
      return { ...el, fontSize: Math.max(14, Math.min(96, Math.round(Math.abs(pt.y - el.y) * 0.75))) };
    case 'line':
    case 'arrow':
      return { ...el, x2: pt.x, y2: pt.y };
    default:
      return el;
  }
}

export const SmartCanvas = forwardRef<SmartCanvasHandle, SmartCanvasProps>(function SmartCanvas(
  {
    elements,
    surface,
    customBgColor,
    activeTool,
    color,
    fillColor = 'transparent',
    stickyNoteColor = '#FEF3C7',
    strokeWidth,
    opacity = 1,
    smartShapeEnabled,
    snapToGrid = false,
    canDraw,
    currentUid,
    remoteCursors,
    laserTrails,
    geometryTools,
    onGeometryToolsChange,
    selectedId: controlledSelectedId,
    onSelectElement,
    onAddElement,
    onUpdateElement,
    onDeleteElement,
    onCursorMove,
    onLaserPoint,
    onPermissionBlocked,
  },
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [draftElement, setDraftElement] = useState<BoardElement | null>(null);
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);
  const [lassoPoints, setLassoPoints] = useState<Point[]>([]);
  const [, setRedrawTick] = useState(0);

  // Interactive Pan & Zoom Viewport
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);

  const [textInputPos, setTextInputPos] = useState<{
    logical: Point;
    screen: Point;
    mode: 'text' | 'sticky';
    editingId?: string;
  } | null>(null);
  const [textValue, setTextValue] = useState('');

  const isPointerDownRef = useRef(false);
  const startPointRef = useRef<Point | null>(null);
  const dragOriginRef = useRef<Point | null>(null);
  const draggingElRef = useRef<BoardElement | null>(null);
  const resizingElRef = useRef<BoardElement | null>(null);
  const draggingGeomRef = useRef<'ruler' | 'protractor' | 'compass' | 'setSquare' | null>(null);
  const panOriginRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  const lastCursorEmitRef = useRef(0);
  const lastLaserEmitRef = useRef(0);

  const selectedId = controlledSelectedId !== undefined ? controlledSelectedId : internalSelectedId;
  const setSelectedId = useCallback(
    (id: string | null) => {
      setInternalSelectedId(id);
      onSelectElement?.(id);
    },
    [onSelectElement]
  );

  useImperativeHandle(ref, () => ({
    exportPngDataUrl: () => canvasRef.current?.toDataURL('image/png') || '',
    exportJpgDataUrl: () => canvasRef.current?.toDataURL('image/jpeg', 0.92) || '',
    exportThumbnailDataUrl: () => {
      if (!canvasRef.current) return '';
      const thumb = document.createElement('canvas');
      thumb.width = 480;
      thumb.height = 288;
      const tCtx = thumb.getContext('2d');
      if (!tCtx) return '';
      tCtx.drawImage(canvasRef.current, 0, 0, thumb.width, thumb.height);
      return thumb.toDataURL('image/jpeg', 0.72);
    },
    captureVideoStream: (fps = 30) => {
      if (!canvasRef.current || typeof canvasRef.current.captureStream !== 'function') return null;
      return canvasRef.current.captureStream(fps);
    },
    resetView: () => {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    },
  }));

  const snapPt = useCallback(
    (pt: Point): Point => {
      if (!snapToGrid) return pt;
      const step = 16;
      return { x: Math.round(pt.x / step) * step, y: Math.round(pt.y / step) * step };
    },
    [snapToGrid]
  );

  const toLogicalPoint = useCallback((clientX: number, clientY: number): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
    };
  }, []);

  // Spacebar temporary hand pan
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !textInputPos &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        setSpacePressed(true);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [textInputPos]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);

    const isDark = isDarkBoardSurface(surface, customBgColor);
    drawSurfaceBackground(ctx, surface, customBgColor);

    const triggerRedraw = () => setRedrawTick((t) => t + 1);
    const activeTransformId = draggingElRef.current?.id || resizingElRef.current?.id;
    for (const el of elements) {
      if (activeTransformId && activeTransformId === el.id) continue;
      drawElement(ctx, el, el.id === selectedId, isDark, triggerRedraw);
    }
    if (draggingElRef.current) {
      drawElement(ctx, draggingElRef.current, true, isDark, triggerRedraw);
    }
    if (resizingElRef.current) {
      drawElement(ctx, resizingElRef.current, true, isDark, triggerRedraw);
    }
    if (draftElement && !draggingElRef.current && !resizingElRef.current) {
      drawElement(ctx, draftElement, false, isDark, triggerRedraw);
    }

    // Lasso outline
    if (lassoPoints.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#1D4ED8';
      ctx.fillStyle = 'rgba(29, 78, 216, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(lassoPoints[0].x, lassoPoints[0].y);
      lassoPoints.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Interactive geometry overlays (Draggable Ruler, Protractor, Compass, Set Square)
    drawGeometryOverlays(ctx, geometryTools);

    // Ephemeral laser pointer trails
    const now = Date.now();
    const freshLaser = laserTrails.filter((p) => now - p.createdAt < 1400);
    if (freshLaser.length > 0) {
      ctx.save();
      for (const lp of freshLaser) {
        const age = (now - lp.createdAt) / 1400;
        ctx.globalAlpha = Math.max(0, 1 - age) * 0.92;
        ctx.fillStyle = lp.color || '#DC2626';
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, 7.5 * (1 - age * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Live multiplayer cursors
    remoteCursors.forEach((participant) => {
      if (participant.uid === currentUid || !participant.cursor) return;
      const { x, y } = participant.cursor;
      ctx.save();
      ctx.fillStyle = participant.color || '#1D4ED8';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 13, y + 7);
      ctx.lineTo(x + 5, y + 10);
      ctx.lineTo(x + 2, y + 16);
      ctx.closePath();
      ctx.fill();

      ctx.font = '500 12px "Inter", sans-serif';
      const label = participant.name;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = participant.color || '#1D4ED8';
      ctx.beginPath();
      ctx.roundRect(x + 12, y + 12, tw + 12, 20, 4);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + 18, y + 22);
      ctx.restore();
    });

    ctx.restore();
  }, [
    elements,
    draftElement,
    lassoPoints,
    surface,
    customBgColor,
    selectedId,
    remoteCursors,
    currentUid,
    laserTrails,
    geometryTools,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedId &&
        !textInputPos &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        if (!canDraw) return;
        e.preventDefault();
        onDeleteElement(selectedId);
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, textInputPos, canDraw, onDeleteElement, setSelectedId]);

  const commitTextElement = useCallback(() => {
    if (!textInputPos) return;
    const trimmed = textValue.trim();
    if (trimmed) {
      if (textInputPos.editingId) {
        const existing = elements.find((e) => e.id === textInputPos.editingId);
        if (existing && (existing.type === 'text' || existing.type === 'sticky')) {
          onUpdateElement({ ...existing, text: trimmed });
        }
      } else {
        const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        if (textInputPos.mode === 'sticky') {
          onAddElement({
            id,
            type: 'sticky',
            authorUid: currentUid,
            color: '#111827',
            strokeWidth: 1,
            x: textInputPos.logical.x,
            y: textInputPos.logical.y,
            width: 230,
            height: 155,
            text: trimmed,
            noteColor: stickyNoteColor,
            createdAt: Date.now(),
          });
        } else {
          onAddElement({
            id,
            type: 'text',
            authorUid: currentUid,
            color,
            strokeWidth,
            opacity,
            fontSize: Math.max(22, strokeWidth * 6),
            x: textInputPos.logical.x,
            y: textInputPos.logical.y,
            text: trimmed,
            createdAt: Date.now(),
          });
        }
      }
    }
    setTextInputPos(null);
    setTextValue('');
  }, [
    textInputPos,
    textValue,
    elements,
    currentUid,
    color,
    stickyNoteColor,
    strokeWidth,
    opacity,
    onAddElement,
    onUpdateElement,
  ]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.12 : -0.12;
      setZoom((z) => Math.max(0.45, Math.min(3, Number((z + delta).toFixed(2)))));
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canDraw) return;
    const pt = toLogicalPoint(e.clientX, e.clientY);
    const hit = [...elements].reverse().find((el) => hitTestElement(el, pt));
    if (hit && (hit.type === 'text' || hit.type === 'sticky')) {
      const rect = containerRef.current?.getBoundingClientRect();
      setTextInputPos({
        logical: { x: hit.x, y: hit.y },
        screen: {
          x: e.clientX - (rect?.left || 0),
          y: e.clientY - (rect?.top || 0),
        },
        mode: hit.type,
        editingId: hit.id,
      });
      setTextValue(hit.text);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Middle mouse button or Pan tool or Spacebar -> Pan viewport
    if (e.button === 1 || activeTool === 'pan' || spacePressed) {
      isPointerDownRef.current = true;
      panOriginRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (e.button !== 0) return;
    if (textInputPos) {
      commitTextElement();
      return;
    }

    const rawPt = toLogicalPoint(e.clientX, e.clientY);
    const pt = snapPt(rawPt);

    if (activeTool === 'laser') {
      isPointerDownRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      onLaserPoint?.(rawPt);
      return;
    }

    // Check if dragging an active geometry instrument (Ruler, Protractor, Compass, Set Square)
    if (geometryTools && onGeometryToolsChange) {
      const hitGeom = hitTestGeometryInstrument(geometryTools, rawPt);
      if (hitGeom && (activeTool === 'select' || e.shiftKey)) {
        isPointerDownRef.current = true;
        draggingGeomRef.current = hitGeom;
        dragOriginRef.current = rawPt;
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }

    if (!canDraw) {
      onPermissionBlocked?.();
      return;
    }

    if (activeTool === 'text' || activeTool === 'sticky') {
      const rect = containerRef.current?.getBoundingClientRect();
      setTextInputPos({
        logical: pt,
        screen: {
          x: e.clientX - (rect?.left || 0),
          y: e.clientY - (rect?.top || 0),
        },
        mode: activeTool,
      });
      setTextValue('');
      return;
    }

    isPointerDownRef.current = true;
    startPointRef.current = pt;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (activeTool === 'select') {
      // Check resize handle on currently selected element first
      const currentSel = selectedId ? elements.find((el) => el.id === selectedId) : null;
      if (currentSel && hitTestResizeHandle(currentSel, rawPt)) {
        resizingElRef.current = currentSel;
        dragOriginRef.current = pt;
        return;
      }

      const hit = [...elements].reverse().find((el) => hitTestElement(el, rawPt));
      if (hit) {
        setSelectedId(hit.id);
        dragOriginRef.current = rawPt;
        draggingElRef.current = hit;
      } else {
        setSelectedId(null);
      }
      return;
    }

    if (activeTool === 'lasso') {
      setLassoPoints([rawPt]);
      return;
    }

    if (activeTool === 'eraser' || activeTool === 'smart-eraser') {
      const hit = [...elements].reverse().find((el) => hitTestElement(el, rawPt));
      if (hit) onDeleteElement(hit.id);
      return;
    }

    setSelectedId(null);
    const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const now = Date.now();
    const base = { id, authorUid: currentUid, color, fill: fillColor, strokeWidth, opacity, createdAt: now };

    if (
      activeTool === 'pen' ||
      activeTool === 'pencil' ||
      activeTool === 'marker' ||
      activeTool === 'chalk' ||
      activeTool === 'highlighter'
    ) {
      setDraftElement({
        ...base,
        type: activeTool === 'pen' ? 'freehand' : activeTool,
        points: [rawPt],
      });
    } else if (activeTool === 'circle') {
      setDraftElement({ ...base, type: 'circle', cx: pt.x, cy: pt.y, r: 2, showMeasurements: true });
    } else if (activeTool === 'square' || activeTool === 'rect') {
      setDraftElement({ ...base, type: activeTool, x: pt.x, y: pt.y, width: 0, height: 0, showMeasurements: true });
    } else if (activeTool === 'triangle') {
      setDraftElement({ ...base, type: 'triangle', p1: pt, p2: pt, p3: pt, showMeasurements: true });
    } else if (activeTool === 'polygon' || activeTool === 'star') {
      setDraftElement({ ...base, type: activeTool, cx: pt.x, cy: pt.y, r: 2, sides: activeTool === 'star' ? 5 : 6 });
    } else if (activeTool === 'line' || activeTool === 'arrow') {
      setDraftElement({ ...base, type: activeTool, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, showMeasurements: true });
    } else if (activeTool === 'curve') {
      setDraftElement({ ...base, type: 'curve', x1: pt.x, y1: pt.y, cx: pt.x, cy: pt.y, x2: pt.x, y2: pt.y });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panOriginRef.current && isPointerDownRef.current) {
      const dx = e.clientX - panOriginRef.current.clientX;
      const dy = e.clientY - panOriginRef.current.clientY;
      setPan({ x: panOriginRef.current.panX + dx, y: panOriginRef.current.panY + dy });
      return;
    }

    const rawPt = toLogicalPoint(e.clientX, e.clientY);
    const pt = snapPt(rawPt);
    const now = Date.now();
    if (onCursorMove && now - lastCursorEmitRef.current > 50) {
      lastCursorEmitRef.current = now;
      onCursorMove(rawPt);
    }

    if (!isPointerDownRef.current) return;

    if (activeTool === 'laser') {
      if (onLaserPoint && now - lastLaserEmitRef.current > 35) {
        lastLaserEmitRef.current = now;
        onLaserPoint(rawPt);
      }
      return;
    }

    // Dragging an active geometry tool directly on canvas
    if (draggingGeomRef.current && dragOriginRef.current && geometryTools && onGeometryToolsChange) {
      const dx = rawPt.x - dragOriginRef.current.x;
      const dy = rawPt.y - dragOriginRef.current.y;
      dragOriginRef.current = rawPt;
      const key = draggingGeomRef.current;
      if (key === 'compass') {
        onGeometryToolsChange({
          ...geometryTools,
          compass: {
            ...geometryTools.compass,
            cx: geometryTools.compass.cx + dx,
            cy: geometryTools.compass.cy + dy,
          },
        });
      } else {
        onGeometryToolsChange({
          ...geometryTools,
          [key]: {
            ...geometryTools[key],
            x: geometryTools[key].x + dx,
            y: geometryTools[key].y + dy,
          },
        });
      }
      return;
    }

    if (activeTool === 'select' && resizingElRef.current) {
      const resized = resizeElementToPoint(resizingElRef.current, pt);
      resizingElRef.current = resized;
      setDraftElement({ ...resized });
      return;
    }

    if (activeTool === 'select' && draggingElRef.current && dragOriginRef.current) {
      const dx = rawPt.x - dragOriginRef.current.x;
      const dy = rawPt.y - dragOriginRef.current.y;
      const moved = translateElement(draggingElRef.current, dx, dy);
      draggingElRef.current = moved;
      dragOriginRef.current = rawPt;
      setDraftElement({ ...moved });
      return;
    }

    if (activeTool === 'lasso') {
      setLassoPoints((prev) => [...prev, rawPt]);
      return;
    }

    if (activeTool === 'eraser' || activeTool === 'smart-eraser') {
      const hit = [...elements].reverse().find((el) => hitTestElement(el, rawPt));
      if (hit) onDeleteElement(hit.id);
      return;
    }

    const start = startPointRef.current;
    if (!start || !draftElement) return;

    if (
      draftElement.type === 'freehand' ||
      draftElement.type === 'pencil' ||
      draftElement.type === 'marker' ||
      draftElement.type === 'chalk' ||
      draftElement.type === 'highlighter'
    ) {
      const prev = draftElement.points[draftElement.points.length - 1];
      if (!prev || Math.hypot(rawPt.x - prev.x, rawPt.y - prev.y) >= 1.8) {
        setDraftElement({ ...draftElement, points: [...draftElement.points, rawPt] });
      }
    } else if (draftElement.type === 'circle' || draftElement.type === 'polygon' || draftElement.type === 'star') {
      setDraftElement({ ...draftElement, r: Math.hypot(pt.x - start.x, pt.y - start.y) });
    } else if (draftElement.type === 'square') {
      const side = Math.max(Math.abs(pt.x - start.x), Math.abs(pt.y - start.y));
      setDraftElement({
        ...draftElement,
        x: pt.x >= start.x ? start.x : start.x - side,
        y: pt.y >= start.y ? start.y : start.y - side,
        width: side,
        height: side,
      });
    } else if (draftElement.type === 'rect') {
      setDraftElement({
        ...draftElement,
        x: Math.min(start.x, pt.x),
        y: Math.min(start.y, pt.y),
        width: Math.abs(pt.x - start.x),
        height: Math.abs(pt.y - start.y),
      });
    } else if (draftElement.type === 'triangle') {
      const topX = (start.x + pt.x) / 2;
      setDraftElement({
        ...draftElement,
        p1: { x: topX, y: Math.min(start.y, pt.y) },
        p2: { x: Math.min(start.x, pt.x), y: Math.max(start.y, pt.y) },
        p3: { x: Math.max(start.x, pt.x), y: Math.max(start.y, pt.y) },
      });
    } else if (draftElement.type === 'line' || draftElement.type === 'arrow') {
      setDraftElement({ ...draftElement, x2: pt.x, y2: pt.y });
    } else if (draftElement.type === 'curve') {
      const midX = (start.x + pt.x) / 2;
      const midY = (start.y + pt.y) / 2 - Math.hypot(pt.x - start.x, pt.y - start.y) * 0.28;
      setDraftElement({ ...draftElement, cx: midX, cy: midY, x2: pt.x, y2: pt.y });
    }
  };

  const handlePointerUp = () => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;

    if (panOriginRef.current) {
      panOriginRef.current = null;
      return;
    }

    if (draggingGeomRef.current) {
      draggingGeomRef.current = null;
      dragOriginRef.current = null;
      return;
    }

    if (activeTool === 'select' && resizingElRef.current) {
      const finalized = resizingElRef.current;
      resizingElRef.current = null;
      dragOriginRef.current = null;
      setDraftElement(null);
      onUpdateElement(finalized);
      return;
    }

    if (activeTool === 'select' && draggingElRef.current) {
      const finalized = draggingElRef.current;
      draggingElRef.current = null;
      dragOriginRef.current = null;
      setDraftElement(null);
      onUpdateElement(finalized);
      return;
    }

    if (activeTool === 'lasso' && lassoPoints.length > 3) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of lassoPoints) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const matched = [...elements].reverse().find((el) => {
        const b = getElementBounds(el);
        return b && b.minX >= minX - 20 && b.maxX <= maxX + 20 && b.minY >= minY - 20 && b.maxY <= maxY + 20;
      });
      if (matched) setSelectedId(matched.id);
      setLassoPoints([]);
      return;
    }

    if (!draftElement) return;

    if (
      smartShapeEnabled &&
      (draftElement.type === 'freehand' ||
        draftElement.type === 'pencil' ||
        draftElement.type === 'marker' ||
        draftElement.type === 'chalk')
    ) {
      const recognition = recognizeSmartShape(draftElement.points, {
        id: draftElement.id,
        authorUid: draftElement.authorUid,
        color: draftElement.color,
        strokeWidth: draftElement.strokeWidth,
        opacity: draftElement.opacity,
        createdAt: draftElement.createdAt,
      });

      if (recognition.matched && recognition.element && recognition.label) {
        onAddElement(recognition.element, {
          label: recognition.label,
          originalFreehand: draftElement,
        });
        setDraftElement(null);
        return;
      }
    }

    if (
      (draftElement.type === 'circle' || draftElement.type === 'polygon' || draftElement.type === 'star') &&
      draftElement.r < 4
    ) {
      setDraftElement(null);
      return;
    }
    if ((draftElement.type === 'rect' || draftElement.type === 'square') && draftElement.width < 4 && draftElement.height < 4) {
      setDraftElement(null);
      return;
    }

    onAddElement(draftElement);
    setDraftElement(null);
  };

  const cursorStyle =
    activeTool === 'pan' || spacePressed
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'select'
      ? 'cursor-default'
      : activeTool === 'text' || activeTool === 'sticky'
      ? 'cursor-text'
      : activeTool === 'eraser' || activeTool === 'smart-eraser'
      ? 'cursor-cell'
      : 'cursor-crosshair';

  const isDark = isDarkBoardSurface(surface, customBgColor);

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-slate-200/70 p-2 select-none dark:bg-slate-950"
    >
      <div
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transformOrigin: 'center center',
        }}
        className={`relative aspect-[1600/960] max-h-full max-w-full w-full rounded-xl overflow-hidden border transition-shadow ${
          isDark ? 'border-slate-700 shadow-xl' : 'border-slate-300 dark:border-slate-700 shadow-md'
        }`}
      >
        <canvas
          ref={canvasRef}
          width={LOGICAL_WIDTH * RENDER_SCALE}
          height={LOGICAL_HEIGHT * RENDER_SCALE}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          className={`h-full w-full touch-none block ${cursorStyle}`}
        />
      </div>

      {/* Inline Text / Sticky Note Editor */}
      {textInputPos && (
        <div
          style={{
            left: Math.max(12, Math.min(textInputPos.screen.x, (containerRef.current?.clientWidth || 600) - 270)),
            top: Math.max(12, Math.min(textInputPos.screen.y, (containerRef.current?.clientHeight || 400) - 120)),
          }}
          className="absolute z-30"
        >
          <textarea
            autoFocus
            rows={3}
            value={textValue}
            onChange={(e) => setTextValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                commitTextElement();
              } else if (e.key === 'Escape') {
                setTextInputPos(null);
                setTextValue('');
              }
            }}
            onBlur={commitTextElement}
            placeholder={
              textInputPos.mode === 'sticky'
                ? 'Sticky note text (Enter to place)...'
                : 'Type text or math equation (Enter to place)...'
            }
            style={{
              backgroundColor: textInputPos.mode === 'sticky' ? stickyNoteColor : '#FFFFFF',
            }}
            className="w-64 rounded-lg border-2 border-blue-600 px-3 py-2 text-sm text-slate-900 shadow-xl focus:outline-none"
          />
        </div>
      )}

      {/* Floating Bottom-Left Zoom & Pan HUD */}
      <div className="absolute bottom-3 left-3 z-20 flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 px-2 py-1 text-xs shadow-md backdrop-blur no-print dark:border-slate-700 dark:bg-slate-900/95">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
          className="flex h-6 w-6 items-center justify-center rounded font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          title="Zoom out"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          className="min-w-12 rounded px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          title="Reset zoom & pan (100%)"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))))}
          className="flex h-6 w-6 items-center justify-center rounded font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          title="Zoom in"
        >
          +
        </button>
        {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="ml-1 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-blue-600 hover:bg-blue-50 dark:border-slate-700"
          >
            Fit
          </button>
        )}
      </div>
    </div>
  );
});
