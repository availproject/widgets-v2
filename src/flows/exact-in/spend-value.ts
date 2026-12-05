import { formatUnits } from "viem";
import type { Balance } from "../../api/types";
import { parseTokenAmount } from "../funding";

// The catalog values the usable balance, including its gas reserve deduction.
// Keep the conversion rational until the token amount has been rounded down to base units.
function decimalParts(value: string) {
  const match = /^(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(value);
  if (!match || !(match[1] || match[2])) return;
  const digits = (match[1] || "") + (match[2] || "");
  const scale = (match[2]?.length ?? 0) - Number(match[3] ?? 0);
  if (Math.abs(scale) > 350 || digits.length > 350) return;
  return {
    numerator: BigInt(digits) * 10n ** BigInt(Math.max(0, -scale)),
    denominator: 10n ** BigInt(Math.max(0, scale)),
  };
}
export function tokenFromDollars(value: string, asset: Balance) {
  const dollars = decimalParts(value);
  const price = decimalParts(String(asset.valueUsd));
  if (!dollars || !price?.numerator || !BigInt(asset.usableBalance)) return "";
  const units =
    (dollars.numerator * price.denominator * BigInt(asset.usableBalance)) /
    (dollars.denominator * price.numerator);
  return formatUnits(units, asset.decimals);
}
export function dollarEstimate(value: string, asset: Balance) {
  if (asset.valueUsd === null || !BigInt(asset.usableBalance)) return;
  try {
    const token = parseTokenAmount(value, asset.decimals);
    const ratio = Number(token) / Number(asset.usableBalance);
    const result = ratio * asset.valueUsd;
    if (Number.isFinite(result)) return result;
  } catch {
    return;
  }
}
