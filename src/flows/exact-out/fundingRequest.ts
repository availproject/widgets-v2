import type { Balance, QuoteRequest, Token } from "../../api/types";
import { assetId } from "../funding";

export function buildExactOutputRequest(
  sender: string,
  recipient: string,
  token: Token,
  amount: bigint,
  sources?: readonly Balance[],
): QuoteRequest {
  const base = {
    sender,
    recipient,
    tradeType: "exactOutput" as const,
    output: { chainId: token.chainId, token: token.address, amount: amount.toString() },
  };
  if (sources === undefined) return base;
  if (!sources.length)
    throw new Error("Choose at least one funding asset or switch to automatic selection.");
  const byChain = new Map<string, string[]>();
  for (const source of sources) {
    const existing = byChain.get(source.chainId) ?? [];
    if (!existing.includes(source.address)) existing.push(source.address);
    byChain.set(source.chainId, existing);
  }
  return { ...base, sources: Array.from(byChain, ([chainId, tokens]) => ({ chainId, tokens })) };
}

export function resolveSources(
  ids: readonly string[] | undefined,
  balances: readonly Balance[],
): Balance[] | undefined {
  if (ids === undefined) return undefined;
  const assets = new Map(balances.map((asset) => [assetId(asset.chainId, asset.address), asset]));
  return ids.map((id) => {
    const asset = assets.get(id);
    if (!asset)
      throw new Error("A selected asset is no longer available. Select your funding assets again.");
    return asset;
  });
}

export function assertSelectedFunding(
  selected: readonly Balance[] | undefined,
  used: readonly { chainId: string; tokenAddress: string }[],
) {
  if (!selected) return;
  const allowed = new Set(selected.map((asset) => assetId(asset.chainId, asset.address)));
  if (used.some((asset) => !allowed.has(assetId(asset.chainId, asset.tokenAddress)))) {
    throw new Error("The quote uses a funding asset you did not select. Choose your assets again.");
  }
}
