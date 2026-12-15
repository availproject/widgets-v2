const hashPattern = /^0x[0-9a-f]{64}$/i;

export function intentUrl(hash?: string) {
  if (hash && hashPattern.test(hash))
    return `https://nexus-v2.mainnet.avail.so/rff/${hash.toLowerCase()}`;
}

export function receiptUrl(base?: string, hash?: string): string | undefined {
  if (!base || !hash || !hashPattern.test(hash)) return;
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
