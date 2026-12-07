import Decimal from "decimal.js";
import type { Quote } from "../api/types";
import { depositAmount } from "./quote";

/** Only round for display. Calldata and wallet requests use the full base-unit amount. */
export function displayDepositAmount(units: string) {
  const value = new Decimal(units);
  if (value.gt(0) && value.lt("0.0001")) return "<0.0001";
  const rounded = value.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  return rounded.toFixed(Math.max(2, rounded.decimalPlaces()));
}

export function quotedDepositUsd(quote: Quote) {
  const exactIn = quote.tradeType === "exactInput";
  const usd = exactIn ? quote.minAmountOutUsd : quote.output.amountUsd;
  if (!usd || !Number.isFinite(Number(usd))) return undefined;
  const basis = exactIn ? quote.minAmountOut : quote.output.amount;
  const credited = depositAmount(quote);
  if (credited === basis) return Number(usd);
  if (BigInt(basis) <= 0n) return undefined;
  return new Decimal(usd).times(credited).div(basis).toNumber();
}
