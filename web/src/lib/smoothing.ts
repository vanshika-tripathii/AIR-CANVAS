import type { Point } from "./gestures";

const MIN_CUTOFF = 1.2; // lower = steadier slow movement
const SPEED_FACTOR = 0.01; // higher = less lag in fast movement
const SPEED_CUTOFF = 1;

function smoothingFactor(cutoff: number, seconds: number) {
  const r = 2 * Math.PI * cutoff * seconds;
  return r / (r + 1);
}

/** One Euro filter: removes shake when the hand is slow, without lagging when it is fast. */
export class PointSmoother {
  private last: { point: Point; speed: Point; time: number } | null = null;

  reset() {
    this.last = null;
  }

  next(raw: Point, timeMs: number): Point {
    if (!this.last) {
      this.last = { point: raw, speed: { x: 0, y: 0 }, time: timeMs };
      return raw;
    }
    const { point, speed, time } = this.last;
    const seconds = Math.max((timeMs - time) / 1000, 0.001);

    const axis = (key: "x" | "y") => {
      const speedNow = (raw[key] - point[key]) / seconds;
      const smoothSpeed = speed[key] + smoothingFactor(SPEED_CUTOFF, seconds) * (speedNow - speed[key]);
      const cutoff = MIN_CUTOFF + SPEED_FACTOR * Math.abs(smoothSpeed);
      const value = point[key] + smoothingFactor(cutoff, seconds) * (raw[key] - point[key]);
      return { value, smoothSpeed };
    };

    const x = axis("x");
    const y = axis("y");
    this.last = {
      point: { x: x.value, y: y.value },
      speed: { x: x.smoothSpeed, y: y.smoothSpeed },
      time: timeMs,
    };
    return this.last.point;
  }
}
