import { average, type Point } from "./gestures";

// Everything below is measured relative to the size of the stroke.
const MIN_SIZE = 60; // canvas pixels; smaller strokes are left alone
const SAMPLES = 96;
const LINE_MAX_BEND = 0.09; // furthest a line may stray from straight
const CLOSED_MAX_GAP = 0.35; // largest gap between the two ends of a closed shape
const CORNER_DETAIL = 0.1; // bumps smaller than this aren't corners
const MAX_ERROR = 0.13; // average distance between the stroke and the clean shape
const LEVEL_WITHIN = Math.PI / 18; // rectangles tilted less than 10° are straightened

// Raising or curling the finger leaves a small hook at the ends of a stroke, so
// fits are also tried with the ends trimmed. The penalty avoids trimming for no reason.
const START_TRIMS = [0, 0.05, 0.1, 0.15];
const END_TRIMS = [0, 0.05, 0.1, 0.15, 0.2, 0.25];
const TRIM_PENALTY = 0.1;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

type Fit = { outline: Point[]; error: number };

/** Returns a clean line, circle, triangle or rectangle, or null if the stroke isn't close to one. */
export function cleanShape(stroke: Point[]): Point[] | null {
  if (diagonal(stroke) < MIN_SIZE) return null;
  const points = resample(stroke, SAMPLES);
  return bestTrimmed(points, fitLine, LINE_MAX_BEND) ?? bestTrimmed(points, fitClosed, MAX_ERROR);
}

function bestTrimmed(points: Point[], fit: (points: Point[]) => Fit | null, maxError: number): Point[] | null {
  let best: Fit | null = null;
  for (const start of START_TRIMS) {
    for (const end of END_TRIMS) {
      const kept = points.slice(Math.round(start * SAMPLES), SAMPLES - Math.round(end * SAMPLES));
      const result = fit(kept);
      if (!result) continue;
      const error = result.error + (start + end) * TRIM_PENALTY;
      if (!best || error < best.error) best = { ...result, error };
    }
  }
  return best && best.error < maxError ? best.outline : null;
}

function fitLine(points: Point[]): Fit | null {
  const size = diagonal(points);
  const [first, last] = [points[0], points[points.length - 1]];
  if (distance(first, last) < size * 0.9) return null;
  const bend = Math.max(...points.map((p) => distanceToSegment(p, first, last))) / size;
  return { outline: [first, last], error: bend };
}

function fitClosed(points: Point[]): Fit | null {
  const size = diagonal(points);
  if (distance(points[0], points[points.length - 1]) > size * CLOSED_MAX_GAP) return null;
  const loop = resample([...points, points[0]], SAMPLES).slice(0, -1);
  const circle = fitCircle(loop);
  const polygon = fitPolygon(loop, size);
  return polygon && polygon.error < circle.error ? polygon : circle;
}

function fitCircle(loop: Point[]): Fit {
  const center = average(loop);
  const distances = loop.map((p) => distance(p, center));
  const radius = mean(distances);
  const outline = Array.from({ length: 73 }, (_, i) => {
    const angle = (i / 72) * 2 * Math.PI;
    return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
  });
  return { outline, error: mean(distances.map((d) => Math.abs(d - radius))) / radius };
}

function fitPolygon(loop: Point[], size: number): Fit | null {
  const found = findCorners(loop, size);
  const corners = found.length === 3 ? found : found.length === 4 ? squareUp(found) : null;
  if (!corners) return null;

  const center = average(loop);
  const radius = mean(loop.map((p) => distance(p, center)));
  const edges = corners.map((corner, i) => [corner, corners[(i + 1) % corners.length]]);
  const error = mean(loop.map((p) => Math.min(...edges.map(([a, b]) => distanceToSegment(p, a, b))))) / radius;
  // Repeating each corner keeps it sharp, because strokes are drawn as curves between points.
  return { outline: [...corners, corners[0]].flatMap((p) => [p, p]), error };
}

