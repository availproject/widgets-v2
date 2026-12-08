export async function withCashDeadline<T>(
  parent: AbortSignal,
  ms: number,
  read: (signal: AbortSignal) => Promise<T>,
) {
  parent.throwIfAborted();
  const controller = new AbortController();
  const stop = () => controller.abort(parent.reason);
  const timer = setTimeout(
    () =>
      controller.abort(
        new DOMException("Payment options took too long. Try again.", "TimeoutError"),
      ),
    ms,
  );
  parent.addEventListener("abort", stop, { once: true });
  try {
    return await read(controller.signal);
  } finally {
    clearTimeout(timer);
    parent.removeEventListener("abort", stop);
  }
}

export function detectCashCountry(parent: AbortSignal) {
  return withCashDeadline(parent, 4_000, async (signal) => {
    const response = await fetch("https://api.country.is/", {
      headers: { Accept: "application/json" },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal,
    });
    if (!response.ok) return "";
    const { country } = (await response.json()) ?? {};
    const code = typeof country === "string" ? country.trim().toUpperCase() : "";
    return /^[A-Z]{2}$/.test(code) ? code : "";
  }).catch(() => "");
}
