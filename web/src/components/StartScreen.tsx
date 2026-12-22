"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import type { Gesture } from "@/lib/gestures";
import { GestureBar, GUIDE } from "./GestureBar";
import { Icon } from "./Icon";
import { GESTURE_MS, LightHand } from "./LightHand";

export function StartScreen({ loading, error, onStart, children }: {
  loading: boolean;
  error: string;
  onStart: () => void;
  children?: ReactNode;
}) {
  const [turn, setTurn] = useState<{ gesture: Gesture; round: number }>({ gesture: "draw", round: 0 });
  const pinned = useRef(false); // stay on a gesture while it's pointed at
  const stage = useRef<HTMLDivElement>(null);

  const next = useCallback(() => {
    setTurn(({ gesture, round }) => {
      const index = GUIDE.findIndex((item) => item.gesture === gesture);
      return { gesture: pinned.current ? gesture : GUIDE[(index + 1) % GUIDE.length].gesture, round: round + 1 };
    });
  }, []);

  function pick(gesture: Gesture) {
    pinned.current = true;
    setTurn((turn) => (turn.gesture === gesture ? turn : { gesture, round: turn.round + 1 }));
  }

  return (
    <div className="absolute inset-0 overflow-y-auto bg-page">
      <div className="relative flex min-h-full flex-col overflow-hidden">
        <LightHand turn={turn} stage={stage} onEnd={next} />
        <header className="relative grid gap-4 px-4 pt-4 sm:px-8 sm:pt-6 xl:grid-cols-[1fr_auto_1fr] xl:items-center">
          <p className="pl-1 text-[1.0625rem] font-semibold font-stretch-expanded">Air Canvas</p>
          <GestureBar
            active={turn.gesture}
            trace={{ ms: GESTURE_MS, round: turn.round }}
            onPick={pick}
            onLeave={() => (pinned.current = false)}
          />
        </header>
        {/* The hand fills whatever space is left here. */}
        <div ref={stage} className="mt-3 min-h-64 flex-1" />
        <div className="relative flex flex-col items-center px-5 pb-8 text-center">
          {children && <div className="relative mb-8 w-full max-w-md text-left">{children}</div>}
          <h1 className="title relative mt-2 text-[2.5rem] whitespace-nowrap sm:text-6xl lg:text-[4rem]">Draw in the air</h1>
          <button className="start relative mt-7 lg:mt-6" disabled={loading} onClick={onStart}>
            {loading ? <span className="spinner" /> : <Icon name="camera" />}
            {loading ? "Starting…" : "Start camera"}
          </button>
          <p role="alert" className={`relative mt-5 max-w-sm text-sm text-pretty sm:max-w-2xl lg:mt-4 ${error ? "font-medium text-warn" : "text-muted"}`}>
            {error || "Your video stays on this device. Only your drawing is sent, when you press Solve."}
          </p>
        </div>
      </div>
    </div>
  );
}
