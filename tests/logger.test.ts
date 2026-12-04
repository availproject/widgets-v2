import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("keeps a production widget silent even when a sibling enables diagnostics", async () => {
  vi.stubEnv("DEV", false);
  // Create fresh channels so loglevel binds the spy's console method.
  vi.resetModules();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { createWidgetLogger: create } = await import("../src/diagnostics/logger");
  create()("warn", "wallet.rejected");
  create("warnings")("warn", "wallet.rejected");
  create("errors")("warn", "wallet.rejected");
  expect(warn).toHaveBeenCalledExactlyOnceWith("[Nexus Widgets] wallet.rejected");
});

it("reports opted-in wallet warnings and terminal failures without a collector or raw input", async () => {
  vi.stubEnv("DEV", false);
  vi.resetModules();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const { createTransport } = await import("../src/diagnostics/transport");
  const report = createTransport(undefined, "warnings");
  report("wallet.rejected");
  report("deposit.failed");
  report("private-wallet-payload" as never);
  report.request?.({ operation: "balances", phase: "balance", durationMs: 10, result: "failed" });
  expect(warn.mock.calls).toEqual([["[Nexus Widgets] wallet.rejected"]]);
  expect(error.mock.calls).toEqual([
    ["[Nexus Widgets] deposit.failed"],
    ["[Nexus Widgets] request.failed"],
  ]);
});
