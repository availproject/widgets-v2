import { parseUnits, zeroAddress } from "viem";
import type { Balance, Chain } from "../api/types";
import { isNativeToken } from "../execution/direct";

export function canonicalToken(token: string): string {
  return isNativeToken(token) ? zeroAddress : token.toLowerCase();
}

export function sameToken(a: string, b: string): boolean {
  return canonicalToken(a) === canonicalToken(b);
}

export function assetId(chainId: string, address: string): string {
  return `${chainId}:${canonicalToken(address)}`;
}

export function parseTokenAmount(text: string, decimals: number): bigint {
  const amount = text.trim();
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) {
    throw new Error("The service returned invalid token precision. Refresh the token list.");
  }
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(amount)) throw new Error("Enter a positive token amount.");
  if ((amount.split(".")[1]?.replace(/0+$/, "").length ?? 0) > decimals) {
    throw new Error(`Enter at most ${decimals} decimal places for this token.`);
  }
  const value = parseUnits(amount.startsWith(".") ? `0${amount}` : amount, decimals);
  if (value <= 0n) throw new Error("Enter an amount above zero.");
  return value;
}

export function sourceWarning(
  balance: Balance,
  chains: readonly Chain[],
  balancesStale = false,
): string | undefined {
  if (!balancesStale && !balance.usable) return "This balance is unavailable for funding.";
  const chain = chains.find((item) => item.chainId === balance.chainId);
  if (chain && !balance.providers.some((provider) => chain.asSource.includes(provider.id))) {
    return "No provider currently connects this asset to the destination.";
  }
}
