export async function detectCashCountry(signal: AbortSignal) {
  const request = new AbortController();
  const cancel = () => request.abort();
  const timeout = setTimeout(cancel, 4_000);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    const response = await fetch("https://api.country.is/", {
      headers: { Accept: "application/json" },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: request.signal,
    });
    if (!response.ok) return "";
    const { country } = (await response.json()) ?? {};
    const code = typeof country === "string" ? country.trim().toUpperCase() : "";
    return /^[A-Z]{2}$/.test(code) ? code : "";
  } catch {
    return "";
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", cancel);
  }
}
