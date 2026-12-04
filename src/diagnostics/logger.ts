/// <reference types="vite/client" />
import log from "loglevel";

export type WidgetDiagnostics = "off" | "errors" | "warnings";
export type WidgetLogLevel = "debug" | "info" | "warn" | "error";

export type WidgetLogEvent =
  | "widget.opened"
  | "wallet.connected"
  | "wallet.disconnected"
  | "wallet.rejected"
  | "quote.requested"
  | "quote.expired"
  | "intent.submitted"
  | "deposit.confirmed"
  | "request.failed";

const priority = { debug: 0, info: 1, warn: 2, error: 3, silent: 4 } as const;
const channel = log.getLogger(Symbol("avail.widgets"));
channel.setLevel("debug", false);

function developmentLevel(): WidgetLogLevel | "silent" {
  const setting: unknown = import.meta.env?.VITE_WIDGET_LOG_LEVEL;
  switch (setting) {
    case "silent":
    case "debug":
    case "info":
    case "warn":
    case "error":
      return setting;
    default:
      return "info";
  }
}

/** Pass an event name only. Wallet payloads and raw exceptions must stay out of logs. */
export function createWidgetLogger(diagnostics: WidgetDiagnostics = "off") {
  const threshold = import.meta.env?.DEV
    ? developmentLevel()
    : ({ off: "silent", warnings: "warn", errors: "error" } as const)[diagnostics];

  return (level: WidgetLogLevel, event: WidgetLogEvent) => {
    if (priority[level] >= priority[threshold]) channel[level](`[Nexus Widgets] ${event}`);
  };
}
