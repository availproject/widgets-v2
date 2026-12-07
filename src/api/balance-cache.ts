import { readBalanceWithDeadline } from "../balance-deadline";
import { BALANCE_FRESH_MS, BALANCE_RETRY_MS } from "../balance-policy";
import { type BalancePayload, parseBalancePayload } from "./balance-payload";

export type { BalancePayload } from "./balance-payload";

export interface BalanceScope {
  baseUrl: string;
  clientId: string;
  account: string;
}
export interface BalanceSnapshot {
  data?: BalancePayload;
  updatedAt?: number;
  error?: unknown;
  stale: boolean;
  partial: boolean;
  refreshing: boolean;
  invalidation: number;
}

type FetchBalances = (signal: AbortSignal, forceServerRefresh: boolean) => Promise<unknown>;
type LoadOptions = { signal?: AbortSignal; force?: boolean };

const retainedScopes = 64;
const empty: BalanceSnapshot = Object.freeze({
  stale: true,
  partial: false,
  refreshing: false,
  invalidation: 0,
});
const offlineError = new Error("You are offline. Reconnect to refresh your balances.");

function keyFor(scope: BalanceScope) {
  const url = new URL(scope.baseUrl);
  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "");
  return JSON.stringify([url.href, scope.clientId.trim(), scope.account.trim().toLowerCase()]);
}

function newFlight(forced: boolean) {
  let resolve!: (value: BalanceSnapshot) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<BalanceSnapshot>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { controller: new AbortController(), forced, waiters: 0, promise, resolve, reject };
}
type Flight = ReturnType<typeof newFlight>;
type Entry = {
  snapshot: BalanceSnapshot;
  listeners: Set<() => void>;
  owners: number;
  flight?: Flight;
  forceNext: boolean;
  retryAt: number;
  timer?: ReturnType<typeof setTimeout>;
};

function expired(entry: Entry) {
  return (
    !entry.snapshot.stale &&
    entry.snapshot.updatedAt !== undefined &&
    Date.now() >= entry.snapshot.updatedAt + BALANCE_FRESH_MS
  );
}
function notify(entry: Entry) {
  for (const listener of entry.listeners) listener();
}
function scheduleExpiry(entry: Entry) {
  clearTimeout(entry.timer);
  const { stale, updatedAt } = entry.snapshot;
  if (stale || updatedAt === undefined || !entry.listeners.size) return;
  entry.timer = setTimeout(
    () => {
      if (entry.snapshot.updatedAt === updatedAt) {
        if (!entry.snapshot.stale) entry.snapshot = { ...entry.snapshot, stale: true };
        notify(entry);
      }
    },
    Math.max(0, updatedAt + BALANCE_FRESH_MS - Date.now()),
  );
}
function stopFlight(entry: Entry, fallback?: BalanceSnapshot) {
  const flight = entry.flight;
  if (!flight) return;
  entry.flight = undefined;
  if (flight.forced) entry.forceNext = true;
  flight.controller.abort();
  if (fallback) flight.resolve(fallback);
  else
    flight.reject(
      new DOMException("The balance request was superseded or cancelled.", "AbortError"),
    );
}

