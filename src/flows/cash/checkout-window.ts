import type { CashSession } from "./api";

export function cashCheckoutUrl(session: CashSession | undefined) {
  for (const value of [session?.widgetUrl, session?.fallbackWidgetUrl]) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol === "https:" && !url.username && !url.password) return url.href;
    } catch {
      // The fallback link may still be usable.
    }
  }
}

export function openCashWindow() {
  if (typeof window === "undefined") return;
  const popup = window.open("about:blank", "_blank");
  if (!popup) return;
  popup.opener = null;
  popup.document.title = "Opening payment provider";
  popup.document.body.textContent = "Opening payment provider…";
  return popup;
}
