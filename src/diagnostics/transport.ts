import type { WidgetAction } from "./actions";

export interface TelemetryConfig {
  posthog?: { projectToken: string; host?: string };
  /** Public browser-facing OTLP endpoint or a same-origin proxy. */
  signoz?: { logsUrl: string };
}

export function createTransport(_config?: TelemetryConfig): (action: WidgetAction) => void {
  return () => {};
}
