import type {
  BoardElement,
  FreehandElement,
  Point,
} from '../types/classroom';

export interface ShapeRecognitionResult {
  element: BoardElement;
  shapeLabel: 'Circle' | 'Ellipse' | 'Line' | 'Rectangle' | 'Triangle';
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function perpendicularDistance(pt: Point, lineStart: Point, lineEnd: Point): number {
  const dx = lineEnd.x - lineStart.x;
  const dy = lineEnd.y - lineStart.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(pt, lineStart);
  const t = Math.max(0, Math.min(1, ((pt.x - lineStart.x) * dx + (pt.y - lineStart.y) * dy) / lenSq));
  const projX = lineStart.x + t * dx;
  const projY = lineStart.y + t * dy;
  return Math.hypot(pt.x - projX, pt.y - projY);
}

function rdpSimplify(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let index = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }

  if (maxDist > epsilon) {
    const left = rdpSimplify(points.slice(0, index + 1), epsilon);
    const right = rdpSimplify(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [first, last];
}

function getBoundingBox(points: Point[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  return {
    minX,
    maxX,
    minY,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function getPathLength(points: Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += dist(points[i - 1], points[i]);
  }
  return len;
}

/**
 * Analyzes a completed freehand stroke and snaps rough circles, ellipses,
 * straight lines, triangles, and rectangles into exact vector geometry.
 * Designed specifically so hand-drawn circles reliably snap to proper circles.
 */
export function recognizeSmartShape(
  stroke: FreehandElement
): ShapeRecognitionResult | null {
  const pts = stroke.points;
  if (pts.length < 8) return null;

  const box = getBoundingBox(pts);
  const diag = Math.hypot(box.width, box.height);
  if (diag < 28) return null;

  const pathLen = getPathLength(pts);
  if (pathLen < 32) return null;

  const start = pts[0];
  const end = pts[pts.length - 1];
  const endToStart = dist(start, end);
  const brush = stroke.brush === 'chalk' ? 'chalk' : 'pen';

  const base = {
    id: stroke.id,
    authorUid: stroke.authorUid,
    authorName: stroke.authorName,
    color: stroke.color,
    strokeWidth: stroke.strokeWidth,
    opacity: stroke.opacity,
    brush,
  } as const;

  // 1. Straight Line Check (open stroke with low perpendicular deviation)
  const straightLen = endToStart;
  if (straightLen > 30 && pathLen / straightLen < 1.12) {
    let maxDev = 0;
    for (const p of pts) {
      const d = perpendicularDistance(p, start, end);
      if (d > maxDev) maxDev = d;
    }
    if (maxDev / straightLen < 0.065) {
      return {
        shapeLabel: 'Line',
        element: {
          ...base,
          type: 'line',
          x1: start.x,
          y1: start.y,
          x2: end.x,
          y2: end.y,
        },
      };
    }
  }

  // Remaining shapes require a closed or nearly closed loop
  const isClosed = endToStart <= Math.max(diag * 0.36, 42);
  if (!isClosed || box.width < 18 || box.height < 18) {
    return null;
  }

  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const rx = box.width / 2;
  const ry = box.height / 2;

  // Verify angular sweep around center (at least ~240° covered across quadrants)
  const angleBuckets = new Set<number>();
  for (const p of pts) {
    const angle = Math.atan2(p.y - cy, p.x - cx);
    const bucket = Math.floor(((angle + Math.PI) / (2 * Math.PI)) * 12) % 12;
    angleBuckets.add(bucket);
  }
  if (angleBuckets.size < 8) {
    return null;
  }

  // 2. Circle & Ellipse Fitting
  let radialSum = 0;
  const radii: number[] = [];
  let ellipseErrSum = 0;

  for (const p of pts) {
    const r = Math.hypot(p.x - cx, p.y - cy);
    radii.push(r);
    radialSum += r;

    const nx = (p.x - cx) / Math.max(rx, 1);
    const ny = (p.y - cy) / Math.max(ry, 1);
    ellipseErrSum += Math.abs(Math.sqrt(nx * nx + ny * ny) - 1);
  }

  const meanR = radialSum / radii.length;
  let varianceSum = 0;
  for (const r of radii) {
    varianceSum += (r - meanR) * (r - meanR);
  }
  const radialStdNorm = Math.sqrt(varianceSum / radii.length) / Math.max(meanR, 1);
  const meanEllipseErr = ellipseErrSum / pts.length;
  const aspectRatio = Math.min(box.width, box.height) / Math.max(box.width, box.height);

  // Compare against polygon corners so sharp squares aren't mistakenly turned into circles
  const simplified = rdpSimplify([...pts, start], Math.max(diag * 0.055, 8));
  const corners = simplified.slice(0, -1);

  // Measure how closely stroke follows bounding-box perimeter (rectangle test)
  let rectEdgeErr = 0;
  for (const p of pts) {
    const dEdge = Math.min(
      Math.abs(p.x - box.minX),
      Math.abs(p.x - box.maxX),
      Math.abs(p.y - box.minY),
      Math.abs(p.y - box.maxY)
    );
    rectEdgeErr += dEdge / Math.max(diag, 1);
  }
  const meanRectEdgeErr = rectEdgeErr / pts.length;

  // Circle check: prioritizes proper circle snapping when drawn roundly
  if (aspectRatio >= 0.74 && radialStdNorm <= 0.16 && meanEllipseErr <= 0.145) {
    // Distinguish rounded circle from crisp square: squares have lower box-edge error and ~4 sharp corners
    const looksMoreLikeSquare = corners.length === 4 && meanRectEdgeErr < 0.045 && radialStdNorm > 0.085;
    if (!looksMoreLikeSquare) {
      return {
        shapeLabel: 'Circle',
        element: {
          ...base,
          type: 'circle',
          cx,
          cy,
          r: (rx + ry) / 2,
        },
      };
    }
  }

  // Ellipse check
  if (aspectRatio >= 0.35 && meanEllipseErr <= 0.125) {
    const looksMoreLikeRect = corners.length === 4 && meanRectEdgeErr < 0.045;
    if (!looksMoreLikeRect) {
      return {
        shapeLabel: 'Ellipse',
        element: {
          ...base,
          type: 'ellipse',
          cx,
          cy,
          rx,
          ry,
        },
      };
    }
  }

  // 3. Triangle Check (3 prominent vertices)
  if (corners.length === 3) {
    const [a, b, c] = corners;
    const area = Math.abs((a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y)) / 2);
    if (area > box.width * box.height * 0.18) {
      return {
        shapeLabel: 'Triangle',
        element: {
          ...base,
          type: 'triangle',
          points: [a, b, c],
        },
      };
    }
  }

  // 4. Rectangle / Square Check
  if ((corners.length === 4 || corners.length === 5) && meanRectEdgeErr < 0.075) {
    return {
      shapeLabel: 'Rectangle',
      element: {
        ...base,
        type: 'rect',
        x: box.minX,
        y: box.minY,
        width: box.width,
        height: box.height,
      },
    };
  }

  // Fallback generous circle check for quick sketchy circles
  if (aspectRatio >= 0.72 && meanEllipseErr <= 0.18 && corners.length >= 5) {
    return {
      shapeLabel: 'Circle',
      element: {
        ...base,
        type: 'circle',
        cx,
        cy,
        r: (rx + ry) / 2,
      },
    };
  }

  return null;
}
