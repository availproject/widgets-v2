import { formatUnits } from "viem";

// Balance values from the Intent API are denominated in USD and rounded to cents.
// Work in ten-thousandths so 25% of a cent can be converted into token base units.
export function portfolioPortionUsd(total: number | undefined, percent: number, asUsd: boolean) {
  if (total === undefined || ![25, 50, 75, 100].includes(percent)) return;
  const cents = Math.round(total * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) return;
  const portion = BigInt(cents) * BigInt(percent);
  return asUsd ? formatUnits(portion / 100n, 2) : formatUnits(portion, 4);
}
