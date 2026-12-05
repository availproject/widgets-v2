import type { Balance } from "../api/client";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export function formatUsd(value: number) {
  return usd.format(value);
}

export function summarizePortfolioUsd(balances: readonly Balance[], partial = false) {
  let total = 0;
  for (const asset of balances) {
    if (/^0+$/.test(asset.actualBalance)) continue;
    if (asset.valueUsd === null || asset.valueUsd < 0) partial = true;
    else total += asset.valueUsd;
  }
  return { total: Number.isFinite(total) && (!partial || total > 0) ? total : undefined, partial };
}

export function portfolioUsd(balances: readonly Balance[], partial = false) {
  const summary = summarizePortfolioUsd(balances, partial);
  return summary.partial ? undefined : summary.total;
}
