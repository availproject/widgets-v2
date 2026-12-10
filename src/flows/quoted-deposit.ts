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

function usdValue(value?: string) {
  if (typeof value !== "string" || !value.trim()) return undefined;
  try {
    const amount = new Decimal(value);
    return amount.isFinite() && amount.gte(0) ? amount : undefined;
  } catch {
    return undefined;
  }
}

function quotedDepositValue(quote: Quote) {
  const exactIn = quote.tradeType === "exactInput";
  const usd = usdValue(exactIn ? quote.minAmountOutUsd : quote.output.amountUsd);
  if (!usd) return undefined;
  const basis = exactIn ? quote.minAmountOut : quote.output.amount;
  const credited = depositAmount(quote);
  if (credited === basis) return usd;
  if (BigInt(basis) <= 0n) return undefined;
  return usd.times(credited).div(basis);
}

export function quotedDepositUsd(quote: Quote) {
  const value = quotedDepositValue(quote)?.toNumber();
  return Number.isFinite(value) ? value : undefined;
}

export function hasHighPriceImpact(quote: Quote) {
  const received = quotedDepositValue(quote);
  const depositFee = usdValue(quote.fees?.depositUsd);
  const fulfillmentFee = usdValue(quote.fees?.fulfillmentUsd);
  if (!received || !depositFee || !fulfillmentFee) return false;

  let spend = new Decimal(0);
  for (const source of quote.input) {
    const amount = usdValue(source.totalRequiredUsd);
    if (!amount) return false;
    spend = spend.plus(amount);
  }
  const netSpend = spend.minus(depositFee).minus(fulfillmentFee);
  return netSpend.gt(0) && netSpend.minus(received).gt(netSpend.times("0.1"));
}
