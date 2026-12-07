import type { Quote } from "../../api/types";
import { AssetLogo } from "../../ui/AssetLogo";
import { assetId } from "../funding";
import type { FundingCatalog } from "../useFundingCatalog";
import { QuoteFunding } from "./QuoteFunding";

interface Props {
  catalog: FundingCatalog;
  quote?: Quote;
  manual?: readonly string[];
  busy: boolean;
  canEdit: boolean;
  onEdit(): void;
  onAuto(): void;
}

export function FundingSources({ catalog, quote, manual, busy, canEdit, onEdit, onAuto }: Props) {
  const count = quote?.input.length ?? manual?.length ?? 0;
  return (
    <section className="nx-output-card nx-output-sources" aria-label="Funding assets">
      <div className="nx-output-line">
        <h3 className="nx-output-eyebrow">
          Pay with{count > 0 && ` · ${count} ${count === 1 ? "asset" : "assets"}`}
          {count > 0 && manual === undefined && <span className="nx-output-auto">Auto</span>}
        </h3>
        {(canEdit || manual !== undefined) && (
          <button type="button" className="nx-output-edit" onClick={onEdit}>
            Edit tokens
          </button>
        )}
      </div>
      {busy ? (
        <p className="nx-output-quote-status" role="status">
          <span className="nx-output-spinner" aria-hidden="true" />
          Checking funding for your deposit…
        </p>
      ) : quote ? (
        <QuoteFunding catalog={catalog} quote={quote} />
      ) : manual?.length ? (
        <ul className="nx-output-list" aria-label="Selected assets">
          {catalog.balances
            .filter((asset) => manual.includes(assetId(asset.chainId, asset.address)))
            .map((asset) => (
              <li className="nx-output-source" key={assetId(asset.chainId, asset.address)}>
                <AssetLogo label={asset.symbol} url={asset.logo} />
                <span className="nx-copy">
                  <strong>{asset.symbol}</strong>
                  <small>
                    {catalog.chains.find((chain) => chain.chainId === asset.chainId)?.name ??
                      asset.chainId}
                  </small>
                </span>
              </li>
            ))}
        </ul>
      ) : (
        <p className="nx-output-empty">
          {manual
            ? "Select a funding asset or use automatic selection."
            : "Sources will be auto selected"}
        </p>
      )}
      {manual !== undefined && (
        <button type="button" className="nx-output-reset" onClick={onAuto}>
          Use automatic selection
        </button>
      )}
    </section>
  );
}
