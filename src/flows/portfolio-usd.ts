import type { Balance } from "../api/client";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export function formatUsd(value: number) {
  return usd.format(value);
}

export function portfolioUsd(balances: readonly Balance[], partial = false) {
  if (partial) return;
  let total = 0;
  for (const asset of balances) {
    if (/^0+$/.test(asset.actualBalance)) continue;
    if (asset.valueUsd === null || asset.valueUsd < 0) return;
    total += asset.valueUsd;
  }
  return Number.isFinite(total) ? total : undefined;
}
