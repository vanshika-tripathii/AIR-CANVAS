import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { Drawing } from "./drawing";
import {
  average, classify, GestureFilter, INDEX_TIP, MIDDLE_TIP, palmCenter, type Gesture, type Point,
} from "./gestures";
import { PointSmoother } from "./smoothing";

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const CANVAS_WIDTH = 1280;
const PEN_WIDTH = 8;
const ERASER_WIDTH = 90;
const HOLD_TO_PRESS_MS = 700;
const IDLE_CAMERA_MS = 30_000;
const MAX_JUMP = 160; // a longer gap than this, in canvas pixels, starts a new stroke

export type EngineState = { gesture: Gesture; canUndo: boolean; canRedo: boolean };

type Options = {
  video: HTMLVideoElement;
  ink: HTMLCanvasElement;
  cursor: HTMLCanvasElement;
  drawing: Drawing | null; // carries on from an earlier camera session
  onChange: (state: EngineState) => void;
  onStop?: (reason: "idle" | "manual") => void;
};

/** Camera -> hand landmarks -> gesture -> drawing. Runs outside React for speed. */
export class AirCanvasEngine {
  color = "";
  shapes = false; // turn rough shapes into clean ones
  drawing: Drawing | null = null;
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private stopped = false;
  private frameRequest = 0;
  private lastVideoTime = -1;
  private lastState = "";
  private gestures = new GestureFilter();
  private smoother = new PointSmoother();
  private hover: { button: HTMLButtonElement; since: number; pressed: boolean } | null = null;
  private lastHandAt = 0;
  private unsure: { hand: Point[]; seen: Gesture; time: number }[] = []; // frames that didn't match the current gesture

  constructor(private options: Options) {}

