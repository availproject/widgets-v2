import { useMemo } from "react";
import type { WidgetDiagnostics } from "../diagnostics/logger";
import {
  createTransport,
  type TelemetryConfig,
  type WidgetTransport,
} from "../diagnostics/transport";

const muted: WidgetTransport = () => {};
export function useTransport(
  config?: TelemetryConfig,
  diagnostics?: WidgetDiagnostics,
  disabled = false,
) {
  const token = config?.posthog?.projectToken;
  const host = config?.posthog?.host;
  const logsUrl = config?.signoz?.logsUrl;
  // An inline host config can change identity on every parent render.
  return useMemo(
    () =>
      disabled
        ? muted
        : createTransport(
            {
              posthog: token ? { projectToken: token, host } : undefined,
              signoz: logsUrl ? { logsUrl } : undefined,
            },
            diagnostics,
          ),
    [token, host, logsUrl, diagnostics, disabled],
  );
}
