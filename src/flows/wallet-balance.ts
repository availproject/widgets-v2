import { widgetError } from "../api/errors";
import { readBalanceWithDeadline } from "../balance-deadline";
import type { Destination } from "../config";
import type { WalletContext } from "../execution/wallet";
import { type AssetUnit, readWalletAsset, type WalletAsset } from "../execution/wallet-asset";
import { createStore } from "../store";
import { BALANCE_FRESH_MS, BALANCE_RETRY_MS } from "./balance-visibility";

type BalanceDestination = Pick<Destination, "chainId" | "token" | "nativeCurrency">;
interface Snapshot {
  asset?: WalletAsset;
  updatedAt?: number;
  refreshing: boolean;
  stale: boolean;
  error?: string;
}

export function createWalletBalance(wallet: WalletContext, destination?: BalanceDestination) {
  const state = createStore<Snapshot>({ refreshing: false, stale: true });
  let pending: AbortController | undefined;
  let retryAt = 0;
  let unit: AssetUnit | undefined;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  let onExpiry: (() => void) | undefined;

  function scheduleExpiry() {
    clearTimeout(expiryTimer);
    const snapshot = state.getSnapshot();
    if (!onExpiry || snapshot.stale || snapshot.updatedAt === undefined) return;
    const remaining = snapshot.updatedAt + BALANCE_FRESH_MS - Date.now();
    expiryTimer = setTimeout(
      () => {
        const latest = state.getSnapshot();
        if (latest.updatedAt !== snapshot.updatedAt || latest.stale) return;
        state.set({ ...latest, stale: true });
        onExpiry?.();
      },
      Math.max(0, remaining),
    );
  }

  function watchExpiry(notify: () => void) {
    onExpiry = notify;
    scheduleExpiry();
    return () => {
      onExpiry = undefined;
      clearTimeout(expiryTimer);
    };
  }

  function invalidate(discard: boolean, error?: string) {
    clearTimeout(expiryTimer);
    pending?.abort();
    pending = undefined;
    retryAt = 0;
    state.set({
      ...(discard ? {} : state.getSnapshot()),
      error,
      refreshing: false,
      stale: true,
    });
  }

  async function refresh(force = false) {
    if (pending || !destination) return;
    const previous = state.getSnapshot();
    const now = Date.now();
    const fresh =
      !previous.stale &&
      previous.updatedAt !== undefined &&
      now - previous.updatedAt < BALANCE_FRESH_MS;
    if (!force && (fresh || now < retryAt)) return;
    const control = new AbortController();
    pending = control;
    state.set({ ...previous, refreshing: true, stale: !fresh });
    try {
      const asset = await readBalanceWithDeadline(control, () =>
        readWalletAsset({ ...wallet, signal: control.signal }, destination, unit),
      );
      if (pending !== control || control.signal.aborted) return;
      if (asset) unit = { decimals: asset.decimals, symbol: asset.symbol };
      retryAt = 0;
      state.set({ asset, updatedAt: Date.now(), refreshing: false, stale: false });
      scheduleExpiry();
    } catch (error) {
      // Invalidation releases ownership; a deadline still belongs to this refresh.
      if (pending !== control) return;
      clearTimeout(expiryTimer);
      retryAt = Date.now() + BALANCE_RETRY_MS;
      state.set({ ...previous, error: widgetError(error), refreshing: false, stale: true });
    } finally {
      if (pending === control) pending = undefined;
    }
  }
  return { state, refresh, invalidate, watchExpiry };
}
