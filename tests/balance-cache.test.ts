import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  type BalancePayload,
  type BalanceScope,
  createBalanceCache,
} from "../src/api/balance-cache";
import type { Balance } from "../src/api/types";
import { BALANCE_TIMEOUT_MS } from "../src/balance-policy";

const scope: BalanceScope = {
  baseUrl: "https://service.example/middleware/",
  clientId: "public",
  account: "0xAbC",
};
const asset: Balance = {
  chainId: "EVM_1",
  address: "token",
  name: "Example",
  symbol: "EX",
  decimals: 6,
  isNative: false,
  verified: true,
  actualBalance: "200",
  usableBalance: "195",
  usable: true,
  valueUsd: 12,
  providers: [{ id: "relay" }],
};
const complete: BalancePayload = { balances: [asset], errored: false };
const partial: BalancePayload = { balances: [], errored: true };
function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps the complete response until TTL and isolates wallet, endpoint and client", async () => {
  const cache = createBalanceCache();
  const fetcher = vi.fn(async () => complete);
  const notify = vi.fn();
  const remove = cache.subscribe(scope, notify);
  const a = await cache.load(scope, fetcher);
  expect(a.stale).toBe(false);
  expect(
    cache.peek({ ...scope, baseUrl: "https://SERVICE.example/middleware", account: "0xaBc" }),
  ).toBe(a);
  expect(await cache.load(scope, fetcher)).toBe(a);
  for (const other of [
    { ...scope, clientId: "other" },
    { ...scope, account: "0x222" },
    { ...scope, baseUrl: "https://other.example" },
  ]) {
    expect(cache.peek(other).data).toBeUndefined();
  }
  vi.advanceTimersByTime(30_000);
  const stale = cache.peek(scope);
  expect(stale.stale).toBe(true);
  expect(cache.peek(scope)).toBe(stale);
  expect(notify).toHaveBeenCalledTimes(3);
  await cache.load(scope, fetcher);
  expect(fetcher.mock.calls).toHaveLength(2);
  expect(fetcher).toHaveBeenLastCalledWith(expect.any(AbortSignal), false);
  remove();
  expect(vi.getTimerCount()).toBe(0);
});

it("retains good balances after partial or failed reads, including offline, and backs off", async () => {
  const cache = createBalanceCache();
  const fetcher = vi.fn(async () => complete);
  await cache.load(scope, fetcher);
  fetcher.mockResolvedValueOnce(partial);
  const incomplete = await cache.load(scope, fetcher, { force: true });
  expect(incomplete).toMatchObject({ data: complete, stale: true, partial: true, updatedAt: 0 });
  expect(incomplete.error).toBeDefined();
  expect(await cache.load(scope, fetcher)).toBe(incomplete);
  fetcher.mockRejectedValueOnce(new Error("Interrupted"));
  await expect(cache.load(scope, fetcher, { force: true })).resolves.toMatchObject({
    data: complete,
    stale: true,
    updatedAt: 0,
  });
  vi.stubGlobal("navigator", { onLine: false });
  await expect(cache.load(scope, fetcher, { force: true })).resolves.toMatchObject({
    data: complete,
    stale: true,
    error: expect.any(Error),
  });
  expect(fetcher).toHaveBeenCalledTimes(3);
  vi.stubGlobal("navigator", { onLine: true });
  vi.advanceTimersByTime(5_000);
  await expect(cache.load(scope, fetcher)).resolves.toMatchObject({
    data: complete,
    stale: false,
    partial: false,
    updatedAt: 5000,
  });
  const cold = { ...scope, account: "another" };
  await expect(cache.load(cold, async () => partial)).resolves.toMatchObject({
    data: partial,
    stale: true,
    partial: true,
  });
  expect(cache.peek(cold).updatedAt).toBeUndefined();
});

it("rejects the invalidated generation and ignores its late result after a fresh response", async () => {
  const cache = createBalanceCache();
  const old = pending<BalancePayload>(),
    replacement = pending<BalancePayload>();
  const first = cache.load(scope, () => old.promise);
  const cancelled = expect(first).rejects.toMatchObject({ name: "AbortError" });
  cache.invalidate(scope);
  const fetcher = vi.fn(() => replacement.promise);
  const second = cache.load(scope, fetcher);
  const duplicate = cache.load(scope, fetcher, { force: true });
  replacement.resolve(complete);
  await Promise.all([cancelled, second, duplicate]);
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(expect.any(AbortSignal), true);
  old.resolve(partial);
  await old.promise;
  expect(cache.peek(scope)).toMatchObject({
    data: complete,
    stale: false,
    partial: false,
    invalidation: 1,
  });
});

