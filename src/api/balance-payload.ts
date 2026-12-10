import type { Balance } from "./types";

export interface BalancePayload {
  balances: Balance[];
  errored: boolean;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function baseUnits(value: unknown) {
  return typeof value === "string" && /^[0-9]+$/.test(value);
}

function validBalance(value: unknown): value is Balance {
  if (!record(value)) return false;
  const { decimals, providers, valueUsd } = value;
  return (
    typeof value.chainId === "string" &&
    value.chainId.length > 0 &&
    typeof value.address === "string" &&
    value.address.length > 0 &&
    typeof value.name === "string" &&
    typeof value.symbol === "string" &&
    (value.logo === undefined || typeof value.logo === "string") &&
    typeof value.isNative === "boolean" &&
    typeof value.verified === "boolean" &&
    typeof value.usable === "boolean" &&
    typeof decimals === "number" &&
    Number.isInteger(decimals) &&
    decimals >= 0 &&
    decimals <= 255 &&
    baseUnits(value.actualBalance) &&
    baseUnits(value.usableBalance) &&
    (valueUsd === null || (typeof valueUsd === "number" && Number.isFinite(valueUsd))) &&
    Array.isArray(providers) &&
    providers.every(
      (provider) => record(provider) && typeof provider.id === "string" && provider.id.length > 0,
    )
  );
}

function validPayload(value: unknown): value is BalancePayload {
  return (
    record(value) &&
    typeof value.errored === "boolean" &&
    Array.isArray(value.balances) &&
    value.balances.every(validBalance)
  );
}

export function parseBalancePayload(value: unknown): BalancePayload {
  if (!validPayload(value)) {
    throw new Error("The service returned an invalid balance response. Try refreshing again.");
  }
  return value;
}
