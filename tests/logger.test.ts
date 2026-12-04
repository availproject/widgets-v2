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
