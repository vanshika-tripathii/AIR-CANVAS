export type Point = { x: number; y: number };
export type Gesture = "draw" | "select" | "erase" | "idle";

const WRIST = 0;
export const INDEX_TIP = 8;
export const MIDDLE_TIP = 12;
const PALM = [0, 5, 9, 13, 17];

// [tip, middle joint] of the index, middle, ring and little fingers
const FINGERS = [[8, 6], [12, 10], [16, 14], [20, 18]];

type Point3D = Point & { z: number };

const distance = (a: Point3D, b: Point3D) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * A finger is up when its tip is clearly further from the wrist than its middle joint.
 * Needs 3D points: a finger tilted towards the camera looks short in 2D.
 * While drawing, the limits are looser so the pen doesn't lift by accident.
 */
export function classify(hand: Point3D[], current: Gesture = "idle"): Gesture {
  const drawing = current === "draw";
  const [index, middle, ring, little] = FINGERS.map(([tip, joint], i) => {
    const limit = drawing ? (i === 0 ? 1.03 : 1.2) : 1.1;
    return distance(hand[tip], hand[WRIST]) > distance(hand[joint], hand[WRIST]) * limit;
  });
  if (index && middle && ring && little) return "erase";
  if (index && middle && !ring && !little) return "select";
  if (index && !middle && !ring && !little) return "draw";
  return "idle";
}

export function average(points: Point[]): Point {
  return {
    x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
    y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
  };
}

export const palmCenter = (hand: Point[]) => average(PALM.map((i) => hand[i]));

const FRAMES_TO_CHANGE = 3;
const LOST_HAND_MS = 400;

/** Changes gesture only after a few matching frames, and waits a moment when the hand is lost. */
export class GestureFilter {
  current: Gesture = "idle";
  private candidate: Gesture = "idle";
  private count = 0;
  private seenAt = 0;

  /** Pass null when no hand was found. */
  update(gesture: Gesture | null, now: number): Gesture {
    if (!gesture) {
      if (now - this.seenAt >= LOST_HAND_MS) this.current = "idle";
      return this.current;
    }
    this.seenAt = now;
    this.count = gesture === this.candidate ? this.count + 1 : 1;
    this.candidate = gesture;
    if (this.count >= FRAMES_TO_CHANGE) this.current = gesture;
    return this.current;
  }
}
