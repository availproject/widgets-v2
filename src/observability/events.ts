import type { WidgetAction } from "../diagnostics/actions";
import type { Observation } from "./sinks";

export function createObservations() {
  let attemptId: string | undefined;
  let committed = false;
  return (action: WidgetAction): Observation[] => {
    const records: Observation[] = [];
    const time = Date.now();
    const severity = action.endsWith(".failed")
      ? "ERROR"
      : action === "wallet.rejected" || action === "quote.expired"
        ? "WARN"
        : "INFO";
    const add = (event: Observation["event"], result?: Observation["result"]) => {
      records.push({ event, action, severity, attemptId, result, time });
    };
    if (
      !attemptId &&
      [
        "wallet.selected",
        "cash.selected",
        "deposit.started",
        "onramp.started",
        "quote.requested",
      ].includes(action)
    ) {
      attemptId = crypto.randomUUID();
      committed = false;
      add("widget_attempt_started");
    }
    add("widget_action");
    if (
      ["quote.ready", "wallet.connected", "onramp.funded", "deposit.confirmed"].includes(action)
    ) {
      add("widget_sdk_result", "succeeded");
    } else if (severity === "ERROR" || action === "wallet.rejected") {
      add("widget_sdk_result", action === "wallet.rejected" ? "cancelled" : "failed");
    }
    if (
      attemptId &&
      !committed &&
      ["intent.submitted", "native.sent", "deposit.confirmed"].includes(action)
    ) {
      committed = true;
      add("widget_attempt_committed");
    }
    if (
      attemptId &&
      (action === "deposit.confirmed" ||
        action === "deposit.failed" ||
        action === "onramp.failed" ||
        ((action === "cancel" || action === "navigation.back") && !committed))
    ) {
      add(
        "widget_attempt_outcome",
        action === "deposit.confirmed"
          ? "succeeded"
          : action === "cancel" || action === "navigation.back"
            ? "cancelled"
            : "failed",
      );
      attemptId = undefined;
    }
    if (action === "navigation.back") attemptId = undefined;
    return records;
  };
}
