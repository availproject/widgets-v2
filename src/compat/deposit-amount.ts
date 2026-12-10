import type { ResolvedWidgetConfig } from "../config.js";

type Limits = ResolvedWidgetConfig["validation"];

function units(text: string, decimals: number, field: string) {
  if (typeof text !== "string" || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text))
    throw new Error(`Enter a nonnegative decimal amount for ${field}.`);
  const [whole, fraction = ""] = text.split(".");
  const significant = fraction.replace(/0+$/, "");
  if (significant.length > decimals)
    throw new Error(`${field} exceeds the destination token's precision.`);
  return BigInt((whole || "0") + significant.padEnd(decimals, "0"));
}

function bounds(decimals: number, validation: Limits) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255)
    throw new Error("The destination token has invalid decimals.");
  const min = validation?.minAmount;
  const max = validation?.maxAmount;
  const minimum = min === undefined ? undefined : units(min, decimals, "minAmount");
  const maximum = max === undefined ? undefined : units(max, decimals, "maxAmount");
  if (maximum !== undefined && (maximum <= 0n || (minimum !== undefined && maximum < minimum)))
    throw new Error("maxAmount must be positive and at least minAmount.");
  return { minimum, maximum };
}

export function assertDepositAmount(amount: bigint, decimals: number, validation?: Limits): void {
  const { minimum, maximum } = bounds(decimals, validation);
  if (amount <= 0n) throw new Error("Enter a deposit amount above zero.");
  if (minimum !== undefined && amount < minimum)
    throw new Error(`The deposit amount must be at least ${validation?.minAmount}.`);
  if (maximum !== undefined && amount > maximum)
    throw new Error(`The deposit amount must be at most ${validation?.maxAmount}.`);
}

export function validateAmountConfig(decimals: number, validation: Limits, prefill?: string) {
  bounds(decimals, validation);
  if (prefill !== undefined && units(prefill, decimals, "prefill.amount") <= 0n)
    throw new Error("prefill.amount must be positive.");
}
