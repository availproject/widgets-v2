import { afterEach, expect, it, vi } from "vitest";
import { readLocalDeposits, withDirectHistory } from "../src/execution/local-history";

afterEach(() => vi.unstubAllGlobals());

it("indexes a late wallet hash before the detached screen callback and updates the same receipt", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.stubGlobal("window", new EventTarget());
  const account = "0x0000000000000000000000000000000000000001";
  const hash = `0x${"a".repeat(64)}` as const;
  const abort = new AbortController();
  abort.abort();
  const notify = withDirectHistory(account, "EVM_1", (event) => {
    if (event.kind === "deposit" && event.hash) {
      expect(readLocalDeposits(account)[0]?.hash).toBe(event.hash);
    }
    if (abort.signal.aborted) return;
    throw new Error("A detached screen should not update");
  });
  notify({ kind: "approval", label: "Approval", state: "complete", hash });
  notify({ kind: "deposit", label: "Deposit", state: "waiting" });
  expect(readLocalDeposits(account)).toEqual([]);
  notify({ kind: "deposit", label: "Deposit", state: "confirming", hash });
  const pending = readLocalDeposits(account);
  expect(pending).toHaveLength(1);
  expect(pending[0]).toMatchObject({ id: hash, chainId: "EVM_1", hash, status: "pending" });
  notify({ kind: "deposit", label: "Deposit", state: "complete", hash });
  expect(readLocalDeposits(account)).toEqual([{ ...pending[0], status: "confirmed" }]);
});
