import { useMemo } from "react";
import type { WidgetDiagnostics } from "../diagnostics/logger";
import { createTransport, type TelemetryConfig } from "../diagnostics/transport";

export function useTransport(config?: TelemetryConfig, diagnostics?: WidgetDiagnostics) {
  const token = config?.posthog?.projectToken;
  const host = config?.posthog?.host;
  const logsUrl = config?.signoz?.logsUrl;
  // An inline host config can change identity on every parent render.
  return useMemo(
    () =>
      createTransport(
        {
          posthog: token ? { projectToken: token, host } : undefined,
          signoz: logsUrl ? { logsUrl } : undefined,
        },
        diagnostics,
      ),
    [token, host, logsUrl, diagnostics],
  );
}