it("coalesces consumers, detaches an aborted consumer, and upgrades an in-flight manual refresh once", async () => {
  const cache = createBalanceCache();
  const first = pending<BalancePayload>(),
    latest = pending<BalancePayload>();
  const fetcher = vi.fn((_signal: AbortSignal, force: boolean) =>
    force ? latest.promise : first.promise,
  );
  const controller = new AbortController();
  const a = cache.load(scope, fetcher, { signal: controller.signal });
  const b = cache.load(scope, fetcher);
  const cancelled = expect(a).rejects.toMatchObject({ name: "AbortError" });
  controller.abort();
  await cancelled;
  expect(fetcher.mock.calls[0][0].aborted).toBe(false);
  const c = cache.load(scope, fetcher, { force: true });
  const d = cache.load(scope, fetcher, { force: true });
  expect(fetcher.mock.calls[0][0].aborted).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(2);
  latest.resolve(complete);
  const [result] = await Promise.all([b, c, d]);
  expect(result.data).toBe(complete);
  first.resolve(partial);
  await first.promise;
  expect(cache.peek(scope)).toBe(result);
});

it("bounds unobserved scope retention and aborts a request after its last caller leaves", async () => {
  const cache = createBalanceCache();
  for (let i = 0; i < 65; i++)
    await cache.load({ ...scope, account: String(i) }, async () => complete);
  expect(cache.peek({ ...scope, account: "0" }).data).toBeUndefined();
  expect(cache.peek({ ...scope, account: "64" }).data).toBe(complete);
  const controller = new AbortController();
  const slow = pending<BalancePayload>();
  const fetcher = vi.fn((_signal: AbortSignal) => slow.promise);
  const result = cache.load(scope, fetcher, { signal: controller.signal });
  const cancelled = expect(result).rejects.toMatchObject({ name: "AbortError" });
  controller.abort();
  await cancelled;
  expect(fetcher.mock.calls[0][0].aborted).toBe(true);
  expect(cache.peek(scope).refreshing).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
  slow.resolve(complete);
  await slow.promise;
  expect(cache.peek(scope).data).toBeUndefined();
});

it("preserves forced invalidation across a failed refresh and settles shared callers when connectivity drops", async () => {
  const cache = createBalanceCache();
  await cache.load(scope, async () => complete);
  cache.invalidate(scope);
  const failing = vi.fn(async () => {
    throw new Error("Unavailable");
  });
  await cache.load(scope, failing);
  await cache.load(scope, failing);
  expect(failing).toHaveBeenCalledExactlyOnceWith(expect.any(AbortSignal), true);
  vi.advanceTimersByTime(5000);
  const slow = pending<BalancePayload>();
  const fetcher = vi.fn(() => slow.promise);
  const original = cache.load(scope, fetcher);
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(expect.any(AbortSignal), true);
  vi.stubGlobal("navigator", { onLine: false });
  const offline = await cache.load(scope, fetcher);
  expect(await original).toBe(offline);
  expect(offline).toMatchObject({ data: complete, stale: true, refreshing: false });
  slow.resolve(partial);
});

it("times out a stalled read, retains last good data and ignores its late result after retry", async () => {
  const cache = createBalanceCache();
  await cache.load(scope, async () => complete);
  const slow = pending<BalancePayload>();
  const fetcher = vi.fn((_signal: AbortSignal) => slow.promise);
  const stalled = cache.load(scope, fetcher, { force: true });
  const joined = cache.load(scope, fetcher);
  await vi.advanceTimersByTimeAsync(BALANCE_TIMEOUT_MS);
  const timedOut = await stalled;
  expect(await joined).toBe(timedOut);
  expect(fetcher.mock.calls[0][0].aborted).toBe(true);
  expect(timedOut).toMatchObject({
    data: complete,
    stale: true,
    refreshing: false,
    updatedAt: 0,
    error: { name: "TimeoutError" },
  });
  const recovered = await cache.load(scope, async () => complete, { force: true });
  expect(recovered).toMatchObject({ stale: false, updatedAt: BALANCE_TIMEOUT_MS });
  slow.resolve(partial);
  await slow.promise;
  expect(cache.peek(scope)).toBe(recovered);
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  ["fractional actual balance", { actualBalance: "12.5" }],
  ["negative usable balance", { usableBalance: "-1" }],
  ["fractional precision", { decimals: 1.5 }],
  ["unsupported precision", { decimals: 256 }],
  ["missing provider list", { providers: null }],
  ["malformed provider entry", { providers: [null] }],
  ["malformed provider ID", { providers: [{ id: [] }] }],
  ["invalid symbol", { symbol: {} }],
] as const)("retains the last complete balance after receiving %s", async (_, change) => {
  const cache = createBalanceCache();
  await cache.load(scope, async () => complete);
  for (const errored of [false, true]) {
    const fetcher = async () => ({ balances: [{ ...asset, ...change }], errored });
    const snapshot = await cache.load(scope, fetcher, { force: true });
    expect(snapshot.data).toBe(complete);
    expect(snapshot).toMatchObject({ updatedAt: 0, stale: true, partial: false });
    expect(snapshot.error).toBeInstanceOf(Error);
    const cold = await cache.load({ ...scope, account: "cold" }, fetcher, { force: true });
    expect(cold.data).toBeUndefined();
  }
});
