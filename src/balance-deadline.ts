import { BALANCE_TIMEOUT_MS } from "./balance-policy";

/** An unresponsive wallet RPC can ignore cancellation, so bound the caller as well as the transport. */
export async function readBalanceWithDeadline<T>(
  controller: AbortController,
  read: () => Promise<T>,
): Promise<T> {
  const { signal } = controller;
  signal.throwIfAborted();
  const timer = setTimeout(() => {
    controller.abort(
      new DOMException("Checking balances timed out. Try refreshing again.", "TimeoutError"),
    );
  }, BALANCE_TIMEOUT_MS);
  let onAbort!: () => void;
  try {
    return await new Promise<T>((resolve, reject) => {
      onAbort = () => {
        clearTimeout(timer);
        reject(signal.reason);
      };
      signal.addEventListener("abort", onAbort, { once: true });
      read().then(resolve, reject);
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}
