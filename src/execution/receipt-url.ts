export function receiptUrl(base?: string, hash?: string): string | undefined {
  if (!base || !hash || !/^0x[0-9a-f]{64}$/i.test(hash)) return;
  try {
    const url = new URL(base);
    if (url.protocol !== "https:" || url.username || url.password) return;
    url.pathname = `${url.pathname.replace(/\/+$/, "")}/tx/${hash}`;
    url.search = "";
    url.hash = "";
    return url.href;
  } catch {
    return;
  }
}
