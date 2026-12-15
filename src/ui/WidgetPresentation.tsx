import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { notifyHost } from "../compat/host-events";
import { type Appearance, WidgetFrame } from "./WidgetFrame";

interface PresentationProps {
  appearance?: Appearance;
  embed?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  launcherLabel?: string;
  children: (close?: () => void) => ReactNode;
}

function focusedElement(doc: Document) {
  let el = doc.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el instanceof HTMLElement ? el : null;
}

function containTab(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab" || event.defaultPrevented) return;
  const controls = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(
      "a[href], button, input, select, textarea, iframe, [tabindex]",
    ),
  ).filter((el) => el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length > 0);
  const first = controls[0];
  const last = controls.at(-1);
  const active = focusedElement(event.currentTarget.ownerDocument);
  if (event.shiftKey ? active !== first : active !== last) return;
  event.preventDefault();
  (event.shiftKey ? last : first)?.focus();
}

function DepositDialog({
  label,
  onClose,
  opener,
  children,
}: {
  label: string;
  onClose: () => void;
  opener: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const button = closeButton.current;
    if (!button) return;
    returnTo.current ??= focusedElement(button.ownerDocument);
    button.focus({ preventScroll: true });
    return () => {
      queueMicrotask(() => {
        const target = opener.current ?? returnTo.current;
        if (!button.isConnected && target?.isConnected) target.focus({ preventScroll: true });
      });
    };
  }, [opener]);
  return (
    <div className="nx-overlay">
      <dialog
        open
        aria-modal="true"
        aria-label={label}
        className="nx-modal"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          } else containTab(event);
        }}
      >
        <button
          type="button"
          className="nx-icon nx-close"
          aria-label="Close deposit"
          ref={closeButton}
          onClick={onClose}
        >
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
            <path
              d="m4 4 10 10M14 4 4 14"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
        <div className="nx-dialog">{children}</div>
      </dialog>
    </div>
  );
}

export function WidgetPresentation({
  appearance,
  embed = true,
  open,
  defaultOpen = false,
  onOpenChange,
  onClose,
  launcherLabel,
  children,
}: PresentationProps) {
  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const launcher = useRef<HTMLButtonElement>(null);
  if (embed)
    return (
      <WidgetFrame appearance={appearance}>
        {children(onClose && (() => notifyHost(onClose)))}
      </WidgetFrame>
    );

  const controlled = open !== undefined;
  const visible = open ?? localOpen;
  const label = launcherLabel?.trim() || appearance?.heading?.trim() || "Deposit";
  function change(next: boolean) {
    if (!controlled) setLocalOpen(next);
    notifyHost(onOpenChange, next);
    if (!next) notifyHost(onClose);
  }
  return (
    <>
      {!controlled && (
        <WidgetFrame appearance={appearance} surface="launcher">
          <button
            ref={launcher}
            hidden={visible}
            className="nx-primary nx-launcher"
            type="button"
            aria-haspopup="dialog"
            aria-expanded={visible}
            onClick={() => change(true)}
          >
            {label}
          </button>
        </WidgetFrame>
      )}
      {visible &&
        typeof document !== "undefined" &&
        createPortal(
          <WidgetFrame appearance={appearance} surface="overlay">
            <DepositDialog label={label} opener={launcher} onClose={() => change(false)}>
              {children(() => change(false))}
            </DepositDialog>
          </WidgetFrame>,
          document.body,
        )}
    </>
  );
}
