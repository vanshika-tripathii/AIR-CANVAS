"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { Gesture } from "@/lib/gestures";
import { blendPose, fingertip, HandSkin, POSES, type Vec } from "@/lib/handModel";

export const GESTURE_MS = 4400;

const SKIN = 16000; // room for this many dots
const ROWS_PER_FRAME = 2; // the hand is scanned in from the wrist up
const INK = 4200;
const RING = 220;
const STRIDE = 8;
const BUTTON: Vec = [0.62, 1.72, 0.1];

const VERTEX = `
attribute vec3 point, normal;
attribute vec2 light; // glow, fade
uniform mat3 turn;
uniform vec3 view; // x scale, y scale, y centre
uniform float size, unit, solid, floor;
varying vec3 color;
void main() {
  vec3 p = turn * (point - vec3(0., 1., 0.)) + vec3(0., 1., 0.);
  vec3 n = turn * normal;
  float near = 1. / (1. - p.z * .13);
  gl_Position = vec4(p.x * near * view.x, (p.y - view.z) * near * view.y, -p.z * .2 + solid * .016, 1.);
  float edge = pow(1. - abs(n.z), 1.7);
  float key = pow(max(dot(n, normalize(vec3(-.55, .6, .5))), 0.), 2.5);
  float shade = (.16 + .95 * edge + .8 * key) * light.y;
  // Silver on the hand, amber for what it draws.
  color = light.x > 0. ? vec3(1., .66, .3) * light.x : mix(vec3(.5, .68, .95), vec3(1.), min(shade, 1.)) * shade;
  color *= smoothstep(floor - .1, floor + .1, gl_Position.y); // fade out above the headline
  gl_PointSize = solid > 0. ? (light.y > .02 ? unit * .056 : 0.) : size * near * (light.x > 0. ? 1.15 : 1.);
}`;

const FRAGMENT = `
precision mediump float;
varying vec3 color;
void main() {
  float d = length(gl_PointCoord - .5);
  if (d > .5) discard;
  gl_FragColor = vec4(color * (1. - smoothstep(.2, .5, d)), 1.);
}`;

const ROOM_VERTEX = `
attribute vec2 corner;
void main() { gl_Position = vec4(corner, 0., 1.); }`;

/** The dark room behind the hand: drifting haze, lit cool by the hand and warm by what it draws. */
const ROOM_FRAGMENT = `
precision highp float;
uniform vec2 screen;
uniform vec3 hand, spark; // x, y from the bottom left in pixels, brightness
uniform float seconds, base; // base: where the headline starts, in pixels
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
}
float haze(vec2 p) {
  float sum = 0., size = .5;
  for (int i = 0; i < 3; i++) {
    sum += noise(p) * size;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    size *= .5;
  }
  return sum;
}
void main() {
  vec2 p = gl_FragCoord.xy / screen.y;
  float drift = seconds * .035;
  float fog = haze(p * 2.3 + vec2(drift, -drift * .6) + noise(p * 1.9 - drift) * 1.1);
  fog = smoothstep(.2, .72, fog);
  float cool = exp(-pow(distance(p, hand.xy / screen.y) * 1.55, 2.));
  float warm = exp(-pow(distance(p, spark.xy / screen.y) * 4.2, 2.));
  float air = smoothstep(-.12, .3, p.y - base / screen.y); // clear behind the text
  vec3 color = vec3(7., 8., 10.) / 255.;
  color += vec3(.105, .122, .15) * cool * (.25 + 1.2 * fog) * hand.z * air;
  color += vec3(.036, .041, .05) * fog * air;
  color += vec3(.4, .21, .07) * warm * (.4 + fog) * spark.z;
  gl_FragColor = vec4(color + (hash(gl_FragCoord.xy + fract(seconds)) - .5) * .012, 1.); // fine grain hides banding
}`;

