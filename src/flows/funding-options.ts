import { formatUnits } from "viem";
import type { TokenOption } from "../ui/TokenSelector";
import { assetId, sourceWarning } from "./funding";
import { formatUsd } from "./portfolio-usd";
import type { FundingCatalog } from "./useFundingCatalog";

/** Match the wallet picker’s display precision without ever rounding a holding up. */
export function formatTokenBalance(raw: string, decimals: number, symbol: string): string {
  const ticker = symbol
    .toUpperCase()
    .replaceAll("₮", "T")
    .replace(/[^A-Z0-9]/g, "");
  const fiat = /^(USD|EUR)|(USD|EUR)$|^(DAI|XDAI|FRAX)$/.test(ticker);
  const [whole, fraction = ""] = formatUnits(BigInt(raw), decimals).split(".");
  const shown = fraction.slice(0, fiat ? 2 : 8).replace(/0+$/, "");
  return shown ? `${whole}.${shown}` : whole;
}

export function fundingOptions(
  catalog: FundingCatalog,
  selected: readonly string[],
  mode: "exact-in" | "exact-out",
  editing?: string,
): TokenOption[] {
  const ids = new Set(selected);
  const destination = assetId(catalog.token.chainId, catalog.token.address);
  const chains = new Map(catalog.chains.map((chain) => [chain.chainId, chain]));
  return [...catalog.balances]
    .sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))
    .flatMap((asset) => {
      const id = assetId(asset.chainId, asset.address);
      if (mode === "exact-in" && ids.has(id) && id !== editing) return [];
      const chain = chains.get(asset.chainId);
      const usd = asset.valueUsd;
      return [
        {
          id,
          symbol: asset.symbol,
          name: asset.name,
          address: asset.address,
          logoUrl: asset.logo,
          chainId: asset.chainId,
          chainName: chain?.name ?? asset.chainId,
          chainLogo: chain?.logo,
          balanceLabel: `${formatTokenBalance(
            mode === "exact-in" ? asset.actualBalance : asset.usableBalance,
            asset.decimals,
            asset.symbol,
          )} ${asset.symbol}`,
          fiatLabel: usd === null ? undefined : usd > 0 && usd < 0.01 ? "<$0.01" : formatUsd(usd),
          disabledReason:
            id === destination || ids.has(id)
              ? undefined
              : sourceWarning(asset, catalog.chains, catalog.balancesStale),
        },
      ];
    });
}
