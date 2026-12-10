import { parseUnits } from "viem";
import type { CashAsset, CashSession } from "./api";

export function cashSymbol(asset?: CashAsset) {
  const suffix = `_${asset?.chainCode}`;
  return asset?.chainCode && asset.currencyCode.endsWith(suffix)
    ? asset.currencyCode.slice(0, -suffix.length)
    : asset?.currencyCode;
}

export function rawCashAmount(value: string | null | undefined, decimals: number) {
  if (!value || !/^\d+(?:\.\d+)?$/.test(value) || (value.split(".")[1]?.length ?? 0) > decimals)
    throw new Error(
      "The provider returned an invalid token amount. Check the payment details before continuing.",
    );
  const amount = parseUnits(value, decimals);
  if (amount <= 0n) throw new Error("The provider has not confirmed a positive token amount.");
  return amount;
}
export function settledAmount(session: CashSession, asset: CashAsset, account: string) {
  const tx = session.transaction;
  if (
    session.state !== "SETTLED" ||
    !tx ||
    tx.walletAddress?.toLowerCase() !== account.toLowerCase() ||
    tx.chainId?.replace(/^EVM_/, "") !== asset.chainId.replace(/^EVM_/, "") ||
    tx.destinationCurrencyCode !== asset.currencyCode
  ) {
    throw new Error(
      "The payment service has not confirmed the currency, wallet, and network for this deposit. Check the payment with your provider.",
    );
  }
  return rawCashAmount(tx.destinationAmount, asset.decimals);
}
export function returnUrl(configured: string | undefined, origin: string) {
  const expected = new URL("/onramp/complete", origin).href;
  if (configured !== undefined && configured !== expected)
    throw new Error("Configure the payment return URL as /onramp/complete on this app’s origin.");
  return expected;
}
