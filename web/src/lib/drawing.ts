import type { Point } from "./gestures";
import { cleanShape } from "./shapes";

type Stroke = { type: "stroke"; color: string; width: number; erase: boolean; points: Point[] };
// "tidy" shows a clean shape in place of the stroke just before it, so undo brings the original back.
type Action = Stroke | { type: "clear" } | { type: "tidy"; shape: Stroke };

const SOLVE_PADDING = 40;
const SOLVE_MAX_SIZE = 1000;

/** The drawing, stored as a list of actions so any of them can be undone. */
export class Drawing {
  private actions: Action[] = [];
  private undone: Action[] = [];
  private stroke: Stroke | null = null;
  private ctx: CanvasRenderingContext2D;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
  }

  get canUndo() {
    return this.actions.length > 0;
  }

  get canRedo() {
    return this.undone.length > 0;
  }

  get isDrawing() {
    return this.stroke !== null;
  }

  get lastPoint(): Point | null {
    return this.stroke?.points.at(-1) ?? null;
  }

  begin(point: Point, style: { color: string; width: number; erase: boolean }) {
    this.stroke = { type: "stroke", ...style, points: [point] };
    this.add(this.stroke);
    drawPart(this.ctx, this.stroke, 0);
  }

  extend(point: Point) {
    if (!this.stroke) return;
    this.stroke.points.push(point);
    drawPart(this.ctx, this.stroke, this.stroke.points.length - 1);
  }

  end() {
    if (this.stroke) drawTail(this.ctx, this.stroke);
    this.stroke = null;
  }

  /** Shows the last bit of the stroke on another canvas, as its curve isn't known until the next point. */
  drawTail(ctx: CanvasRenderingContext2D) {
    if (this.stroke && !this.stroke.erase) drawTail(ctx, this.stroke);
  }

  /** Ends the stroke and swaps it for a clean shape if it is close to one. */
  endAsShape() {
    const stroke = this.stroke;
    this.end();
    if (!stroke || stroke.erase) return;
    const points = cleanShape(stroke.points);
    if (!points) return;
    this.add({ type: "tidy", shape: { ...stroke, points } });
    this.redraw();
  }

  clear() {
    this.end();
    this.add({ type: "clear" });
    this.redraw();
  }

  undo() {
    this.end();
    const action = this.actions.pop();
    if (action) this.undone.push(action);
    this.redraw();
  }

  redo() {
    this.end();
    const action = this.undone.pop();
    if (action) this.actions.push(action);
    this.redraw();
  }

  /** The drawing in its own colours on a white page. */
  toImage(): HTMLCanvasElement {
    const { canvas, ctx } = blankPage(this.canvas.width, this.canvas.height);
    ctx.drawImage(this.canvas, 0, 0);
    return canvas;
  }

  /** Black-on-white crop of just the ink, for the maths solver. Null when nothing is drawn. */
  toSolverImage(): string | null {
    const { width, height } = this.canvas;
    const pixels = this.ctx.getImageData(0, 0, width, height);
    let left = width, top = height, right = -1, bottom = -1;
    for (let i = 3; i < pixels.data.length; i += 4) {
      if (pixels.data[i] < 128) continue;
      const x = ((i - 3) / 4) % width;
      const y = Math.floor((i - 3) / 4 / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (right < 0) return null;

    const ink = document.createElement("canvas");
    ink.width = width;
    ink.height = height;
    const inkCtx = ink.getContext("2d")!;
    inkCtx.drawImage(this.canvas, 0, 0);
    inkCtx.globalCompositeOperation = "source-in"; // recolours only the drawn pixels
    inkCtx.fillStyle = "black";
    inkCtx.fillRect(0, 0, width, height);

    const cropWidth = right - left + 1 + SOLVE_PADDING * 2;
    const cropHeight = bottom - top + 1 + SOLVE_PADDING * 2;
    const scale = Math.min(1, SOLVE_MAX_SIZE / Math.max(cropWidth, cropHeight));
    const { canvas, ctx } = blankPage(Math.round(cropWidth * scale), Math.round(cropHeight * scale));
    ctx.scale(scale, scale);
    ctx.drawImage(ink, SOLVE_PADDING - left, SOLVE_PADDING - top);
    return canvas.toDataURL("image/png");
  }

  private add(action: Action) {
    this.actions.push(action);
    this.undone = [];
  }

  private redraw() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const start = this.actions.findLastIndex((action) => action.type === "clear") + 1;
    for (let i = start; i < this.actions.length; i++) {
      const action = this.actions[i];
      if (action.type === "clear" || this.actions[i + 1]?.type === "tidy") continue;
      const stroke = action.type === "tidy" ? action.shape : action;
      stroke.points.forEach((_, j) => drawPart(this.ctx, stroke, j));
      drawTail(this.ctx, stroke);
    }
  }
}

function blankPage(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Draws the curve that point i completes: from one midpoint to the next, bending at the point between. */
function drawPart(ctx: CanvasRenderingContext2D, { points, ...style }: Stroke, i: number) {
  const corner = points[Math.max(i - 1, 0)];
  const from = i < 2 ? points[0] : middle(points[i - 2], corner);
  drawCurve(ctx, style, from, corner, middle(corner, points[i]));
}

/** Draws the last half step, from the final midpoint to the final point. */
function drawTail(ctx: CanvasRenderingContext2D, { points, ...style }: Stroke) {
  const last = points[points.length - 1];
  const from = middle(points.at(-2) ?? last, last);
  drawCurve(ctx, style, from, from, last);
}

function drawCurve(ctx: CanvasRenderingContext2D, style: Omit<Stroke, "points">, from: Point, corner: Point, to: Point) {
  ctx.save();
  ctx.globalCompositeOperation = style.erase ? "destination-out" : "source-over";
  ctx.strokeStyle = style.color;
  ctx.lineWidth = style.width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.quadraticCurveTo(corner.x, corner.y, to.x, to.y);
  ctx.stroke();
  ctx.restore();
}
