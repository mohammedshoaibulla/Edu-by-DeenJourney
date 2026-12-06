import type { BoardElement, Point } from '../types';

export interface RecognizedShapeResult {
  matched: boolean;
  label?: 'Circle' | 'Ellipse' | 'Line' | 'Arrow' | 'Square' | 'Rectangle' | 'Triangle';
  element?: BoardElement;
}

export interface ShapeMeasurements {
  shapeName: string;
  metrics: { label: string; value: string }[];
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointToLineDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
}

function rdpSimplify(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let maxIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToLineDistance(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpSimplify(points.slice(0, maxIdx + 1), epsilon);
    const right = rdpSimplify(points.slice(maxIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function totalPathLength(points: Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += dist(points[i - 1], points[i]);
  }
  return len;
}

function getBounds(points: Point[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

/**
 * Computes exact geometric measurements (using 32px = 1 unit scale matching graph paper).
 */
export function computeShapeMeasurements(el: BoardElement, pxPerUnit = 32): ShapeMeasurements | null {
  const fmt = (n: number) => n.toFixed(2);
  switch (el.type) {
    case 'circle': {
      const r = el.r / pxPerUnit;
      const d = r * 2;
      const c = 2 * Math.PI * r;
      const a = Math.PI * r * r;
      return {
        shapeName: 'Circle',
        metrics: [
          { label: 'Radius (r)', value: `${fmt(r)} u` },
          { label: 'Diameter (d)', value: `${fmt(d)} u` },
          { label: 'Circumference', value: `${fmt(c)} u` },
          { label: 'Area (πr²)', value: `${fmt(a)} u²` },
          { label: 'Centre', value: `(${Math.round(el.cx)}, ${Math.round(el.cy)})` },
        ],
      };
    }
    case 'square':
    case 'rect': {
      const w = Math.abs(el.width) / pxPerUnit;
      const h = Math.abs(el.height) / pxPerUnit;
      const isSq = el.type === 'square' || Math.abs(w - h) < 0.15;
      return {
        shapeName: isSq ? 'Square' : 'Rectangle',
        metrics: [
          { label: 'Width', value: `${fmt(w)} u` },
          { label: 'Height', value: `${fmt(h)} u` },
          { label: 'Perimeter', value: `${fmt(2 * (w + h))} u` },
          { label: 'Area', value: `${fmt(w * h)} u²` },
        ],
      };
    }
    case 'triangle': {
      const a = dist(el.p1, el.p2) / pxPerUnit;
      const b = dist(el.p2, el.p3) / pxPerUnit;
      const c = dist(el.p3, el.p1) / pxPerUnit;
      const s = (a + b + c) / 2;
      const area = Math.sqrt(Math.max(0, s * (s - a) * (s - b) * (s - c)));
      return {
        shapeName: 'Triangle',
        metrics: [
          { label: 'Sides', value: `${fmt(a)}, ${fmt(b)}, ${fmt(c)} u` },
          { label: 'Perimeter', value: `${fmt(a + b + c)} u` },
          { label: 'Area', value: `${fmt(area)} u²` },
        ],
      };
    }
    case 'line':
    case 'arrow': {
      const len = Math.hypot(el.x2 - el.x1, el.y2 - el.y1) / pxPerUnit;
      const angleDeg = (Math.atan2(-(el.y2 - el.y1), el.x2 - el.x1) * 180) / Math.PI;
      return {
        shapeName: el.type === 'arrow' ? 'Arrow' : 'Line Segment',
        metrics: [
          { label: 'Length', value: `${fmt(len)} u` },
          { label: 'Angle', value: `${angleDeg.toFixed(1)}°` },
        ],
      };
    }
    case 'polygon': {
      const r = el.r / pxPerUnit;
      const side = 2 * r * Math.sin(Math.PI / el.sides);
      const perim = side * el.sides;
      const area = 0.5 * el.sides * r * r * Math.sin((2 * Math.PI) / el.sides);
      return {
        shapeName: `${el.sides}-Sided Polygon`,
        metrics: [
          { label: 'Side Length', value: `${fmt(side)} u` },
          { label: 'Perimeter', value: `${fmt(perim)} u` },
          { label: 'Area', value: `${fmt(area)} u²` },
        ],
      };
    }
    default:
      return null;
  }
}

/**
 * Analyzes a completed freehand stroke and converts recognizable geometric shapes
 * (circles, ellipses, straight lines, arrows, squares, rectangles, triangles) into crisp vector shapes.
 */
export function recognizeSmartShape(
  points: Point[],
  meta: { id: string; authorUid: string; color: string; strokeWidth: number; opacity?: number; createdAt: number }
): RecognizedShapeResult {
  if (points.length < 8) {
    return { matched: false };
  }

  const bounds = getBounds(points);
  const diag = Math.hypot(bounds.width, bounds.height);
  if (diag < 32) {
    return { matched: false };
  }

  const pathLen = totalPathLength(points);
  const start = points[0];
  const end = points[points.length - 1];
  const endToEnd = dist(start, end);

  // 1. Straight line check
  if (endToEnd > 40 && pathLen / endToEnd < 1.1) {
    let maxDev = 0;
    for (const p of points) {
      const d = pointToLineDistance(p, start, end);
      if (d > maxDev) maxDev = d;
    }
    if (maxDev / endToEnd < 0.068) {
      const angle = Math.atan2(end.y - start.y, end.x - start.x);
      const snapThreshold = (6 * Math.PI) / 180;
      let x2 = end.x;
      let y2 = end.y;
      if (Math.abs(angle) < snapThreshold || Math.abs(Math.abs(angle) - Math.PI) < snapThreshold) {
        y2 = start.y;
      } else if (Math.abs(Math.abs(angle) - Math.PI / 2) < snapThreshold) {
        x2 = start.x;
      }
      return {
        matched: true,
        label: 'Line',
        element: {
          ...meta,
          type: 'line',
          x1: start.x,
          y1: start.y,
          x2,
          y2,
        },
      };
    }
  }

  // 1b. Single-stroke arrow check (long straight shaft + sharp hook back at end)
  const simplifiedOpen = rdpSimplify(points, Math.max(10, diag * 0.06));
  if (simplifiedOpen.length === 3 || simplifiedOpen.length === 4) {
    const shaftLen = dist(simplifiedOpen[0], simplifiedOpen[1]);
    const headLen = dist(simplifiedOpen[1], simplifiedOpen[2]);
    if (shaftLen > 55 && headLen > 12 && headLen < shaftLen * 0.45 && endToEnd > shaftLen * 0.55) {
      const v1x = simplifiedOpen[0].x - simplifiedOpen[1].x;
      const v1y = simplifiedOpen[0].y - simplifiedOpen[1].y;
      const v2x = simplifiedOpen[2].x - simplifiedOpen[1].x;
      const v2y = simplifiedOpen[2].y - simplifiedOpen[1].y;
      const cosA = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1);
      if (cosA > 0.35 && cosA < 0.96) {
        return {
          matched: true,
          label: 'Arrow',
          element: {
            ...meta,
            type: 'arrow',
            x1: simplifiedOpen[0].x,
            y1: simplifiedOpen[0].y,
            x2: simplifiedOpen[1].x,
            y2: simplifiedOpen[1].y,
          },
        };
      }
    }
  }

  // 2. Closed-shape analysis
  const isClosed = endToEnd <= Math.max(46, diag * 0.35) && pathLen >= diag * 1.9;
  if (!isClosed || bounds.width < 22 || bounds.height < 22) {
    return { matched: false };
  }

  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const rx = bounds.width / 2;
  const ry = bounds.height / 2;

  let totalAngle = 0;
  for (let i = 1; i < points.length; i++) {
    const a1 = Math.atan2(points[i - 1].y - cy, points[i - 1].x - cx);
    const a2 = Math.atan2(points[i].y - cy, points[i].x - cx);
    let delta = a2 - a1;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    totalAngle += delta;
  }
  const absSweep = Math.abs(totalAngle);
  if (absSweep < Math.PI * 1.45 || absSweep > Math.PI * 2.95) {
    return { matched: false };
  }

  let sumNormErr = 0;
  let sumR = 0;
  const radii: number[] = [];
  for (const p of points) {
    const normR = Math.hypot((p.x - cx) / rx, (p.y - cy) / ry);
    sumNormErr += Math.abs(normR - 1);
    const r = Math.hypot(p.x - cx, p.y - cy);
    radii.push(r);
    sumR += r;
  }
  const meanNormErr = sumNormErr / points.length;
  const meanR = sumR / points.length;
  const radialStd = Math.sqrt(
    radii.reduce((acc, r) => acc + (r - meanR) * (r - meanR), 0) / radii.length
  );
  const radialCv = radialStd / Math.max(1, meanR);
  const aspectRatio = Math.min(bounds.width, bounds.height) / Math.max(bounds.width, bounds.height);

  const simplified = rdpSimplify(points, Math.max(12, diag * 0.085));
  const polyVerts =
    simplified.length > 2 && dist(simplified[0], simplified[simplified.length - 1]) < diag * 0.25
      ? simplified.slice(0, -1)
      : simplified;

  let rectEdgeSum = 0;
  for (const p of points) {
    const dEdge = Math.min(
      Math.abs(p.x - bounds.minX),
      Math.abs(p.x - bounds.maxX),
      Math.abs(p.y - bounds.minY),
      Math.abs(p.y - bounds.maxY)
    );
    rectEdgeSum += dEdge;
  }
  const meanRectErr = rectEdgeSum / points.length / diag;

  // Circle detection (with auto-measurement enabled!)
  if (aspectRatio >= 0.7 && radialCv <= 0.175 && meanNormErr <= 0.16 && meanRectErr > 0.045) {
    return {
      matched: true,
      label: 'Circle',
      element: {
        ...meta,
        type: 'circle',
        cx,
        cy,
        r: Math.round(meanR),
        showMeasurements: true,
      },
    };
  }

  // Square & Rectangle detection
  if ((polyVerts.length === 4 && meanRectErr < 0.068) || (meanRectErr < 0.052 && radialCv > 0.12)) {
    if (aspectRatio >= 0.84) {
      const side = Math.round((bounds.width + bounds.height) / 2);
      return {
        matched: true,
        label: 'Square',
        element: {
          ...meta,
          type: 'square',
          x: Math.round(cx - side / 2),
          y: Math.round(cy - side / 2),
          width: side,
          height: side,
          showMeasurements: true,
        },
      };
    }
    return {
      matched: true,
      label: 'Rectangle',
      element: {
        ...meta,
        type: 'rect',
        x: Math.round(bounds.minX),
        y: Math.round(bounds.minY),
        width: Math.round(bounds.width),
        height: Math.round(bounds.height),
        showMeasurements: true,
      },
    };
  }

  // Triangle detection
  if (polyVerts.length === 3) {
    const [p1, p2, p3] = polyVerts;
    const minSide = Math.min(dist(p1, p2), dist(p2, p3), dist(p3, p1));
    if (minSide > diag * 0.28) {
      let triErr = 0;
      for (const p of points) {
        const d = Math.min(
          pointToLineDistance(p, p1, p2),
          pointToLineDistance(p, p2, p3),
          pointToLineDistance(p, p3, p1)
        );
        triErr += d;
      }
      if (triErr / points.length / diag < 0.068) {
        return {
          matched: true,
          label: 'Triangle',
          element: {
            ...meta,
            type: 'triangle',
            p1,
            p2,
            p3,
            showMeasurements: true,
          },
        };
      }
    }
  }

  if (meanNormErr <= 0.15) {
    if (aspectRatio >= 0.78) {
      return {
        matched: true,
        label: 'Circle',
        element: {
          ...meta,
          type: 'circle',
          cx,
          cy,
          r: Math.round((rx + ry) / 2),
          showMeasurements: true,
        },
      };
    }
    return {
      matched: true,
      label: 'Ellipse',
      element: {
        ...meta,
        type: 'ellipse',
        cx,
        cy,
        rx: Math.round(rx),
        ry: Math.round(ry),
      },
    };
  }

  return { matched: false };
}
