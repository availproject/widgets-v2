import { useMemo, useState } from "react";
import { DepositAmountInput } from "../../ui/DepositAmountInput";
import { ScreenHeader } from "../../ui/Screen";
import type { DepositFlowProps } from "../types";
import type { CashAsset, CashClient, CashRequest } from "./api";
import { CashSelect } from "./CashSelect";
import styles from "./cash.css?inline";
import { useRequest } from "./useRequest";

export type Selection = { request: CashRequest; asset: CashAsset };
interface FormProps extends Pick<DepositFlowProps, "account" | "onBack"> {
  api: CashClient;
  destination: NonNullable<DepositFlowProps["config"]["destination"]>;
  draft?: CashRequest;
  onReview: (selection: Selection) => void;
}
export function CashForm({ api, destination, account, draft, onBack, onReview }: FormProps) {
  const [country, setCountry] = useState(draft?.countryCode ?? "");
  const [chosenCurrency, setCurrency] = useState(draft?.sourceCurrencyCode ?? "");
  const [chosenMethod, setMethod] = useState(draft?.paymentMethodType ?? "");
  const [amount, setAmount] = useState(draft?.sourceAmount ?? "");
  const options = useRequest(
    useMemo(() => (signal: AbortSignal) => api.options(country, signal), [api, country]),
  );
  const currencies = options.value?.selection?.fiatCurrencies ?? [];
  const currency = currencies.includes(chosenCurrency)
    ? chosenCurrency
    : (options.value?.selection?.defaultFiat ?? currencies[0] ?? "");
  const asset = options.value?.selection?.cryptoCurrencies.find(
    (item) =>
      item.chainId === `EVM_${destination.chainId}` &&
      item.token.toLowerCase() === destination.token.toLowerCase(),
  );
  const routes = useRequest(
    useMemo(
      () =>
        asset && currency
          ? (signal: AbortSignal) =>
              api.routes(
                {
                  countryCode: country,
                  sourceCurrencyCode: currency,
                  destinationChainId: asset.chainId,
                  destinationToken: asset.token,
                },
                signal,
              )
          : undefined,
      [api, asset, country, currency],
    ),
  );
  const methods = [
    ...new Map(
      routes.value?.routes.flatMap((route) =>
        route.paymentMethods.map((method) => [method.method, method] as const),
      ),
    ).values(),
  ];
  const method = methods.find((item) => item.method === chosenMethod) ?? methods[0];
  const valid = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,4})?$/.test(amount) && Number(amount) > 0;
  const request = useMemo<CashRequest | undefined>(() => {
    if (!asset || !method || !country || !currency || !valid) return;
    return {
      countryCode: country,
      sourceAmount: amount,
      sourceCurrencyCode: currency,
      walletAddress: account,
      paymentMethodType: method.method,
      destination: { chainId: asset.chainId, token: asset.token },
    };
  }, [asset, method, country, currency, valid, amount, account]);
  const estimate = useRequest(
    useMemo(
      () => (request ? (signal: AbortSignal) => api.quotes(request, signal) : undefined),
      [api, request],
    ),
    350,
  );
  const offer = estimate.value?.quotes[0];
  const error = options.error ?? routes.error;
  return (
    <section className="nx-panel nx-cash-panel">
      <style>{styles}</style>
      <ScreenHeader
        title="Deposit with cash"
        description="Buy the deposit token, then confirm the deposit in your wallet."
        onBack={onBack}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (asset && request && offer) onReview({ asset, request });
        }}
      >
        <div className="nx-cash-fields">
          <div className="nx-cash-field">
            Country or region
            <CashSelect
              title="Country or region"
              value={country}
              searchable
              placeholder="Select your country"
              choices={
                options.value?.countries.map((item) => ({
                  value: item.countryCode,
                  label: item.name,
                })) ?? []
              }
              onSelect={(value) => {
                setCountry(value);
                setCurrency("");
                setMethod("");
              }}
            />
          </div>
          {currency && (
            <div className="nx-cash-card">
              <span className="nx-cash-label">You Pay</span>
              <div className="nx-cash-money">
                <DepositAmountInput
                  aria-label={`Amount in ${currency}`}
                  autoComplete="off"
                  disabled={!method}
                  inputMode="decimal"
                  onChange={setAmount}
                  placeholder="0.00"
                  value={amount}
                />
                <div className="nx-cash-currency">
                  <CashSelect
                    title="Pay with"
                    value={currency}
                    searchable
                    choices={currencies.map((item) => ({ value: item, label: item }))}
                    onSelect={(value) => {
                      setCurrency(value);
                      setMethod("");
                    }}
                  />
                </div>
              </div>
              {asset && (
                <div className="nx-cash-receive" aria-live="polite" aria-busy={estimate.loading}>
                  <span className="nx-cash-label">Estimated receive</span>
                  <p className="nx-cash-value">
                    {estimate.loading ? (
                      <span
                        className="nx-cash-quote-loading"
                        role="status"
                        aria-label="Getting live prices"
                      >
                        …
                      </span>
                    ) : (
                      (offer?.destinationAmount ?? "—")
                    )}{" "}
                    <small>{asset.currencyCode}</small>
                  </p>
                  {offer && (
                    <dl className="nx-cash-summary">
                      <div>
                        <dt>Fees</dt>
                        <dd>
                          {offer.fees.total} {offer.sourceCurrencyCode}
                        </dd>
                      </div>
                      <div>
                        <dt>Payment partner</dt>
                        <dd>{offer.provider}</dd>
                      </div>
                    </dl>
                  )}
                  {estimate.value && !offer && (
                    <p className="nx-feedback">
                      No provider can complete this payment. Try another amount or method.
                    </p>
                  )}
                  {estimate.error && (
                    <div className="nx-feedback" role="alert">
                      {estimate.error}
                      <button type="button" className="nx-secondary" onClick={estimate.retry}>
                        Refresh prices
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {method && (
            <div className="nx-cash-field">
              Payment method
              <CashSelect
                title="Payment method"
                value={method.method}
                choices={methods.map((item) => ({ value: item.method, label: item.name }))}
                onSelect={setMethod}
              />
            </div>
          )}
        </div>
        {(options.loading || routes.loading) && (
          <p className="nx-feedback nx-muted" role="status">
            Checking available payment options…
          </p>
        )}
        {!error && options.value?.selection && !asset && (
          <p className="nx-feedback">
            This token is unavailable for cash purchases in your country.
          </p>
        )}
        {!error && routes.value && !method && (
          <p className="nx-feedback">No payment methods are available for this currency.</p>
        )}
        {error && (
          <div className="nx-feedback" role="alert">
            {error}
            <button
              type="button"
              className="nx-secondary"
              onClick={options.error ? options.retry : routes.retry}
            >
              Retry payment options
            </button>
          </div>
        )}
        <div className="nx-actions">
          <button className="nx-primary" type="submit" disabled={!offer}>
            Review payment
          </button>
        </div>
      </form>
    </section>
  );
}
