import type { Solution } from "@/lib/solution";
import { Icon } from "./Icon";

export type SolveState =
  | { status: "empty" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; solution: Solution };

export function SolutionPanel({ state, onClose }: { state: SolveState; onClose: () => void }) {
  return (
    <section aria-live="polite" aria-label="Maths solver" className="float rise relative max-h-[52dvh] overflow-y-auto p-6">
      {state.status !== "loading" && (
        <button data-air aria-label="Close" className="absolute top-4 right-4 grid size-11 cursor-pointer place-items-center rounded-full text-muted transition-colors hover:bg-soft hover:text-ink data-hover:bg-soft data-hover:text-ink" onClick={onClose}>
          <Icon name="close" />
        </button>
      )}
      {state.status === "loading" && (
        <p className="flex items-center gap-3 font-medium">
          <span className="spinner" /> Reading your handwriting…
        </p>
      )}
      {state.status === "error" && <p className="pr-14 font-medium text-warn">{state.message}</p>}
      {state.status === "done" && <Result solution={state.solution} />}
    </section>
  );
}

function Result({ solution }: { solution: Solution }) {
  if (!solution.is_maths) {
    return <p className="pr-14 font-medium text-warn">No maths found. Try writing it larger and clearer.</p>;
  }
  return (
    <div className="wrap-anywhere">
      <p className="pr-14 text-lg text-muted">{solution.problem}</p>
      <p className="mt-1 text-4xl leading-tight font-semibold tracking-tight">{solution.answer}</p>
      <ol className="mt-5 space-y-3">
        {solution.steps.map((step, i) => (
          <li key={i} className="grid grid-cols-[1.75rem_1fr] gap-3">
            <span className="grid size-7 place-items-center rounded-md bg-soft text-sm font-medium">
              {i + 1}
            </span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
