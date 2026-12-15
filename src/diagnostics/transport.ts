import { createObservations } from "../observability/events.js";
import type { RequestMetric } from "../observability/requests.js";
import { createExport, type Observation } from "../observability/sinks.js";
import { type WidgetAction, widgetActions } from "./actions.js";
import { createWidgetLogger, type WidgetDiagnostics, type WidgetLogLevel } from "./logger.js";

export interface TelemetryConfig {
  posthog?: { projectToken: string; host?: string };
  /** Public browser-facing OTLP endpoint or a same-origin proxy. */
  signoz?: { logsUrl: string };
}

const knownActions = new Set<string>(widgetActions);

export interface WidgetTransport {
  (action: WidgetAction): void;
  request?: (metric: RequestMetric) => void;
}

function createCollectorTransport(config?: TelemetryConfig): WidgetTransport {
  if (!config || typeof window === "undefined" || !globalThis.crypto?.randomUUID) return () => {};
  const send = createExport(config, crypto.randomUUID());
  if (!send) return () => {};

  const observe = createObservations();
  const queue: Observation[] = [];
  let scheduled = false;

  function schedule() {
    if (scheduled || !queue.length) return;
    scheduled = true;
    setTimeout(async () => {
      try {
        await send?.(queue.splice(0, 24));
      } finally {
        scheduled = false;
        schedule();
      }
    }, 250);
  }

  const enqueue = (observations: Observation[]) => {
    queue.push(...observations);
    if (queue.length > 48) queue.splice(0, queue.length - 48);
    schedule();
  };
  const track: WidgetTransport = (action) => {
    enqueue(observe(action));
  };
  track.request = ({ operation, phase, result, durationMs }) => {
    enqueue([
      {
        event: "widget_sdk_result",
        action: operation,
        phase,
        result,
        durationMs,
        time: Date.now(),
        severity: result === "failed" ? "ERROR" : result === "cancelled" ? "WARN" : "INFO",
      },
    ]);
  };
  return track;
}

function actionLevel(action: WidgetAction): WidgetLogLevel {
  if (action.endsWith(".failed")) return "error";
  if (action === "wallet.rejected" || action === "quote.expired") return "warn";
  if (
    ["widget.opened", "wallet.connected", "intent.submitted", "deposit.confirmed"].includes(action)
  )
    return "info";
  return "debug";
}

export function createTransport(
  config?: TelemetryConfig,
  diagnostics: WidgetDiagnostics = "off",
): WidgetTransport {
  const collect = createCollectorTransport(config);
  const log = createWidgetLogger(diagnostics);
  const dispatch: WidgetTransport = (action) => {
    if (!knownActions.has(action)) return;
    log(actionLevel(action), action);
    collect(action);
  };
  if (collect.request || diagnostics !== "off" || import.meta.env?.DEV) {
    dispatch.request = (metric) => {
      if (metric.result === "failed") log("error", "request.failed");
      collect.request?.(metric);
    };
  }
  return dispatch;
}