export function createBalanceCache() {
  const entries = new Map<string, Entry>();
  // Mounted stores and active requests have owners. Bound everything retained after their release.
  function trim() {
    if (entries.size <= retainedScopes) return;
    for (const [key, entry] of entries) {
      if (entry.owners || entry.listeners.size || entry.flight) continue;
      clearTimeout(entry.timer);
      entries.delete(key);
      if (entries.size <= retainedScopes) break;
    }
  }
  function acquire(scope: BalanceScope) {
    const key = keyFor(scope);
    const entry: Entry = entries.get(key) ?? {
      snapshot: empty,
      listeners: new Set<() => void>(),
      owners: 0,
      forceNext: false,
      retryAt: 0,
    };
    entries.delete(key);
    entries.set(key, entry);
    return entry;
  }
  function releaseUnusedFlight(entry: Entry) {
    if (entry.owners || !entry.flight || entry.flight.waiters) return;
    stopFlight(entry);
    entry.snapshot = { ...entry.snapshot, refreshing: false };
    notify(entry);
    trim();
  }
  function subscribeToFlight(entry: Entry, flight: Flight, signal?: AbortSignal) {
    flight.waiters++;
    return new Promise<BalanceSnapshot>((resolve, reject) => {
      let done = false;
      function release() {
        if (done) return;
        done = true;
        flight.waiters--;
        signal?.removeEventListener("abort", abort);
      }
      function abort() {
        release();
        reject(signal?.reason);
        if (entry.flight === flight) releaseUnusedFlight(entry);
      }
      flight.promise.then(
        (value) => {
          release();
          resolve(value);
        },
        (error) => {
          release();
          reject(error);
        },
      );
      signal?.addEventListener("abort", abort, { once: true });
    });
  }
  async function fetchInto(entry: Entry, flight: Flight, fetcher: FetchBalances) {
    const controller = flight.controller;
    const current = () => entry.flight === flight && flight.controller === controller;
    let data: BalancePayload | undefined;
    let failure: unknown;
    try {
      const response = await readBalanceWithDeadline(controller, () =>
        fetcher(controller.signal, flight.forced),
      );
      data = parseBalancePayload(response);
      if (data.errored) throw new Error("Some balances could not be refreshed.");
    } catch (error) {
      failure = error ?? new Error("Balances could not be refreshed.");
    }
    if (!current()) return;
    entry.flight = undefined;
    const previous = entry.snapshot;
    if (failure === undefined && data) {
      entry.retryAt = 0;
      entry.snapshot = {
        data,
        updatedAt: Date.now(),
        stale: false,
        partial: false,
        refreshing: false,
        invalidation: previous.invalidation,
      };
    } else {
      entry.retryAt = Date.now() + BALANCE_RETRY_MS;
      entry.forceNext = flight.forced;
      const partial = data?.errored ? data : undefined;
      entry.snapshot = {
        ...previous,
        data: previous.updatedAt !== undefined ? previous.data : (partial ?? previous.data),
        error: failure,
        partial: Boolean(partial || previous.data?.errored),
        stale: true,
        refreshing: false,
      };
    }
    flight.resolve(entry.snapshot);
    scheduleExpiry(entry);
    notify(entry);
    trim();
  }
  return {
    retain(scope: BalanceScope) {
      const entry = acquire(scope);
      entry.owners++;
      return () => {
        entry.owners--;
        releaseUnusedFlight(entry);
        trim();
      };
    },
    peek(scope: BalanceScope): BalanceSnapshot {
      const entry = entries.get(keyFor(scope));
      if (!entry) return empty;
      if (expired(entry)) entry.snapshot = { ...entry.snapshot, stale: true };
      return entry.snapshot;
    },
    subscribe(scope: BalanceScope, listener: () => void) {
      const entry = acquire(scope);
      const notifySubscriber = () => listener();
      entry.listeners.add(notifySubscriber);
      scheduleExpiry(entry);
      trim();
      return () => {
        entry.listeners.delete(notifySubscriber);
        if (!entry.listeners.size) clearTimeout(entry.timer);
        trim();
      };
    },
    invalidate(scope: BalanceScope) {
      const entry = acquire(scope);
      stopFlight(entry);
      entry.forceNext = true;
      entry.retryAt = 0;
      entry.snapshot = {
        ...entry.snapshot,
        error: undefined,
        stale: true,
        refreshing: false,
        invalidation: entry.snapshot.invalidation + 1,
      };
      scheduleExpiry(entry);
      notify(entry);
      trim();
    },
    async load(
      scope: BalanceScope,
      fetcher: FetchBalances,
      { signal, force = false }: LoadOptions = {},
    ): Promise<BalanceSnapshot> {
      signal?.throwIfAborted();
      const entry = acquire(scope);
      if (expired(entry)) entry.snapshot = { ...entry.snapshot, stale: true };
      const forced = force || entry.forceNext;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        const changed =
          entry.snapshot.error !== offlineError ||
          !entry.snapshot.stale ||
          entry.snapshot.refreshing;
        if (changed)
          entry.snapshot = {
            ...entry.snapshot,
            stale: true,
            refreshing: false,
            error: offlineError,
          };
        stopFlight(entry, entry.snapshot);
        if (changed) {
          scheduleExpiry(entry);
          notify(entry);
        }
        trim();
        return entry.snapshot;
      }
      const existing = entry.flight;
      if (
        !existing &&
        !force &&
        ((!forced && !entry.snapshot.stale) || Date.now() < entry.retryAt)
      ) {
        trim();
        return entry.snapshot;
      }
      const flight = existing ?? newFlight(forced);
      const waiter = subscribeToFlight(entry, flight, signal);
      if (existing && (!forced || existing.forced)) return waiter;
      // A manual refresh upgrades a passive request; everyone waiting follows the authoritative response.
      if (existing) {
        existing.controller.abort();
        existing.controller = new AbortController();
        existing.forced = true;
      }
      entry.flight = flight;
      entry.forceNext = false;
      entry.snapshot = { ...entry.snapshot, refreshing: true };
      notify(entry);
      if (entry.flight === flight && !flight.controller.signal.aborted)
        void fetchInto(entry, flight, fetcher);
      trim();
      return waiter;
    },
  };
}
export const balanceCache = createBalanceCache();
