import type { TelemetryConfig } from "../diagnostics/transport";

export interface Observation {
  event:
    | "widget_action"
    | "widget_attempt_started"
    | "widget_sdk_result"
    | "widget_attempt_committed"
    | "widget_attempt_outcome";
  action: string;
  phase?: "initialization" | "balance" | "quote" | "execution" | "history";
  durationMs?: number;
  severity: "INFO" | "WARN" | "ERROR";
  attemptId?: string;
  result?: "succeeded" | "failed" | "cancelled";
  time: number;
}

function endpoint(input: string, suffix = "") {
  try {
    const url = new URL(input, globalThis.location?.origin);
    if (
      url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))
    )
      return;
    if (url.username || url.password || url.search || url.hash) return;
    url.pathname = url.pathname.replace(/\/$/, "") + suffix;
    return url.href;
  } catch {
    return;
  }
}

async function post(url: string, payload: unknown) {
  // Observability must never interrupt the wallet or make a retry repeat a transaction.
  try {
    await fetch(url, {
      method: "POST",
      body: JSON.stringify(payload),
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      keepalive: true,
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // A blocked or unavailable collector has no bearing on the deposit outcome.
  }
}

function fields(record: Observation) {
  return {
    surface: "nexus-widget",
    mode: "deposit",
    action: record.action,
    severity: record.severity,
    ...(record.result && { result: record.result }),
    ...(record.phase && { phase: record.phase }),
    ...(record.durationMs !== undefined && { durationMs: record.durationMs }),
    ...(record.attemptId && { attempt_id: record.attemptId }),
  };
}

export function createExport(config: TelemetryConfig, session: string) {
  const token = config.posthog?.projectToken;
  const analytics =
    token && endpoint(config.posthog?.host ?? "https://us.i.posthog.com", "/batch/");
  const logs = config.signoz && endpoint(config.signoz.logsUrl);
  if (!analytics && !logs) return;
  return async (batch: Observation[]) => {
    const requests = [];
    if (analytics) {
      requests.push(
        post(analytics, {
          api_key: token,
          batch: batch.map((record) => ({
            event: record.event,
            timestamp: new Date(record.time).toISOString(),
            properties: {
              distinct_id: session,
              $process_person_profile: false,
              $ip: null,
              ...fields(record),
            },
          })),
        }),
      );
    }
    if (logs) {
      requests.push(
        post(logs, {
          resourceLogs: [
            {
              resource: {
                attributes: [{ key: "service.name", value: { stringValue: "nexus-widget" } }],
              },
              scopeLogs: [
                {
                  scope: { name: "avail.widgets" },
                  logRecords: batch.map((record) => ({
                    timeUnixNano: String(BigInt(record.time) * 1_000_000n),
                    severityText: record.severity,
                    severityNumber: { INFO: 9, WARN: 13, ERROR: 17 }[record.severity],
                    body: { stringValue: record.event },
                    attributes: Object.entries(fields(record)).map(([key, value]) => ({
                      key,
                      value:
                        typeof value === "number"
                          ? { intValue: String(value) }
                          : { stringValue: value },
                    })),
                  })),
                },
              ],
            },
          ],
        }),
      );
    }
    await Promise.all(requests);
  };
}
