import { formatUnits } from "viem";
import type { Balance, Quote } from "../../api/types";
import { Icon } from "../../ui/Screen";
import { assetId } from "../funding";
import type { FundingCatalog } from "../useFundingCatalog";
import { PayWithList } from "./PayWithList";

function amountLabel(raw: string, token?: Balance) {
  return token
    ? `${formatUnits(BigInt(raw), token.decimals)} ${token.symbol}`
    : `${raw} base units`;
}

export function QuoteFunding({ quote, catalog }: { quote: Quote; catalog: FundingCatalog }) {
  const assets = new Map(
    catalog.balances.map((asset) => [assetId(asset.chainId, asset.address), asset]),
  );
  const chains = new Map(catalog.chains.map((chain) => [chain.chainId, chain]));
  const sources = quote.input.map((input) => {
    const id = assetId(input.chainId, input.tokenAddress);
    return {
      id,
      symbol: input.tokenSymbol,
      asset: assets.get(id),
      chain: chains.get(input.chainId),
      chainId: input.chainId,
      units: input.totalRequired,
      usd: input.totalRequiredUsd ? Number(input.totalRequiredUsd) : undefined,
    };
  });
  return (
    <>
      {sources.length > 0 && <PayWithList sources={sources} label="Quoted funding assets" />}
      {sources.length > 4 && (
        <p className="nx-output-notice" role="status">
          <Icon name="alert" size={15} />
          This quote uses more than four funding assets. It may take more wallet confirmations and
          can expire before they finish.
        </p>
      )}
      {!quote.isExecutable && (
        <div role="alert" className="nx-output-issue">
          <Icon name="alert" size={15} />
          <div>
            <p>
              Your selected balances cannot fund this quote. Choose another asset, lower the amount,
              or add funds.
            </p>
            {quote.executionWarnings.flatMap((warning) =>
              warning.shortfalls.map((shortfall) => {
                const chain = `EVM_${String(shortfall.chainId).replace(/^EVM_/, "")}`;
                const id = assetId(chain, shortfall.address);
                const token = assets.get(id);
                return (
                  <p key={id}>
                    {token?.symbol ?? shortfall.address} on {chains.get(chain)?.name ?? chain}:
                    available {amountLabel(shortfall.actual, token)}, required{" "}
                    {amountLabel(shortfall.required, token)}.
                  </p>
                );
              }),
            )}
          </div>
        </div>
      )}
      {quote.sourceVerdicts
        .filter((verdict) => verdict.state === "unroutable")
        .map((verdict) => (
          <p className="nx-output-notice" key={assetId(verdict.chainId, verdict.tokenAddress)}>
            <Icon name="alert" size={15} />
            {verdict.tokenSymbol} on {chains.get(verdict.chainId)?.name ?? verdict.chainId}:{" "}
            {verdict.detail ?? "This route is unavailable. Choose another funding asset."}
          </p>
        ))}
    </>
  );
}
