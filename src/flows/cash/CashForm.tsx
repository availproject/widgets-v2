import { useState } from "react";
import type { Chain } from "../../api/client";
import type { DepositDestinationToken } from "../../config";
import { AssetLogo } from "../../ui/AssetLogo";
import { DepositAmountInput } from "../../ui/DepositAmountInput";
import { Icon, ScreenHeader } from "../../ui/Screen";
import type { DepositFlowProps } from "../types";
import type { CashClient, CashQuote, Selection } from "./api";
import { CashPayment } from "./CashPayment";
import { CashSelect } from "./CashSelect";
import styles from "./cash.css?inline";
import { useCashPricing } from "./pricing";

interface FormProps extends Pick<DepositFlowProps, "account" | "onBack" | "onClose"> {
  api: CashClient;
  chain?: Chain;
  tokenConfig?: DepositDestinationToken;
  destination: NonNullable<DepositFlowProps["config"]["destination"]>;
  busy: boolean;
  error?: string;
  onStart: (selection: Selection, quote: CashQuote) => void;
}

function fiat(value: string, currency: string) {
  try {
    const amount = Number(value);
    if (value && Number.isFinite(amount)) {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 4,
      }).format(amount);
    }
  } catch {
    // Use the provided code if the browser can't format this currency.
  }
  return `${value} ${currency}`;
}

