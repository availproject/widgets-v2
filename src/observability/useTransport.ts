import { useMemo } from "react";
import { createTransport, type TelemetryConfig } from "../diagnostics/transport";

export function useTransport(config?: TelemetryConfig) {
  const token = config?.posthog?.projectToken;
  const host = config?.posthog?.host;
  const logsUrl = config?.signoz?.logsUrl;
  // An inline host config can change identity on every parent render.
  return useMemo(
    () =>
      createTransport({
        posthog: token ? { projectToken: token, host } : undefined,
        signoz: logsUrl ? { logsUrl } : undefined,
      }),
    [token, host, logsUrl],
  );
}
