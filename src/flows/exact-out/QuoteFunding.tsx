import { formatUnits } from "viem";
import type { Balance, Quote } from "../../api/types";
import { AssetLogo } from "../../ui/AssetLogo";
import { assetId } from "../funding";
import { formatUsd } from "../portfolio-usd";
import type { FundingCatalog } from "../useFundingCatalog";

function amountLabel(raw: string, token?: Balance) {
  return token
    ? `${formatUnits(BigInt(raw), token.decimals)} ${token.symbol}`
    : `${raw} base units`;
}

export function QuoteFunding({ quote, catalog }: { quote: Quote; catalog: FundingCatalog }) {
  const { balances, chains } = catalog;
  const assets = new Map(balances.map((asset) => [assetId(asset.chainId, asset.address), asset]));
  return (
    <div className="nx-quote-funding">
      <ul className="nx-output-list" aria-label="Quoted funding assets">
        {quote.input.map((input) => {
          const id = assetId(input.chainId, input.tokenAddress);
          const asset = assets.get(id);
          const chain = chains.find((item) => item.chainId === input.chainId);
          return (
            <li className="nx-output-source" key={id}>
              <AssetLogo label={input.tokenSymbol} url={asset?.logo} />
              <div className="nx-copy">
                <strong>{input.tokenSymbol}</strong>
                <small>{chain?.name ?? input.chainId}</small>
              </div>
              <span className="nx-copy nx-output-required">
                <strong>{amountLabel(input.totalRequired, asset)}</strong>
                {input.totalRequiredUsd && Number.isFinite(Number(input.totalRequiredUsd)) && (
                  <small>{formatUsd(Number(input.totalRequiredUsd))}</small>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {quote.input.length > 4 && (
        <p className="nx-feedback" role="status">
          This quote uses more than four funding assets. It may take more wallet confirmations and
          can expire before they finish.
        </p>
      )}
      {!quote.isExecutable && (
        <div role="alert" className="nx-feedback">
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
                  {token?.symbol ?? shortfall.address} · {chain}: available{" "}
                  {amountLabel(shortfall.actual, token)}, required{" "}
                  {amountLabel(shortfall.required, token)}.
                </p>
              );
            }),
          )}
        </div>
      )}
      {quote.sourceVerdicts
        .filter((verdict) => verdict.state === "unroutable")
        .map((verdict) => (
          <p className="nx-muted" key={assetId(verdict.chainId, verdict.tokenAddress)}>
            {verdict.tokenSymbol} on {verdict.chainId}:{" "}
            {verdict.detail ?? "This route is unavailable. Choose another funding asset."}
          </p>
        ))}
    </div>
  );
}
