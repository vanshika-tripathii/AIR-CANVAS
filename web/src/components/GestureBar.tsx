import type { CSSProperties } from "react";
import type { Gesture } from "@/lib/gestures";
import { GestureIcon } from "./GestureIcon";

export const GUIDE: { gesture: Gesture; hand: string; action: string }[] = [
  { gesture: "draw", hand: "One finger", action: "Draw" },
  { gesture: "select", hand: "Two fingers", action: "Hold to press" },
  { gesture: "erase", hand: "Open palm", action: "Erase" },
  { gesture: "idle", hand: "Fist", action: "Lift the pen" },
];

/** The four gestures in one bar. A highlight glides to the active one, with an outline that can trace its progress. */
export function GestureBar({ active, trace, onPick, onLeave }: {
  active: Gesture;
  trace?: { ms: number; round: number }; // draw the outline over this time, and again for each round
  onPick?: (gesture: Gesture) => void;
  onLeave?: () => void;
}) {
  const index = GUIDE.findIndex(({ gesture }) => gesture === active);
  return (
    <ul className="gestures" style={{ "--index": index } as CSSProperties}>
      <li aria-hidden className="glide">
        <svg className="h-full w-full overflow-visible" fill="none">
          <rect key={trace?.round} pathLength={1} className={trace ? "trace" : ""} style={trace && { animationDuration: `${trace.ms}ms` }} />
        </svg>
      </li>
      {GUIDE.map(({ gesture, hand, action }) => {
        const on = gesture === active;
        const content = (
          <>
            <GestureIcon key={String(on)} gesture={gesture} active={on} className="h-9 shrink-0 sm:h-11" />
            <span className="min-w-0">
              <span className="block text-[0.6875rem] font-semibold whitespace-nowrap sm:text-[0.9375rem]">{action}</span>
              <span className="mt-0.5 hidden text-sm whitespace-nowrap text-muted sm:block">{hand}</span>
            </span>
          </>
        );
        return (
          <li key={gesture} className="relative">
            {onPick ? (
              <button
                aria-label={`${action}: ${hand}`}
                aria-pressed={on}
                className="gesture cursor-pointer"
                onPointerEnter={() => onPick(gesture)}
                onPointerLeave={onLeave}
                onFocus={() => onPick(gesture)}
                onBlur={onLeave}
                onClick={() => onPick(gesture)}
              >
                {content}
              </button>
            ) : (
              <div className="gesture" aria-label={`${action}: ${hand}`} data-on={on || undefined}>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
