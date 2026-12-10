import { type PointerEvent, type ReactNode, useLayoutEffect, useRef } from "react";
import styles from "./selector-sheet.css?inline";

export function SelectorSheet({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack(): void;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const drag = useRef<number | undefined>(undefined);
  const moved = useRef(false);
  const paint = useRef<number | undefined>(undefined);
  const resetDrag = () => {
    if (paint.current !== undefined) cancelAnimationFrame(paint.current);
    const dialog = sheet.current;
    if (dialog) {
      dialog.style.transition = "";
      dialog.style.transform = "";
      (dialog.previousElementSibling as HTMLElement).style.opacity = "";
    }
    drag.current = undefined;
  };
  function followGrip(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current === undefined || !sheet.current) return;
    const distance = Math.max(0, event.clientY - drag.current);
    moved.current ||= distance >= 4;
    const dialog = sheet.current;
    if (paint.current !== undefined) cancelAnimationFrame(paint.current);
    paint.current = requestAnimationFrame(() => {
      dialog.style.transition = "none";
      dialog.style.transform = `translateY(${distance}px)`;
      (dialog.previousElementSibling as HTMLElement).style.opacity = String(
        Math.max(0, 1 - distance / 400),
      );
    });
  }
  useLayoutEffect(() => {
    const dialog = sheet.current;
    if (!dialog) return;
    const root = dialog.getRootNode() as ShadowRoot | Document;
    const previous = root.activeElement;
    dialog.focus({ preventScroll: true });
    return () => {
      if (paint.current !== undefined) cancelAnimationFrame(paint.current);
      queueMicrotask(() => {
        if (
          previous instanceof HTMLElement &&
          (!root.activeElement || dialog.contains(root.activeElement))
        ) {
          previous.focus({ preventScroll: true });
        }
      });
    };
  }, []);
  return (
    <>
      <style>{styles}</style>
      <button
        type="button"
        className="nx-selector-scrim"
        aria-label={`Dismiss ${title}`}
        tabIndex={-1}
        onClick={onBack}
      />
      <dialog
        open
        ref={sheet}
        className="nx-selector-sheet"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onBack();
          } else if (event.key === "Tab") {
            const focusable = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>(
                "a[href],button,input,select,textarea,[tabindex]",
              ),
            ).filter(
              (control) =>
                control.tabIndex >= 0 &&
                !control.matches(":disabled") &&
                control.getClientRects().length > 0,
            );
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (
              event.shiftKey &&
              (event.target === first || event.target === event.currentTarget)
            ) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && event.target === last) {
              event.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <button
          type="button"
          className="nx-selector-grip"
          aria-label="Dismiss sheet"
          onClick={(event) => {
            if (!moved.current || event.detail === 0) onBack();
          }}
          onPointerDown={(event) => {
            moved.current = false;
            drag.current = event.clientY;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={followGrip}
          onPointerUp={(event) => {
            const distance = drag.current === undefined ? 0 : event.clientY - drag.current;
            moved.current ||= distance >= 4;
            resetDrag();
            if (distance >= 90) onBack();
          }}
          onPointerCancel={resetDrag}
        >
          <span />
        </button>
        {children}
      </dialog>
    </>
  );
}
