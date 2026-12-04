import { afterEach, expect, it, vi } from "vitest";
import { activeIntentJournal } from "../src/execution/active-intent";

afterEach(() => vi.unstubAllGlobals());
it("holds a wallet prompt across reloads and isolates it by wallet and route", () => {
  const records = new Map<string, string>();
  vi.stubGlobal("location", { origin: "https://example.test" });
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => records.get(k) ?? null,
    setItem: (k: string, v: string) => records.set(k, v),
    removeItem: (k: string) => records.delete(k),
  });
  const id = `0x${"12".repeat(32)}`,
    second = `0x${"34".repeat(32)}`;
  const journal = activeIntentJournal({ route: "exactIn" }, "Alice");
  journal.begin(id);
  journal.step(id, { kind: "native", state: "waiting", label: "Deposit", chainId: "1" });
  const restored = activeIntentJournal({ route: "exactIn" }, "alice");
  expect(restored.read()).toEqual({ id, phase: "wallet", transactions: [] });
  expect(() => restored.begin(second)).toThrow(/previous/);
  expect(activeIntentJournal({ route: "exactOut" }, "alice").read()).toBeUndefined();
  expect(activeIntentJournal({ route: "exactIn" }, "bob").read()).toBeUndefined();
  restored.clear(id);
  expect(records.size).toBe(0);
});