  async start() {
    const { video, ink, cursor } = this.options;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: "user" },
      });
      if (this.stopped) return this.stop();
      video.srcObject = this.stream;
      await video.play();
      this.landmarker = await loadLandmarker();
      if (this.stopped) return this.stop();
    } catch (error) {
      this.stop();
      throw error;
    }

    const height = Math.round((CANVAS_WIDTH * video.videoHeight) / video.videoWidth);
    cursor.width = CANVAS_WIDTH;
    cursor.height = height;
    if (this.options.drawing && ink.height === height) {
      this.drawing = this.options.drawing;
    } else {
      ink.width = CANVAS_WIDTH; // resizing a canvas also wipes it
      ink.height = height;
      this.drawing = new Drawing(ink);
    }
    this.lastHandAt = performance.now();
    this.frameRequest = requestAnimationFrame(this.frame);
  }

  stop(reason: "idle" | "manual" = "manual") {
    if (this.stopped && !this.stream) return;
    this.stopped = true;
    this.drawing?.end();
    cancelAnimationFrame(this.frameRequest);
    this.frameRequest = 0;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    const { video } = this.options;
    video.pause();
    video.srcObject = null;
    this.landmarker?.close();
    this.landmarker = null;
    this.options.onStop?.(reason);
  }

  undo() {
    this.drawing?.undo();
    this.report();
  }

  redo() {
    this.drawing?.redo();
    this.report();
  }

  clear() {
    this.drawing?.clear();
    this.report();
  }

  solverImage() {
    return this.drawing?.toSolverImage() ?? null;
  }

  save() {
    const link = document.createElement("a");
    link.href = this.drawing!.toImage().toDataURL("image/png");
    link.download = "air-canvas.png";
    link.click();
  }

  private frame = (now: number) => {
    if (this.stopped || !this.landmarker) return;
    const { video } = this.options;
    if (video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = video.currentTime;
      const { landmarks, worldLandmarks } = this.landmarker.detectForVideo(video, now);
      const seen = landmarks[0] ? classify(worldLandmarks[0], this.gestures.current) : null;
      this.update(landmarks[0] ? this.toCanvas(landmarks[0]) : null, seen, now);
    }
    if (!this.stopped) this.frameRequest = requestAnimationFrame(this.frame);
  };

  /** Converts 0-1 camera positions to canvas pixels, mirrored to match the video. */
  private toCanvas(hand: Point[]): Point[] {
    const { width, height } = this.options.ink;
    return hand.map((p) => ({ x: (1 - p.x) * width, y: p.y * height }));
  }

  private update(hand: Point[] | null, seen: Gesture | null, now: number) {
    const drawing = this.drawing!;
    if (hand) this.lastHandAt = now;
    else if (now - this.lastHandAt >= IDLE_CAMERA_MS) {
      this.stop("idle");
      return;
    }
    const previous = this.gestures.current;
    const gesture = this.gestures.update(seen, now);

    if (gesture !== previous) {
      if (this.shapes) drawing.endAsShape();
      else drawing.end();
      this.smoother.reset();
      // Keep the frames that led to this gesture, so a stroke isn't missing its start.
      this.unsure = this.unsure.slice(this.unsure.findLastIndex((frame) => frame.seen !== gesture) + 1);
    }

    // Frames that don't match the gesture are kept aside. They are drawn if the gesture carries on,
    // and dropped if the hand was really changing shape.
    let cursor: Point | null = null;
    if (hand && seen === gesture && gesture !== "idle") {
      const frames = [...this.unsure, { hand, time: now }];
      this.unsure = [];
      for (const { hand, time } of frames) {
        const point = target(hand, gesture);
        const last = drawing.lastPoint;
        if (last && Math.hypot(point.x - last.x, point.y - last.y) > MAX_JUMP) {
          drawing.end();
          this.smoother.reset();
        }
        cursor = this.smoother.next(point, time);
        if (gesture === "select") continue;
        const erase = gesture === "erase";
        if (drawing.isDrawing) drawing.extend(cursor);
        else drawing.begin(cursor, { color: this.color, width: erase ? ERASER_WIDTH : PEN_WIDTH, erase });
      }
    } else if (hand && seen && seen !== gesture) {
      this.unsure.push({ hand, seen, time: now });
    }

    const progress = this.updateHover(gesture === "select" ? cursor : null, now);
    this.drawCursor(cursor, gesture, progress);
    this.report();
  }

  /** Presses a toolbar button when the two-finger cursor rests on it. Returns progress, 0-1. */
  private updateHover(cursor: Point | null, now: number): number {
    let button: HTMLButtonElement | null = null;
    if (cursor) {
      const { cursor: canvas } = this.options;
      const box = canvas.getBoundingClientRect();
      const x = box.left + (cursor.x / canvas.width) * box.width;
      const y = box.top + (cursor.y / canvas.height) * box.height;
      button = document.elementFromPoint(x, y)?.closest<HTMLButtonElement>("button[data-air]") ?? null;
      if (button?.disabled) button = null;
    }

    if (button !== (this.hover?.button ?? null)) {
      this.hover?.button.removeAttribute("data-hover");
      button?.setAttribute("data-hover", "");
      this.hover = button && { button, since: now, pressed: false };
    }
    if (!this.hover || this.hover.pressed) return 0;

    const progress = (now - this.hover.since) / HOLD_TO_PRESS_MS;
    if (progress < 1) return progress;
    this.hover.pressed = true; // must move away before it can press again
    this.hover.button.click();
    return 0;
  }

  private drawCursor(point: Point | null, gesture: Gesture, progress: number) {
    const canvas = this.options.cursor;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!point) return;
    this.drawing!.drawTail(ctx);

    const circle = (radius: number, amount = 1) => {
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, -Math.PI / 2, -Math.PI / 2 + amount * 2 * Math.PI);
      ctx.stroke();
    };
    const radius = gesture === "erase" ? ERASER_WIDTH / 2 : gesture === "draw" ? PEN_WIDTH : 16;
    ctx.lineWidth = 7;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.6)";
    circle(radius);
    if (gesture === "draw") {
      ctx.fillStyle = this.color;
      ctx.fill();
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = "white";
    circle(radius);
    if (progress > 0) {
      ctx.lineWidth = 7;
      ctx.strokeStyle = "white";
      circle(radius + 10, progress);
    }
  }

  private report() {
    const state: EngineState = {
      gesture: this.gestures.current,
      canUndo: this.drawing?.canUndo ?? false,
      canRedo: this.drawing?.canRedo ?? false,
    };
    const key = JSON.stringify(state);
    if (key === this.lastState) return; // avoids a React render on every frame
    this.lastState = key;
    this.options.onChange(state);
  }
}

function target(hand: Point[], gesture: Gesture): Point {
  if (gesture === "erase") return palmCenter(hand);
  if (gesture === "select") return average([hand[INDEX_TIP], hand[MIDDLE_TIP]]);
  return hand[INDEX_TIP];
}

async function loadLandmarker() {
  const files = await FilesetResolver.forVisionTasks("/mediapipe");
  const create = (delegate: "GPU" | "CPU") =>
    HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: "VIDEO",
      numHands: 1,
      // Lower than the default 0.5, so the hand isn't dropped as easily in a dim room.
      minHandPresenceConfidence: 0.3,
      minTrackingConfidence: 0.3,
    });
  return create("GPU").catch(() => create("CPU"));
}
