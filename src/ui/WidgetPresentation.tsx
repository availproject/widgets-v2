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
  children: ReactNode;
}

function Branding({ appearance, action }: { appearance?: Appearance; action?: ReactNode }) {
  const [failedLogo, setFailedLogo] = useState<string>();
  const name = appearance?.appName?.trim();
  const logo = appearance?.appLogoURL?.trim();
  if (!name && (!logo || logo === failedLogo) && !action) return null;
  return (
    <header className="nx-branding">
      {logo && logo !== failedLogo && (
        <img
          src={logo}
          alt={name ? "" : "Application logo"}
          width={24}
          height={24}
          referrerPolicy="no-referrer"
          onError={() => setFailedLogo(logo)}
        />
      )}
      {name && <span>{name}</span>}
      {action}
    </header>
  );
}

function focusedElement(doc: Document) {
  let el = doc.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el instanceof HTMLElement ? el : null;
}

function containTab(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key === "Escape") {
    event.stopPropagation();
    return;
  }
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
  appearance,
  label,
  onClose,
  opener,
  children,
}: {
  appearance?: Appearance;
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
        className="nx-dialog"
        onKeyDown={containTab}
      >
        <Branding
          appearance={appearance}
          action={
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
          }
        />
        {children}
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
        <Branding appearance={appearance} />
        {children}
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
            <DepositDialog
              appearance={appearance}
              label={label}
              opener={launcher}
              onClose={() => change(false)}
            >
              {children}
            </DepositDialog>
          </WidgetFrame>,
          document.body,
        )}
    </>
  );
}
