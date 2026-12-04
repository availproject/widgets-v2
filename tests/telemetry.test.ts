import { afterEach, expect, it, vi } from "vitest";
import type { WidgetAction } from "../src/diagnostics/actions";
import { createTransport } from "../src/diagnostics/transport";
import { createObservations } from "../src/observability/events";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("records commitment once and waits for final deposit confirmation", () => {
  const observe = createObservations();
  const started = observe("wallet.selected");
  expect(started.map(({ event }) => event)).toContain("widget_attempt_started");
  expect(observe("approval.requested").map(({ event }) => event)).toEqual(["widget_action"]);
  expect(observe("native.sent").map(({ event }) => event)).toContain("widget_attempt_committed");
  expect(observe("intent.submitted").map(({ event }) => event)).not.toContain(
    "widget_attempt_committed",
  );
  expect(observe("wallet.rejected").map(({ event }) => event)).not.toContain(
    "widget_attempt_outcome",
  );
  expect(observe("deposit.confirmed")).toContainEqual(
    expect.objectContaining({
      event: "widget_attempt_outcome",
      attemptId: started[0].attemptId,
      result: "succeeded",
    }),
  );
});

it("batches allowlisted actions into both collectors without leaking a raw caller value", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", {});
  const post = vi.fn().mockRejectedValue(new Error("Collector offline"));
  vi.stubGlobal("fetch", post);
  const track = createTransport({
    posthog: { projectToken: "public-project-token" },
    signoz: { logsUrl: "https://collector.example.org/v1/logs" },
  });
  track("wallet.selected");
  track("token.selected");
  track("secret-wallet-data" as WidgetAction);
  await vi.runAllTimersAsync();
  expect(post).toHaveBeenCalledTimes(2);
  const body = post.mock.calls.map(([, options]) => options.body).join(" ");
  expect(body).not.toContain("secret-wallet-data");
  expect(body).toContain("widget_attempt_started");
  expect(body).toContain("token.selected");
  expect(body).toContain("resourceLogs");
  expect(post.mock.calls[0][1]).toMatchObject({
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
});

it("records the API operation and duration without serializing addresses or query values", async () => {
  const { observeFetch } = await import("../src/observability/requests");
  const report = vi.fn();
  const response = new Response("[]", { status: 200 });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  expect(
    await observeFetch(report)(
      "https://example.org/api/v1/intent/balances/private-wallet?user=private-user",
    ),
  ).toBe(response);
  expect(report).toHaveBeenCalledExactlyOnceWith({
    operation: "balances",
    phase: "balance",
    durationMs: expect.any(Number),
    result: "succeeded",
  });
  expect(JSON.stringify(report.mock.calls)).not.toContain("private-");
});
