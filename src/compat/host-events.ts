/** Host notification failures must never change a deposit that has already been submitted. */
export function notifyHost<Args extends unknown[]>(
  callback: ((...args: Args) => void) | undefined,
  ...args: Args
) {
  if (!callback) return;
  try {
    void Promise.resolve(callback(...args)).catch(() => {});
  } catch {
    // A host event observer can fail independently of the wallet and the middleware.
  }
}
