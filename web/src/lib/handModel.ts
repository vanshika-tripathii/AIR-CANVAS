import type { Gesture } from "./gestures";

/** A 3D hand built from bones: palm towards the viewer, x right, y up, z out of the screen. */

export type Vec = [number, number, number];

type Finger = { base: Vec; lengths: Vec; width: number };
export type Pose = { flex: Vec[]; splay: number[]; thumb: Vec[] };
type Bone = { from: Vec; to: Vec; r0: number; r1: number; next: number }; // next: the bone it bends into

const FINGERS: Finger[] = [
  { base: [-0.35, 0.94, 0], lengths: [0.46, 0.28, 0.2], width: 0.112 },
  { base: [-0.08, 0.99, 0.02], lengths: [0.51, 0.32, 0.21], width: 0.116 },
  { base: [0.18, 0.94, 0], lengths: [0.47, 0.3, 0.21], width: 0.109 },
  { base: [0.41, 0.82, -0.03], lengths: [0.36, 0.21, 0.18], width: 0.094 },
];

const STRAIGHT: Vec = [6, 8, 6];
const CURLED: Vec = [78, 102, 58];
const THUMB_OUT: Vec[] = [[-0.2, 0.2, 0.06], [-0.56, 0.5, 0.14], [-0.8, 0.76, 0.16], [-0.95, 0.98, 0.14]];
const THUMB_IN: Vec[] = [[-0.2, 0.2, 0.08], [-0.48, 0.46, 0.32], [-0.33, 0.7, 0.58], [-0.07, 0.75, 0.68]];

export const REST: Pose = { flex: [STRAIGHT, STRAIGHT, STRAIGHT, STRAIGHT], splay: [9, 1, -7, -17], thumb: THUMB_OUT };

export const POSES: Record<Gesture, Pose> = {
  draw: { flex: [STRAIGHT, CURLED, CURLED, CURLED], splay: [3, 0, -3, -6], thumb: THUMB_IN },
  select: { flex: [STRAIGHT, STRAIGHT, CURLED, CURLED], splay: [12, -9, -3, -6], thumb: THUMB_IN },
  erase: REST,
  idle: { flex: [CURLED, CURLED, CURLED, CURLED], splay: [2, 0, -3, -6], thumb: THUMB_IN },
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: Vec, b: Vec, t: number): Vec => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function blendPose(a: Pose, b: Pose, t: number): Pose {
  return {
    flex: a.flex.map((f, i) => mix(f, b.flex[i], t)),
    splay: a.splay.map((s, i) => lerp(s, b.splay[i], t)),
    thumb: a.thumb.map((j, i) => mix(j, b.thumb[i], t)),
  };
}

function bones(pose: Pose): Bone[] {
  const list: Bone[] = [{ from: [0.02, -1.5, -0.12], to: [0.01, 0.05, 0], r0: 0.27, r1: 0.23, next: -1 }];
  FINGERS.forEach(({ base, lengths, width }, i) => {
    list.push({ from: [base[0] * 0.36, 0.12, 0], to: base, r0: 0.16, r1: 0.135, next: list.length + 1 });
    const splay = (pose.splay[i] * Math.PI) / 180;
    let from = base;
    let angle = 0;
    lengths.forEach((length, j) => {
      angle += (pose.flex[i][j] * Math.PI) / 180;
      const up = Math.cos(angle) * length;
      const to: Vec = [from[0] - Math.sin(splay) * up, from[1] + Math.cos(splay) * up, from[2] + Math.sin(angle) * length];
      list.push({ from, to, r0: width * (1 - 0.1 * j), r1: width * (0.9 - 0.1 * j), next: j < 2 ? list.length + 1 : -1 });
      from = to;
    });
  });
  for (let j = 0; j < 3; j++) {
    list.push({ from: pose.thumb[j], to: pose.thumb[j + 1], r0: [0.19, 0.13, 0.115][j], r1: [0.13, 0.115, 0.095][j], next: j < 2 ? list.length + 1 : -1 });
  }
  return list;
}

/** The very end of the index finger. */
export function fingertip(pose: Pose): Vec {
  const { from, to, r1 } = bones(pose)[4];
  const along = unit([to[0] - from[0], to[1] - from[1], to[2] - from[2]]);
  return [to[0] + along[0] * r1, to[1] + along[1] * r1, to[2] + along[2] * r1];
}