/** The line the fingertip writes: loops, from left to right. */
function stroke(p: number): Vec {
  const a = p * Math.PI * 6;
  return [-1.05 + 2.1 * p - 0.2 * Math.sin(a), 1.95 - 0.2 * Math.cos(a), 0.12 * Math.sin(p * Math.PI * 2)];
}

const smooth = (t: number, from: number, to: number) => {
  const p = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return p * p * (3 - 2 * p);
};

type Turn = { gesture: Gesture; round: number };
type Latest = { turn: Turn; onEnd: () => void };

/**
 * A hand made of points of light, sized to fit `stage`. It acts out the gesture, then calls onEnd
 * and waits for the next round.
 */
export function LightHand({ turn, stage, onEnd }: Latest & { stage: RefObject<HTMLElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ turn, onEnd });

  useEffect(() => {
    latest.current = { turn, onEnd };
  }, [turn, onEnd]);

  useEffect(() => {
    const element = canvas.current!;
    const gl = element.getContext("webgl", { alpha: false, antialias: false });
    if (!gl) return; // the page still works without the picture
    return show(gl, element, stage.current!, () => latest.current);
  }, [stage]);

  return <canvas ref={canvas} aria-hidden className="absolute inset-0 h-full w-full" />;
}

function show(gl: WebGLRenderingContext, element: HTMLCanvasElement, stage: HTMLElement, latest: () => Latest) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const skin = new HandSkin();
  const data = new Float32Array((SKIN + INK + RING) * STRIDE);
  const ink = Array.from({ length: INK }, () => ({ at: [0, 0, 0] as Vec, speed: [0, 0, 0] as Vec, glow: 0, loose: false }));
  let nextInk = 0;

  function link(vertex: string, fragment: string) {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    return program;
  }

  function attribute(program: WebGLProgram, name: string, length: number, stride: number, offset: number) {
    const at = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, length, gl.FLOAT, false, stride, offset);
  }

  const program = link(VERTEX, FRAGMENT);
  const points = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, points);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  const uniform = (name: string) => gl.getUniformLocation(program, name);

  const room = link(ROOM_VERTEX, ROOM_FRAGMENT);
  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // one big triangle
  const [screen, handLight, sparkLight, seconds, base] = ["screen", "hand", "spark", "seconds", "base"].map((name) => gl.getUniformLocation(room, name));
  const [turn, view, size, unitSize, solid, floor] = ["turn", "view", "size", "unit", "solid", "floor"].map(uniform);
  gl.enable(gl.DEPTH_TEST);
  gl.blendFunc(gl.ONE, gl.ONE);

  let { gesture: current, round } = latest().turn;
  let pose = POSES[current];
  let time = 0; // ms into the gesture
  let ended = false;
  let offset: Vec = [0, 0, 0];
  let tip: Vec | null = null;
  const pointer = { x: 0, y: 0 };
  const lean = { x: 0, y: 0 };
  let shown = 0; // how far the light has come up
  let warmth = 0; // of the glow where the hand draws or presses

  function addInk(at: Vec) {
    const spread = () => (Math.random() - 0.5) * 0.007;
    const drop = ink[nextInk++ % INK];
    drop.at = [at[0] + spread(), at[1] + spread(), at[2] + spread()];
    drop.speed = [0, 0, 0];
    drop.glow = 0.8;
    drop.loose = false;
  }

  function enter(turn: Turn) {
    ({ gesture: current, round } = turn);
    time = 0;
    ended = false;
    tip = null;
    if (current === "draw") for (const drop of ink) drop.loose = true;
    // There must be something to erase, even when this gesture is chosen first.
    if (current === "erase" && ink.filter((d) => d.glow > 0.2 && !d.loose).length < INK / 3) {
      for (let i = 0; i < INK; i++) addInk(stroke(i / INK));
    }
  }

  /** Where the hand should be now. */
  function goal(s: number): Vec {
    const from = fingertip(pose);
    if (current === "draw") {
      const at = stroke(smooth(s, 0.18, 0.86));
      return [at[0] - from[0], at[1] - from[1], at[2] - from[2]];
    }
    if (current === "select") return [BUTTON[0] - from[0], BUTTON[1] - from[1] + 0.07, BUTTON[2] - from[2]]; // the pad, not the nail, on the centre
    if (current === "erase") {
      return [-1.35 + 2.5 * smooth(s, 0.14, 0.72) - 1.15 * smooth(s, 0.76, 1), 0.08 + 0.05 * Math.sin(s * 25), 0.1];
    }
    return [0, 0.2 + 0.04 * Math.sin(s * Math.PI * 2), 0];
  }

  function step(ms: number) {
    const { turn, onEnd } = latest();
    if (turn.round !== round) enter(turn);
    time += ms;
    if (time >= GESTURE_MS && !ended) {
      ended = true;
      onEnd();
    }
    const s = time / GESTURE_MS;
    const dt = ms / 1000;

    pose = blendPose(pose, POSES[current], 1 - Math.exp(-dt * 7));
    const to = goal(s);
    const follow = 1 - Math.exp(-dt * (current === "draw" ? 5 + 20 * smooth(s, 0.1, 0.18) : 5));
    offset = offset.map((v, k) => v + (to[k] - v) * follow) as Vec;

    if (current === "draw" && s > 0.18 && s < 0.88) {
      const local = fingertip(pose);
      const now = local.map((v, k) => v + offset[k]) as Vec;
      const last: Vec = tip ?? now;
      const count = Math.min(320, Math.ceil(Math.hypot(now[0] - last[0], now[1] - last[1]) * 680));
      for (let i = 0; i < count; i++) addInk(last.map((v, k) => v + (now[k] - v) * (i / count)) as Vec);
      tip = now;
    }
    for (const drop of ink) {
      if (!drop.glow) continue;
      if (current === "erase" && s > 0.1 && !drop.loose) {
        const dx = drop.at[0] - offset[0], dy = drop.at[1] - offset[1] - 1.1;
        if (Math.abs(dx) < 0.42 && Math.abs(dy) < 1.1) {
          drop.loose = true;
          drop.speed = [0.5 + Math.random() * 1.1, dy * 0.6 + Math.random() - 0.4, Math.random() * 1.2];
        }
      }
      if (drop.loose) {
        drop.glow *= Math.exp(-dt * 2.4);
        if (drop.glow < 0.01) drop.glow = 0;
        for (let k = 0; k < 3; k++) {
          drop.at[k] += drop.speed[k] * dt;
          drop.speed[k] *= Math.exp(-dt * 1.6);
        }
      }
    }
    const lit = (current === "draw" && s > 0.18 && s < 0.88) || (current === "select" && s > 0.28 && s < 0.8) || (current === "erase" && s > 0.2 && s < 0.7);
    warmth += (Number(lit) - warmth) * (1 - Math.exp(-dt * 4));
    lean.x += (pointer.x - lean.x) * (1 - Math.exp(-dt * 4));
    lean.y += (pointer.y - lean.y) * (1 - Math.exp(-dt * 4));
  }

  function draw(now: number) {
    const ratio = Math.min(2, devicePixelRatio);
    const width = Math.round(element.clientWidth * ratio), height = Math.round(element.clientHeight * ratio);
    if (!width || !height) return;
    if (element.width !== width || element.height !== height) {
      element.width = width;
      element.height = height;
    }
    gl.viewport(0, 0, width, height);

    for (let i = 0; i < ROWS_PER_FRAME && !skin.done; i++) skin.addRow();
    shown += (Number(skin.done) - shown) * 0.04;
    skin.write(pose, offset, data);
    const yaw = 0.34 + lean.x * 0.3 + Math.sin(now / 2600) * 0.05, pitch = -0.06 + lean.y * 0.16;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    let o = SKIN * STRIDE;
    for (const { at, glow } of ink) {
      if (!glow) continue;
      data.set([...at, 0, 0, 1, glow, 1], o);
      o += STRIDE;
    }
    // The button being pressed: a ring around the fingertip, facing the viewer. It fills up, then bursts.
    const s = time / GESTURE_MS;
    const seen = current === "select" ? smooth(s, 0.05, 0.2) : 0;
    const full = smooth(s, 0.28, 0.66);
    const burst = smooth(s, 0.68, 0.95);
    for (let i = 0; seen && i < RING; i++) {
      const a = (i / RING) * Math.PI * 2;
      const r = 0.21 + burst * 0.4;
      const across = Math.sin(a) * r, up = Math.cos(a) * r;
      const glow = seen * (i / RING < full && full > 0 ? 1 : 0.22) * (1 - burst);
      const at = [BUTTON[0] + across * cy + up * sp * sy, BUTTON[1] + up * cp, BUTTON[2] + across * sy - up * sp * cy];
      data.set([...at, 0, 0, 1, Math.max(glow, 1e-4), 1], o);
      o += STRIDE;
    }

    // Pixels for one palm length. The drawing, from wrist to the top of a stroke, is about 2.5 of them.
    const space = stage.offsetHeight * ratio;
    const unit = Math.min(space / 2.5, width * 0.31);
    const top = stage.offsetTop * ratio + (space - unit * 2.5) / 2;
    const middle = 2.35 - (height / 2 - top) / unit;
    const onScreen = (x: number, y: number): [number, number] => [width / 2 + x * cy * unit, height / 2 + (y - middle) * unit];

    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(room);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    attribute(room, "corner", 2, 0, 0);
    gl.uniform2f(screen, width, height);
    gl.uniform1f(seconds, now / 1000);
    gl.uniform1f(base, height - stage.offsetTop * ratio - space);
    gl.uniform3f(handLight, ...onScreen(offset[0], offset[1] + 0.95), shown);
    const finger = fingertip(pose);
    const reach = current === "erase" ? 0.45 : finger[0]; // the palm's leading edge, or the fingertip
    gl.uniform3f(sparkLight, ...onScreen(offset[0] + reach, offset[1] + finger[1]), warmth);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    attribute(program, "point", 3, STRIDE * 4, 0);
    attribute(program, "normal", 3, STRIDE * 4, 12);
    attribute(program, "light", 2, STRIDE * 4, 24);
    gl.uniformMatrix3fv(turn, false, [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy]);
    gl.uniform3f(view, (2 * unit) / width, (2 * unit) / height, middle);
    gl.uniform1f(size, Math.max(1.5 * ratio, unit * 0.0135));
    gl.uniform1f(unitSize, unit);
    gl.uniform1f(floor, 1 - (2 * (stage.offsetTop * ratio + space)) / height);

    // First an invisible solid hand, so near fingers hide what is behind them. Then the light.
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.colorMask(false, false, false, false);
    gl.depthMask(true);
    gl.uniform1f(solid, 1);
    gl.drawArrays(gl.POINTS, 0, skin.count);
    gl.colorMask(true, true, true, true);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.uniform1f(solid, 0);
    gl.drawArrays(gl.POINTS, 0, skin.count);
    gl.drawArrays(gl.POINTS, SKIN, o / STRIDE - SKIN);
    gl.depthMask(true);
  }

  let last = performance.now();
  let frame = requestAnimationFrame(function tick(now) {
    // With reduced motion, only the pose changes, at once.
    if (still) {
      pose = POSES[latest().turn.gesture];
      offset = [0, 0, 0];
    } else {
      step(Math.min(50, Math.max(0, now - last)));
    }
    last = now;
    draw(still ? 0 : now);
    frame = requestAnimationFrame(tick);
  });

  function onMove(e: PointerEvent) {
    if (e.pointerType === "touch") return;
    pointer.x = (e.clientX / innerWidth) * 2 - 1;
    pointer.y = (e.clientY / innerHeight) * 2 - 1;
  }
  window.addEventListener("pointermove", onMove);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", onMove);
  };
}
