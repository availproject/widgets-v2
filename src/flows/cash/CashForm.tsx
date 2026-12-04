import { useMemo, useState } from "react";
import { ScreenHeader } from "../../ui/Screen";
import type { DepositFlowProps } from "../types";
import type { CashAsset, CashClient, CashRequest } from "./api";
import styles from "./cash.css?inline";
import { useRequest } from "./useRequest";

export type Selection = { request: CashRequest; asset: CashAsset };
interface FormProps extends Pick<DepositFlowProps, "account" | "onBack"> {
  api: CashClient;
  destination: NonNullable<DepositFlowProps["config"]["destination"]>;
  onReview: (selection: Selection) => void;
}
export function CashForm({ api, destination, account, onBack, onReview }: FormProps) {
  const [country, setCountry] = useState("");
  const [chosenCurrency, setCurrency] = useState("");
  const [chosenMethod, setMethod] = useState("");
  const [amount, setAmount] = useState("");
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
  const error = options.error ?? routes.error;
  return (
    <section className="nx-panel">
      <style>{styles}</style>
      <ScreenHeader
        title="Deposit with cash"
        description="Buy the deposit token, then confirm the deposit in your wallet."
        onBack={onBack}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (asset && method && country && currency && valid)
            onReview({
              asset,
              request: {
                countryCode: country,
                sourceAmount: amount,
                sourceCurrencyCode: currency,
                walletAddress: account,
                paymentMethodType: method.method,
                destination: { chainId: asset.chainId, token: asset.token },
              },
            });
        }}
      >
        <div className="nx-cash-fields">
          <label>
            Country or region
            <select
              value={country}
              onChange={(event) => {
                setCountry(event.target.value);
                setCurrency("");
                setMethod("");
              }}
            >
              <option value="">Select your country</option>
              {options.value?.countries.map((item) => (
                <option key={item.countryCode} value={item.countryCode}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          {currency && (
            <label>
              Pay with
              <select
                value={currency}
                onChange={(event) => {
                  setCurrency(event.target.value);
                  setMethod("");
                }}
              >
                {currencies.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
          )}
          {method && (
            <>
              <label>
                Amount in {currency}
                <input
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </label>
              <label>
                Payment method
                <select value={method.method} onChange={(event) => setMethod(event.target.value)}>
                  {methods.map((item) => (
                    <option key={item.method} value={item.method}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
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
          <button className="nx-primary" type="submit" disabled={!asset || !method || !valid}>
            Review payment
          </button>
        </div>
      </form>
    </section>
  );
}