/** Simplifies the loop to its corners. Starts at the point furthest from the middle, a real corner. */
function findCorners(loop: Point[], size: number): Point[] {
  const center = average(loop);
  const start = loop.reduce((best, p, i) => (distance(p, center) > distance(loop[best], center) ? i : best), 0);
  const rotated = [...loop.slice(start), ...loop.slice(0, start), loop[start]];
  const corners = simplify(rotated, size * CORNER_DETAIL).slice(0, -1);
  // Drop corners that barely turn.
  return corners.filter((corner, i) => {
    const before = corners[(i + corners.length - 1) % corners.length];
    const after = corners[(i + 1) % corners.length];
    return cornerAngle(before, corner, after) < (150 * Math.PI) / 180;
  });
}

/** Ramer-Douglas-Peucker: keeps only the points needed to stay within tolerance of the path. */
function simplify(points: Point[], tolerance: number): Point[] {
  const first = points[0];
  const last = points[points.length - 1];
  let furthest = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = distanceToSegment(points[i], first, last);
    if (d > furthest) [furthest, index] = [d, i];
  }
  if (furthest <= tolerance) return [first, last];
  return [
    ...simplify(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(index), tolerance),
  ];
}

/** Turns four rough corners into a true rectangle, or null if they aren't close to one. */
function squareUp(corners: Point[]): Point[] | null {
  const isSquare = corners.every((corner, i) => {
    const angle = cornerAngle(corners[(i + 3) % 4], corner, corners[(i + 1) % 4]);
    return Math.abs(angle - Math.PI / 2) < (35 * Math.PI) / 180;
  });
  if (!isSquare) return null;

  // Average direction of the sides. Multiplying by 4 makes all four sides agree.
  let x = 0;
  let y = 0;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4];
    const angle = Math.atan2(b.y - a.y, b.x - a.x) * 4;
    x += distance(a, b) * Math.cos(angle);
    y += distance(a, b) * Math.sin(angle);
  });
  let tilt = Math.atan2(y, x) / 4;
  if (Math.abs(tilt) < LEVEL_WITHIN) tilt = 0;

  const center = average(corners);
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const halfWidth = mean(corners.map((p) => Math.abs((p.x - center.x) * cos + (p.y - center.y) * sin)));
  const halfHeight = mean(corners.map((p) => Math.abs((p.y - center.y) * cos - (p.x - center.x) * sin)));
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => ({
    x: center.x + u * halfWidth * cos - v * halfHeight * sin,
    y: center.y + u * halfWidth * sin + v * halfHeight * cos,
  }));
}

/** Spaces points evenly, so pausing while drawing doesn't add weight to one spot. */
function resample(points: Point[], count: number): Point[] {
  const total = points.reduce((sum, p, i) => (i ? sum + distance(points[i - 1], p) : 0), 0);
  const step = total / (count - 1);
  const result = [points[0]];
  let travelled = 0;
  for (let i = 1; i < points.length; i++) {
    const length = distance(points[i - 1], points[i]);
    while (result.length < count - 1 && travelled + length >= step * result.length) {
      const t = (step * result.length - travelled) / length;
      result.push({
        x: points[i - 1].x + t * (points[i].x - points[i - 1].x),
        y: points[i - 1].y + t * (points[i].y - points[i - 1].y),
      });
    }
    travelled += length;
  }
  result.push(points[points.length - 1]);
  return result;
}

function diagonal(points: Point[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

function distanceToSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared)) : 0;
  return distance(p, { x: a.x + t * dx, y: a.y + t * dy });
}

function cornerAngle(before: Point, corner: Point, after: Point) {
  const angle = Math.abs(
    Math.atan2(before.y - corner.y, before.x - corner.x) - Math.atan2(after.y - corner.y, after.x - corner.x),
  );
  return angle > Math.PI ? 2 * Math.PI - angle : angle;
}