/** Signed distance from a point to a bone's rounded surface. */
function distance(p: Vec, { from, to, r0, r1 }: Bone): number {
  const bx = to[0] - from[0], by = to[1] - from[1], bz = to[2] - from[2];
  const px = p[0] - from[0], py = p[1] - from[1], pz = p[2] - from[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - lerp(r0, r1, t);
}

/** Distance to the whole hand, with the bones melted together where they meet. */
function surface(p: Vec, list: Bone[]): number {
  const K = 0.07;
  let d = Infinity;
  for (const bone of list) {
    const e = distance(p, bone);
    const h = Math.max(0, K - Math.abs(d - e)) / K;
    d = Math.min(d, e) - (h * h * K) / 4;
  }
  return d;
}

function slope(p: Vec, list: Bone[]): Vec {
  const e = 0.004;
  const d = surface(p, list);
  return unit([
    surface([p[0] + e, p[1], p[2]], list) - d,
    surface([p[0], p[1] + e, p[2]], list) - d,
    surface([p[0], p[1], p[2] + e], list) - d,
  ]);
}

/** Axes that travel with a bone. `side` is where its side axis starts from, so it doesn't twist. */
function frame(bone: Bone, side: Vec): [Vec, Vec, Vec] {
  const along = unit([bone.to[0] - bone.from[0], bone.to[1] - bone.from[1], bone.to[2] - bone.from[2]]);
  const k = dot(side, along);
  const s = unit([side[0] - along[0] * k, side[1] - along[1] * k, side[2] - along[2] * k]);
  return [along, s, cross(along, s)];
}

const SIDE: Vec = [1, 0, 0];

const ROW = 0.029; // space between dots, along and across the hand

type Dot = { bone: number; other: number; weight: number; at: Vec; atOther: Vec; normal: Vec };

/** Dots in even rows around the hand, like a 3D scan. Each is fixed to the bones it sits on. */
export class HandSkin {
  private dots: Dot[] = [];
  private y = -1.05;

  get count() {
    return this.dots.length;
  }

  get done() {
    return this.y > 2.2;
  }

  /** Adds the next row up, from the wrist to the fingertips. */
  addRow() {
    const rest = bones(REST);
    const frames = rest.map((b) => frame(b, SIDE));
    const y = (this.y += ROW);

    rest.forEach((b, i) => {
      // Where this row crosses the bone, going a little past its ends to cover the rounded parts.
      const t = (y - b.from[1]) / (b.to[1] - b.from[1]);
      const reach = b.r0 / Math.abs(b.to[1] - b.from[1]);
      if (t < -reach || t > 1 + reach) return;
      const centre = mix(b.from, b.to, Math.min(1, Math.max(0, t)));
      const around = Math.max(6, Math.round((2 * Math.PI * b.r0) / ROW));

      for (let k = 0; k < around; k++) {
        const angle = (k / around) * Math.PI * 2;
        const p: Vec = [centre[0], y, centre[2]];
        // Walk out from the bone, along the row, to the skin.
        let d = surface(p, rest);
        if (d > 0) return;
        for (let n = 0; n < 40 && d < -0.0015; n++) {
          p[0] -= Math.cos(angle) * d;
          p[2] -= Math.sin(angle) * d;
          d = surface(p, rest);
        }
        const near = rest.map((r) => distance(p, r));
        const bone = near.indexOf(Math.min(...near));
        if (bone !== i) continue; // another bone's row covers this spot

        // Blend only into the next or previous bone of the same finger, so fingers never pull on each other.
        let other = bone;
        for (const n of [rest[bone].next, rest.findIndex((r) => r.next === bone)]) {
          if (n >= 0 && (other === bone || near[n] < near[other])) other = n;
        }
        const weight = other === bone ? 0 : 0.5 * Math.exp(-(near[other] - near[bone]) / 0.03);
        this.dots.push({ bone, other, weight, at: local(p, rest[bone], frames[bone]), atOther: local(p, rest[other], frames[other]), normal: turn(slope(p, rest), frames[bone]) });
      }
    });
  }

  /** Writes x, y, z, normal x, y, z, glow, fade for each dot. */
  write(pose: Pose, offset: Vec, out: Float32Array) {
    const list = bones(pose);
    const frames = list.map((b) => frame(b, SIDE));
    this.dots.forEach(({ bone, other, weight, at, atOther, normal }, i) => {
      const f = frames[bone], g = frames[other];
      const a = list[bone].from, b = list[other].from;
      const o = i * 8;
      for (let k = 0; k < 3; k++) {
        const main = a[k] + f[0][k] * at[0] + f[1][k] * at[1] + f[2][k] * at[2];
        const second = weight ? b[k] + g[0][k] * atOther[0] + g[1][k] * atOther[1] + g[2][k] * atOther[2] : main;
        out[o + k] = lerp(main, second, weight) + offset[k];
        out[o + 3 + k] = f[0][k] * normal[0] + f[1][k] * normal[1] + f[2][k] * normal[2];
      }
      out[o + 6] = 0;
      const down = Math.min(1, Math.max(0, (out[o + 1] - offset[1] + 0.62) / 0.7));
      out[o + 7] = bone === 0 ? down * down : 1; // the forearm fades into the dark
    });
  }
}

function turn(v: Vec, f: [Vec, Vec, Vec]): Vec {
  return [dot(v, f[0]), dot(v, f[1]), dot(v, f[2])];
}

function local(p: Vec, bone: Bone, f: [Vec, Vec, Vec]): Vec {
  return turn([p[0] - bone.from[0], p[1] - bone.from[1], p[2] - bone.from[2]], f);
}
