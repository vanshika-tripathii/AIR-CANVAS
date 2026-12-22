"use client";

import { useEffect, useRef, useState, type ComponentProps, type CSSProperties } from "react";
import type { Drawing } from "@/lib/drawing";
import { AirCanvasEngine, type EngineState } from "@/lib/engine";
import type { Solution } from "@/lib/solution";
import { GestureBar } from "./GestureBar";
import { Icon } from "./Icon";
import { SolutionPanel, type SolveState } from "./SolutionPanel";
import { StartScreen } from "./StartScreen";

const COLORS = [
  { name: "Blue", value: "#2f7bff" },
  { name: "Green", value: "#16b364" },
  { name: "Red", value: "#f04438" },
  { name: "Yellow", value: "#fdc700" },
];

function cameraError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") {
    return "Camera access is blocked. Allow the camera for this site in your browser, then try again.";
  }
  if (name === "NotFoundError") return "No camera found. Connect one, then try again.";
  if (name === "NotReadableError") return "Another app is using the camera. Close it, then try again.";
  if (!navigator.mediaDevices) return "This browser can't use the camera here. Open the site over HTTPS.";
  return "Hand tracking didn't load. Check your connection, then try again.";
}

export function AirCanvas() {
  const video = useRef<HTMLVideoElement>(null);
  const ink = useRef<HTMLCanvasElement>(null);
  const cursor = useRef<HTMLCanvasElement>(null);
  const engine = useRef<AirCanvasEngine | null>(null);
  const drawing = useRef<Drawing | null>(null);

  const [status, setStatus] = useState<"off" | "loading" | "on">("off");
  const [error, setError] = useState("");
  const [aspect, setAspect] = useState(16 / 9);
  const [color, setColor] = useState(COLORS[0].value);
  const [shapes, setShapes] = useState(false);
  const [state, setState] = useState<EngineState>({ gesture: "idle", canUndo: false, canRedo: false });
  const [solve, setSolve] = useState<SolveState>({ status: "empty" });

  function stopCamera() {
    engine.current?.stop("manual");
    engine.current = null;
    setStatus("off");
  }

  useEffect(() => {
    function onHidden() {
      if (document.visibilityState === "hidden") stopCamera();
    }
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onHidden);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onHidden);
      engine.current?.stop("manual");
      engine.current = null;
    };
  }, []);

  async function start() {
    engine.current?.stop("manual");
    setStatus("loading");
    setError("");
    const next = new AirCanvasEngine({
      video: video.current!,
      ink: ink.current!,
      cursor: cursor.current!,
      drawing: drawing.current,
      onChange: setState,
      onStop: (reason) => {
        engine.current = null;
        setStatus("off");
        if (reason === "idle") {
          setError("Camera turned off after 30 seconds with no hand. Start it again to carry on with your drawing.");
        }
      },
    });
    next.color = color;
    next.shapes = shapes;
    engine.current = next;
    try {
      await next.start();
      if (engine.current !== next) return; // stopped while loading
      drawing.current = next.drawing;
      setStatus("on");
    } catch (reason) {
      console.error(reason);
      setError(cameraError(reason));
      setStatus("off");
    }
  }

  function chooseColor(value: string) {
    setColor(value);
    engine.current!.color = value;
  }

  function toggleShapes() {
    setShapes(!shapes);
    engine.current!.shapes = !shapes;
  }

  async function solveDrawing() {
    const image = engine.current!.solverImage();
    if (!image) {
      setSolve({ status: "error", message: "Write a maths problem first." });
      return;
    }
    setSolve({ status: "loading" });
    try {
      const response = await fetch("/api/solve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image }),
      });
      // A hosting timeout returns an HTML page, not JSON.
      const data = await response.json().catch(() => ({ error: "The solver didn't respond. Try again." }));
      if (!response.ok || data.error) throw new Error(data.error);
      setSolve({ status: "done", solution: data as Solution });
    } catch (reason) {
      const message =
        reason instanceof TypeError ? "Couldn't reach the server. Check your connection." : (reason as Error).message;
      setSolve({ status: "error", message });
    }
  }

  const on = status === "on";
  const solution = solve.status !== "empty" && <SolutionPanel state={solve} onClose={() => setSolve({ status: "empty" })} />;

  return (
    <div className="relative h-dvh overflow-hidden" style={{ "--aspect": aspect } as CSSProperties}>
      <div className={`stage ${on ? "" : "invisible"}`}>
        <video
          ref={video}
          muted
          playsInline
          onLoadedMetadata={(e) => setAspect(e.currentTarget.videoWidth / e.currentTarget.videoHeight)}
          className="absolute inset-0 h-full w-full -scale-x-100"
        />
        <canvas ref={ink} className="absolute inset-0 h-full w-full" />
      </div>

      {on ? (
        <>
          <div className="scrim-top absolute inset-x-0 top-0 grid grid-cols-6 gap-1 px-2 pt-3 pb-28 md:flex md:items-start lg:px-5 lg:pt-4">
            <h1 className="hidden flex-1 pt-3 pl-3 text-[1.0625rem] font-semibold font-stretch-expanded whitespace-nowrap lg:block">Air Canvas</h1>
            {COLORS.map(({ name, value }) => (
              <button key={name} data-air aria-pressed={color === value} onClick={() => chooseColor(value)} className="tool swatch">
                <span className="disc"><span style={{ background: value }} /></span>
                {name}
              </button>
            ))}
            <Divider />
            <button data-air className="tool" aria-pressed={shapes} onClick={toggleShapes}>
              <Disc icon="shapes" />
              <span>Shapes<span className="max-lg:hidden"> {shapes ? "on" : "off"}</span></span>
            </button>
            <Divider />
            <button data-air className="tool max-md:order-1" disabled={!state.canUndo} onClick={() => engine.current!.undo()}>
              <Disc icon="undo" />Undo
            </button>
            <button data-air className="tool max-md:order-1" disabled={!state.canRedo} onClick={() => engine.current!.redo()}>
              <Disc icon="redo" />Redo
            </button>
            <button data-air className="tool max-md:order-1" disabled={!state.canUndo} onClick={() => engine.current!.clear()}>
              <Disc icon="clear" />Clear
            </button>
            <button data-air className="tool max-md:order-1" disabled={!state.canUndo} onClick={() => engine.current!.save()}>
              <Disc icon="save" />Save
            </button>
            <button
              data-air
              className="tool tool-main max-md:order-1 max-md:col-span-2"
              disabled={solve.status === "loading"}
              onClick={solveDrawing}
            >
              <span className="disc">{solve.status === "loading" ? <span className="spinner" /> : <Icon name="solve" />}</span>
              {solve.status === "loading" ? "Solving…" : "Solve"}
            </button>
            <div className="contents md:flex md:flex-1 md:justify-end">
              <button data-air aria-label="Stop camera" className="tool tool-stop" onClick={stopCamera}>
                <Disc icon="stop" />
                <span>Stop<span className="max-lg:hidden"> camera</span></span>
              </button>
            </div>
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-4 p-4 sm:p-6">
            {solution && <div className="pointer-events-auto w-full max-w-md self-center lg:self-end">{solution}</div>}
            <GestureBar active={state.gesture} />
          </div>
        </>
      ) : (
        <StartScreen loading={status === "loading"} error={error} onStart={start}>
          {solution}
        </StartScreen>
      )}

      {/* Above the buttons, so the hand cursor shows on top of them. */}
      <canvas ref={cursor} className={`stage pointer-events-none ${on ? "" : "invisible"}`} />
    </div>
  );
}

function Divider() {
  return <span aria-hidden className="mx-2 mt-2.5 hidden h-7 w-px bg-ink/20 md:block" />;
}

function Disc({ icon }: { icon: ComponentProps<typeof Icon>["name"] }) {
  return <span className="disc"><Icon name={icon} /></span>;
}
