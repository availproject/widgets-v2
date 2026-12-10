import type { Balance, QuoteRequest } from "../../api/client";
import type { Destination } from "../../config";
import { assetId, parseTokenAmount, sameToken } from "../funding";
export type Amounts = Readonly<Record<string, string>>;
export function sourceAmount(
  text: string,
  asset: Balance,
  direct: boolean,
  balancesStale: boolean,
) {
  const amount = parseTokenAmount(text, asset.decimals);
  if (!balancesStale && amount > BigInt(direct ? asset.actualBalance : asset.usableBalance))
    throw new Error(`Lower the ${asset.symbol} amount or choose another funding asset.`);
  return amount;
}
export function inputSources(
  amounts: Amounts,
  balances: readonly Balance[],
  destination: Destination,
  balancesStale = false,
): NonNullable<QuoteRequest["input"]> {
  const rows = Object.entries(amounts);
  if (!rows.length) throw new Error("Select at least one funding asset.");
  return rows.map(([id, text]) => {
    const asset = balances.find((a) => assetId(a.chainId, a.address) === id);
    if (!asset)
      throw new Error("A selected asset is no longer available. Choose your funding assets again.");
    const direct =
      rows.length === 1 &&
      asset.chainId === `EVM_${destination.chainId}` &&
      sameToken(asset.address, destination.token);
    const amount = sourceAmount(text, asset, direct, balancesStale);
    return { chainId: asset.chainId, token: asset.address, amount: String(amount) };
  });
}
