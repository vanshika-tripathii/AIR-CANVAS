const PATHS = {
  shapes: "M12 3.5 16.5 11h-9L12 3.5ZM4 14.5h6.5V21H4zM17.25 14.25a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z",
  undo: "M8.5 5 4 9.5 8.5 14M4.5 9.5H14a5.25 5.25 0 0 1 0 10.5h-3",
  redo: "M15.5 5 20 9.5 15.5 14M19.5 9.5H10A5.25 5.25 0 0 0 10 20h3",
  clear: "M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.9 12.5h9.2L17.5 7M10.25 11v5M13.75 11v5",
  save: "M12 4v11M7.5 10.75 12 15.25l4.5-4.5M4.5 19.5h15",
  solve: "M4 7.5h7M7.5 4v7M14 7.5h6M4.75 14.75l5 5M9.75 14.75l-5 5M14 15.5h6M14 19h6",
  stop: "M5.5 7h7a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM14.5 11l6-3v8l-6-3M3 3l18 18",
  camera: "M5.5 7h7a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM14.5 11l6-3v8l-6-3",
  close: "M6 6l12 12M18 6 6 18",
};

export function Icon({ name, className = "size-5.5" }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      data-icon={name}
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
