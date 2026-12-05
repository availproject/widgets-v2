import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { IntentClient } from "../api/client";
import { widgetError } from "../api/errors";
import type { BalanceFreshnessStatus } from "../ui/BalanceFreshness";
import { canRefreshBalances, watchBalanceVisibility } from "./balance-visibility";

type BalanceSnapshot = ReturnType<IntentClient["peekBalances"]>;
const empty: BalanceSnapshot = { stale: true, refreshing: false, invalidation: 0, partial: false };
const noChanges = () => () => {};
const emptySnapshot = () => empty;

export function useFundingBalances(
  client: IntentClient,
  address: string,
  enabled: boolean,
  loadRemote = true,
) {
  const account = address.toLowerCase();
  const subscribe = useCallback(
    (notify: () => void) => client.subscribeBalances(account, notify),
    [account, client],
  );
  const peek = useCallback(() => client.peekBalances(account), [account, client]);
  const snapshot = useSyncExternalStore(
    enabled ? subscribe : noChanges,
    enabled ? peek : emptySnapshot,
    emptySnapshot,
  );
  const [observers, setObservers] = useState(0);
  const [manualNotice, setManualNotice] = useState<string>();
  const controller = useRef<AbortController | null>(null);
  const observeBalances = useCallback(() => {
    setObservers((value) => value + 1);
    return () => setObservers((value) => value - 1);
  }, []);
  const load = useCallback(
    (force: boolean, signal: AbortSignal) => {
      if (!canRefreshBalances()) {
        if (typeof navigator !== "undefined" && navigator.onLine === false)
          setManualNotice("Reconnect to the internet to refresh.");
        return;
      }
      setManualNotice(undefined);
      if (!force && !client.peekBalances(account).stale) return;
      // The cache records service errors in its snapshot. Aborted subscribers have no UI to update.
      void client.loadBalances(account, { force, signal }).catch(() => {});
    },
    [account, client],
  );
  const refreshBalances = useCallback(() => {
    if (controller.current) load(true, controller.current.signal);
  }, [load]);
  useEffect(() => {
    if (!enabled || !loadRemote) return;
    const active = new AbortController();
    controller.current = active;
    setManualNotice(undefined);
    load(false, active.signal);
    return () => {
      active.abort();
      controller.current = null;
    };
  }, [enabled, loadRemote, load]);
  const visibleFundingScreen = observers > 0 || !snapshot.data;
  const { invalidation } = snapshot;
  // biome-ignore lint/correctness/useExhaustiveDependencies: explicit cache invalidation requests a fresh read while this screen is visible.
  useEffect(() => {
    if (!enabled || !loadRemote || !visibleFundingScreen || !controller.current) return;
    const active = controller.current;
    const passiveRefresh = () => {
      if (!client.peekBalances(account).refreshing) load(false, active.signal);
    };
    passiveRefresh();
    return watchBalanceVisibility(passiveRefresh, () => {
      if (navigator.onLine === false) setManualNotice("Reconnect to the internet to refresh.");
    });
  }, [enabled, loadRemote, visibleFundingScreen, invalidation, load, account, client]);
  const expired = Boolean(
    snapshot.data && snapshot.stale && !snapshot.error && !snapshot.partial && !snapshot.refreshing,
  );
  useEffect(() => {
    if (enabled && loadRemote && visibleFundingScreen && expired && controller.current)
      load(false, controller.current.signal);
  }, [enabled, loadRemote, visibleFundingScreen, expired, load]);
  const error = manualNotice ?? (snapshot.error ? widgetError(snapshot.error) : undefined);
  const balanceStatus: BalanceFreshnessStatus = {
    updatedAt: snapshot.updatedAt,
    refreshing: snapshot.refreshing,
    stale: snapshot.stale || Boolean(manualNotice),
    partial: snapshot.partial,
    error,
  };
  return { balanceData: snapshot.data, balanceStatus, refreshBalances, observeBalances };
}
