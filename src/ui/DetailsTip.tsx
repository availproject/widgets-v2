import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";

export function DetailsTip({
  label,
  children,
  trigger,
  showIcon = trigger === undefined || trigger === null,
}: {
  label: string;
  children: ReactNode;
  trigger?: ReactNode;
  showIcon?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const id = useId();
  const close = useCallback(() => {
    setOpen(false);
    setPinned(false);
  }, []);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (root.current && !event.composedPath().includes(root.current)) close();
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open, close]);
  return (
    <span
      className="nx-spend-tip"
      ref={root}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={() => {
        if (!pinned) setOpen(false);
      }}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={close}
        onClick={() => {
          setPinned(!pinned);
          setOpen(!pinned);
        }}
      >
        {trigger}
        {showIcon && (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.3" />
            <path d="M8 7.2V11" stroke="currentColor" strokeLinecap="round" strokeWidth="1.3" />
            <circle cx="8" cy="5.2" r=".8" fill="currentColor" />
          </svg>
        )}
      </button>
      {open && (
        <span role="tooltip" id={id} className="nx-spend-tip-content">
          {children}
        </span>
      )}
    </span>
  );
}
