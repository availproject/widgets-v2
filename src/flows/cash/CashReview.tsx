import { useMemo, useState } from "react";
import { ScreenHeader } from "../../ui/Screen";
import type { CashClient, CashQuote } from "./api";
import type { Selection } from "./CashForm";
import { CashSelect } from "./CashSelect";
import styles from "./cash.css?inline";
import { useRequest } from "./useRequest";

export function CashReview({
  api,
  selection,
  onBack,
  onStart,
  busy,
  error,
}: {
  api: CashClient;
  selection: Selection;
  onBack: () => void;
  onStart: (quote: CashQuote) => void;
  busy: boolean;
  error?: string;
}) {
  const [provider, selectProvider] = useState("");
  // Cash quotes have no identifier or expiry. Fetch fresh offers for this explicit review.
  const prices = useRequest(
    useMemo(() => (signal: AbortSignal) => api.quotes(selection.request, signal), [api, selection]),
  );
  const quote =
    prices.value?.quotes.find((item) => item.provider === provider) ?? prices.value?.quotes[0];
  return (
    <section className="nx-panel nx-cash-panel">
      <style>{styles}</style>
      <ScreenHeader title="Review payment" onBack={busy ? undefined : onBack} />
      {prices.loading && (
        <p className="nx-feedback nx-muted" role="status">
          Getting live prices…
        </p>
      )}
      {!prices.loading && !prices.error && !quote && (
        <p className="nx-feedback">
          No provider can complete this payment. Try another amount or method.
        </p>
      )}
      {quote && (
        <>
          <div className="nx-cash-fields">
            <div className="nx-cash-field">
              Payment provider
              <CashSelect
                title="Payment provider"
                value={quote.provider}
                disabled={busy}
                choices={
                  prices.value?.quotes.map((item) => ({
                    value: item.provider,
                    label: item.provider,
                  })) ?? []
                }
                onSelect={selectProvider}
              />
            </div>
          </div>
          <div className="nx-cash-card nx-cash-quote">
            <span className="nx-cash-label">You Pay</span>
            <p className="nx-cash-value">
              {quote.sourceAmount} <small>{quote.sourceCurrencyCode}</small>
            </p>
          </div>
          <div className="nx-cash-card nx-cash-quote">
            <span className="nx-cash-label">Receive</span>
            <p className="nx-cash-value">
              {quote.destinationAmount} <small>{selection.asset.name}</small>
            </p>
            <dl className="nx-cash-summary">
              <div>
                <dt>Fees</dt>
                <dd>
                  {quote.fees.total} {quote.sourceCurrencyCode}
                </dd>
              </div>
            </dl>
          </div>
        </>
      )}
      {(prices.error || error) && (
        <p className="nx-feedback" role="alert">
          {prices.error ?? error}
        </p>
      )}
      <div className="nx-actions">
        {quote && (
          <button
            type="button"
            className="nx-primary"
            disabled={busy}
            onClick={() => onStart(quote)}
          >
            {busy ? "Checking gas and preparing checkout…" : "Continue to payment"}
          </button>
        )}
        {!busy && (
          <button type="button" className="nx-secondary" onClick={prices.retry}>
            Refresh prices
          </button>
        )}
      </div>
    </section>
  );
}
