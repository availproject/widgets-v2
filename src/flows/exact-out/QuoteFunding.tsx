import { formatUnits } from "viem";
import type { Balance, Quote } from "../../api/types";
import { assetId } from "../funding";

function amountLabel(raw: string, token?: Balance) {
  return token
    ? `${formatUnits(BigInt(raw), token.decimals)} ${token.symbol}`
    : `${raw} base units`;
}

export function QuoteFunding({ quote, balances }: { quote: Quote; balances: readonly Balance[] }) {
  const assets = new Map(balances.map((asset) => [assetId(asset.chainId, asset.address), asset]));
  return (
    <div className="nx-quote-funding">
      <h3>Pay with</h3>
      <ul className="nx-list">
        {quote.input.map((input) => {
          const id = assetId(input.chainId, input.tokenAddress);
          return (
            <li className="nx-row" key={id}>
              <div className="nx-copy">
                <strong>{input.tokenSymbol}</strong>
                <small>{input.chainId}</small>
              </div>
              <span className="nx-amount">{amountLabel(input.totalRequired, assets.get(id))}</span>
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
