"use client";

import { useEffect, useState } from "react";
import type { Gesture } from "@/lib/gestures";

const UNFOLD_MS = 420;
const STAGGER_MS = 70; // each finger starts a little after the one before

// Every finger is a straight ray from the wrist, with evenly spaced joints, so all the dots line up.
const WRIST = [48, 104];
const FINGERS = [
  { angle: -23, knuckle: 45, length: 42 }, // index
  { angle: -7.5, knuckle: 47, length: 45 },
  { angle: 7.5, knuckle: 46, length: 42 },
  { angle: 22.5, knuckle: 42, length: 36 },
  { angle: -56, knuckle: 30, length: 30 }, // thumb
];

/** Which fingers are up: index, middle, ring, little finger, thumb. */
const RAISED: Record<Gesture, number[]> = {
  draw: [1, 0, 0, 0, 0],
  select: [1, 1, 0, 0, 0],
  erase: [1, 1, 1, 1, 1],
  idle: [0, 0, 0, 0, 0],
};

/** The point this far along a finger's ray. */
function along(finger: number, distance: number): [number, number] {
  const angle = (FINGERS[finger].angle * Math.PI) / 180;
  return [WRIST[0] + Math.sin(angle) * distance, WRIST[1] - Math.cos(angle) * distance];
}

/** The hand as the tracker sees it. While `active`, its fingers unfold into the gesture. */
export function GestureIcon({ gesture, active, className }: { gesture: Gesture; active: boolean; className?: string }) {
  const [elapsed, setElapsed] = useState(active ? 0 : Infinity);

  useEffect(() => {
    if (!active) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const ms = still ? Infinity : now - start;
      setElapsed(ms);
      if (ms < UNFOLD_MS + STAGGER_MS * 4) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  const before = gesture === "idle" ? 1 : 0; // a fist closes; the others open
  const ups = RAISED[gesture].map((raised, i) => {
    const t = Math.min(1, Math.max(0, (elapsed - i * STAGGER_MS) / UNFOLD_MS));
    return before + (raised - before) * (1 - (1 - t) ** 3);
  });
  const knuckles = [4, 0, 1, 2, 3].map((i) => along(i, FINGERS[i].knuckle).join(" "));

  return (
    <svg viewBox="-14 4 104 104" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round">
      {/* A closed hand is short, so it's lifted to sit level with the others. */}
      <g transform={gesture === "idle" ? "translate(0 -20)" : undefined}>
        <path d={`M${WRIST.join(" ")} L${knuckles.join(" L")} Z`} fill="currentColor" fillOpacity={0.14} opacity={0.6} />
        {ups.map((up, i) => {
          const { knuckle, length } = FINGERS[i];
          const joints = [0, 1, 2].map((j) => along(i, knuckle + (length * up * j) / 2));
          return (
            <g key={i}>
              <path d={`M${joints[0].join(" ")} L${joints[2].join(" ")}`} opacity={up} />
              {joints.map(([x, y], j) => (
                <circle
                  key={j}
                  cx={x}
                  cy={y}
                  r={j === 0 ? 4.4 : (j === 1 ? 4.4 : 6.4) * up}
                  stroke="none"
                  className={j === 2 && active ? "fill-accent" : "fill-current"}
                />
              ))}
            </g>
          );
        })}
      </g>
    </svg>
  );
}
