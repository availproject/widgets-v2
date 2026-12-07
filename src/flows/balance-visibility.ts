import { BALANCE_FRESH_MS } from "../balance-policy";

export { BALANCE_FRESH_MS, BALANCE_RETRY_MS } from "../balance-policy";

export function canRefreshBalances() {
  return (
    typeof document !== "undefined" &&
    document.visibilityState !== "hidden" &&
    navigator.onLine !== false
  );
}

/** Start a speculative read once, including when the tab initially opens offline or hidden. */
export function whenBalanceReadsAvailable(read: () => void) {
  let stopped = false;
  function stop() {
    stopped = true;
    document.removeEventListener("visibilitychange", start);
    window.removeEventListener("online", start);
  }
  function start() {
    if (stopped || !canRefreshBalances()) return;
    stop();
    read();
  }
  document.addEventListener("visibilitychange", start);
  window.addEventListener("online", start);
  queueMicrotask(start);
  return stop;
}

/** The caller performs the initial read. Browser events and the visible timer share one refresh. */
export function watchBalanceVisibility(refresh: () => void, onUnavailable?: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queued = false;
  let stopped = false;
  function schedule() {
    if (!canRefreshBalances()) {
      clearTimeout(timer);
      timer = undefined;
    } else if (timer === undefined) {
      timer = setTimeout(() => {
        timer = undefined;
        changed();
      }, BALANCE_FRESH_MS);
    }
  }
  function changed() {
    if (queued || stopped) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (stopped) return;
      if (canRefreshBalances()) refresh();
      else onUnavailable?.();
      schedule();
    });
  }
  window.addEventListener("focus", changed);
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  document.addEventListener("visibilitychange", changed);
  schedule();
  return () => {
    stopped = true;
    clearTimeout(timer);
    window.removeEventListener("focus", changed);
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
    document.removeEventListener("visibilitychange", changed);
  };
}
