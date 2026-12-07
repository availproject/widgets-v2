import type { Balance, Quote } from "../../api/types";
import { Icon } from "../../ui/Screen";
import { assetId } from "../funding";
import { dollarEstimate } from "../spend-value";
import type { FundingCatalog } from "../useFundingCatalog";
import { PayWithList } from "./PayWithList";
import { QuoteFunding } from "./QuoteFunding";

interface Props {
  catalog: FundingCatalog;
  quote?: Quote;
  manual?: readonly string[];
  local?: { asset: Balance; units: bigint; text: string };
  busy: boolean;
  error?: string;
  canEdit: boolean;
  onEdit(): void;
  onAuto(): void;
}

export function FundingSources({
  catalog,
  quote,
  manual,
  local,
  busy,
  error,
  canEdit,
  onEdit,
  onAuto,
}: Props) {
  const selected = new Set(manual);
  const preview = local
    ? [local.asset]
    : catalog.balances.filter((asset) => selected.has(assetId(asset.chainId, asset.address)));
  const count = busy ? 0 : (quote?.input.length ?? preview.length);
  return (
    <section
      className="nx-output-card nx-output-sources"
      aria-label="Funding assets"
      aria-busy={busy}
    >
      <div className="nx-output-line">
        <h3 className="nx-output-eyebrow">
          Pay with{count > 0 && ` · ${count} ${count === 1 ? "asset" : "assets"}`}
          {count > 0 && manual === undefined && <span className="nx-output-auto">Auto</span>}
        </h3>
        {canEdit && !busy && (count > 0 || error || manual || quote?.isExecutable === false) && (
          <button type="button" className="nx-output-edit" onClick={onEdit}>
            Edit tokens
          </button>
        )}
      </div>
      {busy ? (
        <div className="nx-output-quote-status" role="status">
          <span className="nx-sr">Calculating route…</span>
          <i aria-hidden="true" />
          <i aria-hidden="true" />
        </div>
      ) : quote ? (
        <QuoteFunding catalog={catalog} quote={quote} />
      ) : preview.length ? (
        <PayWithList
          label={local ? "Estimated direct funding" : "Selected asset balances"}
          sources={preview.map((asset) => ({
            id: assetId(asset.chainId, asset.address),
            symbol: asset.symbol,
            asset,
            chain: catalog.chains.find((chain) => chain.chainId === asset.chainId),
            chainId: asset.chainId,
            units: local?.units.toString() ?? asset.usableBalance,
            usd: local ? dollarEstimate(local.text, asset) : asset.valueUsd,
          }))}
        />
      ) : (
        <p className="nx-output-empty">
          {manual
            ? "Select a funding asset or use automatic selection."
            : "Sources will be auto selected"}
        </p>
      )}
      {error && (
        <p className="nx-output-issue" role="alert">
          <Icon name="alert" size={15} />
          {error}
        </p>
      )}
      {manual !== undefined && !busy && (
        <button type="button" className="nx-output-reset" onClick={onAuto}>
          Use automatic selection
        </button>
      )}
    </section>
  );
}