export function CashForm({
  api,
  account,
  chain,
  tokenConfig,
  destination,
  busy,
  error,
  onBack,
  onClose,
  onStart,
}: FormProps) {
  const [country, setCountry] = useState("");
  const [currency, setCurrency] = useState("");
  const [method, setMethod] = useState("");
  const [partner, setPartner] = useState("");
  const [amount, setAmount] = useState("");
  const chainId = `EVM_${destination.chainId}`;
  const token = destination.token;
  const prices = useCashPricing({
    api,
    account,
    chainId,
    token,
    country,
    currency,
    amount,
    method,
    partner,
  });
  const asset = prices.asset;
  const suffix = asset?.chainCode && `_${asset.chainCode}`;
  const tokenCode =
    suffix && asset?.currencyCode.endsWith(suffix)
      ? asset.currencyCode.slice(0, -suffix.length)
      : asset?.currencyCode;
  const symbol = tokenConfig?.symbol ?? tokenCode;
  const quote = prices.quote;
  const countryDetails = prices.countries.find((item) => item.countryCode === prices.country);
  const limits = prices.method?.limits;
  const hasLimits = limits?.currencyCode === prices.currency && (limits?.min || limits?.max);
  const currencyLogo = (code: string) =>
    prices.fiatMetadata.find((item) => item.currencyCode === code)?.symbolUrl ||
    (code === prices.currency ? countryDetails?.flagUrl : undefined) ||
    undefined;
  const fieldError = prices.broken?.error ?? prices.estimate.error ?? error;
  const noPrice = Boolean(prices.estimate.value && !quote);
  const outsideLimits = prices.estimate.code === "ONRAMP_AMOUNT_OUT_OF_RANGE";
  const hasFields = Boolean(prices.country && prices.currency);
  return (
    <section className="nx-panel nx-cash-panel nx-cash-editor">
      <style>{styles}</style>
      <ScreenHeader
        title="Deposit with cash"
        onBack={busy ? undefined : onBack}
        action={
          <div className="nx-cash-header-actions">
            <CashSelect
              title="Country or region"
              value={prices.country}
              placeholder={prices.loading ? "Detecting…" : "Select country"}
              variant="flag"
              disabled={busy}
              choices={prices.countries.map((item) => ({
                value: item.countryCode,
                label: item.name,
                icon: <AssetLogo label={item.countryCode} url={item.flagUrl ?? undefined} />,
              }))}
              onSelect={(value) => {
                setCountry(value);
                setCurrency("");
                setMethod("");
                setPartner("");
              }}
            />
            {onClose && !busy && (
              <button type="button" className="nx-icon" aria-label="Close" onClick={onClose}>
                <Icon name="close" size={16} />
              </button>
            )}
          </div>
        }
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (asset && prices.request && quote && !busy)
            onStart({ asset, request: prices.request }, quote);
        }}
      >
        <div className="nx-cash-amounts nx-cash-card">
          <div className="nx-cash-money">
            <div className="nx-cash-amount-copy">
              <span className="nx-cash-label">You pay</span>
              <DepositAmountInput
                aria-label={prices.currency ? `Amount in ${prices.currency}` : "Amount to pay"}
                disabled={!hasFields || prices.missingAsset || busy}
                onChange={setAmount}
                placeholder="0"
                value={amount}
              />
              {prices.currency && (
                <span className="nx-muted">
                  {prices.request
                    ? fiat(quote?.sourceAmount ?? amount, prices.currency)
                    : (prices.fiatMetadata.find((item) => item.currencyCode === prices.currency)
                        ?.name ?? prices.currency)}
                </span>
              )}
            </div>
            {hasFields && (
              <CashSelect
                title="Select currency"
                value={prices.currency}
                variant="currency"
                disabled={busy || prices.currencies.length < 2}
                choices={prices.currencies.map((item) => ({
                  value: item,
                  label: item,
                  icon: <AssetLogo label={item} url={currencyLogo(item)} />,
                }))}
                onSelect={(value) => {
                  setCurrency(value);
                  setMethod("");
                  setPartner("");
                }}
              />
            )}
          </div>
          {hasLimits && (
            <p className="nx-cash-limits">
              <Icon name="alert" size={14} />
              <span>
                Limits{limits.min && ` · Min ${fiat(limits.min, prices.currency)}`}
                {limits.max && ` · Max ${fiat(limits.max, prices.currency)}`}
              </span>
            </p>
          )}
          <div
            className="nx-cash-money nx-cash-receive"
            aria-live="polite"
            aria-busy={prices.estimate.loading}
          >
            <div className="nx-cash-amount-copy">
              <span className="nx-cash-label">Receive</span>
              <p className="nx-cash-value" data-empty={!quote}>
                {prices.estimate.loading ? "…" : (quote?.destinationAmount ?? "0")}
              </p>
              {chain && <small className="nx-muted">{chain.name}</small>}
            </div>
            {symbol && (
              <span className="nx-cash-token">
                <span className="nx-cash-token-logos">
                  <AssetLogo
                    label={symbol}
                    url={tokenConfig?.logo ?? asset?.symbolUrl ?? undefined}
                  />
                  {chain?.logo && (
                    <span className="nx-cash-chain">
                      <AssetLogo label={chain.name} url={chain.logo} />
                    </span>
                  )}
                </span>
                {symbol}
              </span>
            )}
          </div>
        </div>
        <CashPayment
          prices={prices}
          busy={busy}
          formatFee={(value) => fiat(value, prices.currency)}
          onMethod={(value) => {
            setMethod(value);
            setPartner("");
          }}
          onPartner={setPartner}
        />
        {fieldError && (
          <div className="nx-cash-feedback" role="alert">
            <p>{fieldError}</p>
            {outsideLimits && <p>Change the amount or choose another payment method or partner.</p>}
            {prices.broken && (
              <button className="nx-link" type="button" onClick={prices.broken.retry}>
                Retry payment options
              </button>
            )}
            {prices.estimate.error && !outsideLimits && (
              <button className="nx-link" type="button" onClick={prices.estimate.retry}>
                Refresh prices
              </button>
            )}
          </div>
        )}
        {!fieldError && (prices.missingAsset || prices.missingRoutes || noPrice) && (
          <p className="nx-cash-feedback" role="status">
            {prices.missingAsset
              ? "This token is unavailable for cash purchases in your country."
              : prices.missingRoutes
                ? "No payment methods are available for this currency."
                : "No quote is available. Try another amount, payment method, or partner."}
          </p>
        )}
        <button className="nx-primary" type="submit" disabled={!quote || busy}>
          {busy
            ? "Opening payment provider…"
            : prices.loading && !hasFields
              ? "Checking payment options…"
              : prices.estimate.loading
                ? "Fetching prices…"
                : quote
                  ? `Pay ${fiat(quote.sourceAmount, prices.currency)}`
                  : !prices.country
                    ? "Select country"
                    : noPrice ||
                        prices.estimate.error ||
                        prices.missingAsset ||
                        prices.missingRoutes
                      ? "Payment unavailable"
                      : "Enter amount"}
          {quote && !busy && <Icon name="external" size={16} />}
        </button>
      </form>
    </section>
  );
}
