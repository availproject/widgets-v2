import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createIntentClient } from "../src/api/client";
import { BALANCE_FRESH_MS } from "../src/balance-policy";
import { createFundingPreload } from "../src/funding-preload";

const alice = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const bob = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const balances = { balances: [], errored: false };

function service(scope: string) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(balances));
  const client = createIntentClient({ baseUrl: `https://${scope}.test`, clientId: scope, fetch });
  return { client, fetch };
}

function holdNextRead(api: ReturnType<typeof service>) {
  let finish!: (response: Response) => void;
  api.fetch.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  return () => finish(Response.json(balances));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  vi.stubGlobal("navigator", { onLine: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("warms an already-connected provider without a widget and leaves idle balances unpolled", async () => {
  const api = service("provider");
  const preload = createFundingPreload();
  preload.setAccount(alice, api.client);
  await vi.advanceTimersByTimeAsync(0);
  expect(new URL(String(api.fetch.mock.calls[0][0])).pathname).toBe(
    `/api/v1/intent/balances/${alice}`,
  );
  expect(api.client.peekBalances(alice)).toMatchObject({ data: balances, stale: false });
  await vi.advanceTimersByTimeAsync(BALANCE_FRESH_MS * 3);
  expect(api.fetch).toHaveBeenCalledTimes(1);
  expect(api.client.peekBalances(alice)).toMatchObject({ data: balances, stale: true });
  preload.setAccount(undefined, undefined);
  await vi.advanceTimersByTimeAsync(0);
});

it("warms the configured scope once across two closed widgets without sending their account to the default service", async () => {
  const fallback = service("default");
  const one = service("custom");
  const two = service("custom");
  const preload = createFundingPreload();
  preload.setAccount(alice, fallback.client);
  const releaseOne = preload.register(one.client, alice.toUpperCase());
  const releaseTwo = preload.register(two.client);
  await vi.advanceTimersByTimeAsync(0);
  expect(one.fetch.mock.calls.length + two.fetch.mock.calls.length).toBe(1);
  expect(one.client.peekBalances(alice).data).toEqual(balances);
  expect(two.client.peekBalances(alice).data).toEqual(balances);
  releaseOne();
  releaseTwo();
  await vi.advanceTimersByTimeAsync(0);
  expect(fallback.fetch).not.toHaveBeenCalled();
});

it("retains an in-flight background refresh across the gap between funding screens", async () => {
  const api = service("handoff");
  const preload = createFundingPreload();
  const release = preload.register(api.client);
  preload.setAccount(alice, undefined);
  await vi.advanceTimersByTimeAsync(BALANCE_FRESH_MS);
  const finish = holdNextRead(api);
  const home = new AbortController();
  const firstRead = api.client.loadBalances(alice, { signal: home.signal });
  const cancelled = expect(firstRead).rejects.toMatchObject({ name: "AbortError" });
  const request = api.fetch.mock.calls[1][1]?.signal;
  home.abort();
  await cancelled;
  expect(request?.aborted).toBe(false);
  expect(api.client.peekBalances(alice)).toMatchObject({ data: balances, refreshing: true });
  const picker = api.client.loadBalances(alice);
  finish();
  await expect(picker).resolves.toMatchObject({ data: balances, stale: false });
  expect(api.fetch).toHaveBeenCalledTimes(2);
  release();
  await vi.advanceTimersByTimeAsync(0);
});

it("skips a mismatched host address and discards a late read on account change or disconnect", async () => {
  const api = service("accounts");
  const fallback = service("accounts-default");
  const preload = createFundingPreload();
  const finishAlice = holdNextRead(api);
  const release = preload.register(api.client, alice);
  preload.setAccount(bob, fallback.client);
  await vi.advanceTimersByTimeAsync(0);
  expect(api.fetch).not.toHaveBeenCalled();
  preload.setAccount(alice, fallback.client);
  await vi.advanceTimersByTimeAsync(0);
  const aliceSignal = api.fetch.mock.calls[0][1]?.signal;
  release();
  preload.register(api.client, bob);
  const finishBob = holdNextRead(api);
  preload.setAccount(bob, fallback.client);
  await vi.advanceTimersByTimeAsync(0);
  expect(aliceSignal?.aborted).toBe(true);
  const [bobUrl, bobRequest] = api.fetch.mock.calls[1];
  expect(new URL(String(bobUrl)).pathname).toBe(`/api/v1/intent/balances/${bob}`);
  preload.setAccount(undefined, undefined);
  await vi.advanceTimersByTimeAsync(0);
  expect(bobRequest?.signal?.aborted).toBe(true);
  finishAlice();
  finishBob();
  await vi.advanceTimersByTimeAsync(0);
  expect(api.client.peekBalances(alice).data).toBeUndefined();
  expect(api.client.peekBalances(bob).data).toBeUndefined();
  expect(fallback.fetch).not.toHaveBeenCalled();
});

it("waits for a visible online tab and coalesces availability events into one preload", async () => {
  const api = service("visibility");
  const preload = createFundingPreload();
  Object.assign(document, { visibilityState: "hidden" });
  Object.assign(navigator, { onLine: false });
  preload.setAccount(alice, api.client);
  await vi.advanceTimersByTimeAsync(0);
  Object.assign(document, { visibilityState: "visible" });
  document.dispatchEvent(new Event("visibilitychange"));
  expect(api.fetch).not.toHaveBeenCalled();
  Object.assign(navigator, { onLine: true });
  window.dispatchEvent(new Event("online"));
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(0);
  expect(api.fetch).toHaveBeenCalledTimes(1);
  preload.setAccount(undefined, undefined);
  await vi.advanceTimersByTimeAsync(0);
});
