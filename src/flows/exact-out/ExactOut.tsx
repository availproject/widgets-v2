import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { BalanceFreshness } from "../../ui/BalanceFreshness";
import { HistoryButton } from "../../ui/Screen";
import { DepositReview } from "../DepositReview";
import { assetId, parseTokenAmount } from "../funding";
import { dollarEstimate } from "../spend-value";
import type { DepositFlowProps } from "../types";
import { type FundingCatalog, useFundingCatalog } from "../useFundingCatalog";
import backdrop from "./card-bg.png?url&no-inline";
import { hasDirectCandidate } from "./directFunding";
import { ExactOutAmount } from "./ExactOutAmount";
import styles from "./exact-out.css?inline";
import { FundingSources } from "./FundingSources";
import { resolveSources } from "./fundingRequest";
import { SourcePicker } from "./SourcePicker";
import type { SourceSelection } from "./source-pool";
import { useExactOutQuote } from "./useExactOutQuote";

function AmountForm({
  props,
  catalog,
  freshness,
  catalogError,
  refresh,
}: {
  props: DepositFlowProps;
  catalog?: FundingCatalog;
  catalogError?: string;
  freshness: ReactNode;
  refresh: () => void;
}) {
  const { onAction, onBack } = props;
  const [text, setText] = useState(props.config.prefill?.amount ?? "");
  const [selection, setSelection] = useState<SourceSelection>({ tab: "All" });
  const manual = selection.ids;
  const [picker, setPicker] = useState(false);
  const [review, setReview] = useState(false);
  const [requote, setRequote] = useState(Boolean(text));
  const { quote, direct, busy, error, offerRoute, request, reset } = useExactOutQuote(
    props,
    catalog,
    text,
    manual,
  );
  let amount: bigint | undefined;
  let directCandidate = false;
  if (catalog && text) {
    try {
      amount = parseTokenAmount(text, catalog.token.decimals);
      directCandidate = hasDirectCandidate(
        catalog,
        amount,
        resolveSources(manual, catalog.balances),
      );
    } catch {
      // The explicit submit reports invalid precision or a missing selected asset.
    }
  }
  const destinationAsset =
    directCandidate &&
    catalog?.balances.find(
      (asset) =>
        assetId(asset.chainId, asset.address) ===
        assetId(catalog.token.chainId, catalog.token.address),
    );
  const local =
    destinationAsset &&
    amount &&
    !catalog?.balancesStale &&
    BigInt(destinationAsset.actualBalance) >= amount
      ? { asset: destinationAsset, units: amount, text }
      : undefined;
  const selected =
    manual ??
    quote?.input.map((leg) => assetId(leg.chainId, leg.tokenAddress)) ??
    (local ? [assetId(local.asset.chainId, local.asset.address)] : []);
  const awaitingRoute = Boolean(
    catalog && amount && requote && !catalog.walletOnly && !directCandidate && manual?.length !== 0,
  );
  // Price routed edits after a pause. Direct wallet checks require an explicit action.
  useEffect(() => {
    if (!awaitingRoute || picker) return;
    const timer = setTimeout(() => {
      setRequote(false);
      void request(true);
    }, 400);
    return () => clearTimeout(timer);
  }, [awaitingRoute, picker, request]);
  useEffect(() => {
    if (!quote || review || picker) return;
    const expiry = Number(quote.expiry) * 1000;
    if (!Number.isFinite(expiry) || expiry <= Date.now()) {
      reset();
      return;
    }
    const timer = setTimeout(
      () => {
        onAction("quote.expired");
        void request(true);
      },
      Math.min(expiry - Date.now(), 2_147_483_647),
    );
    return () => clearTimeout(timer);
  }, [quote, review, picker, reset, request, onAction]);
  const invalidate = () => {
    setRequote(true);
    reset();
  };
  const editAmount = () => {
    setReview(false);
    setRequote(true);
    reset();
  };
  if (catalog && (direct || (review && quote?.isExecutable))) {
    return (
      <DepositReview
        {...props}
        catalog={catalog}
        onDone={props.onBack}
        {...(direct ? { direct } : { quote })}
        onBack={editAmount}
        onRefresh={() => {
          setReview(false);
          void request(!direct);
        }}
      />
    );
  }
  const symbol = catalog?.token.symbol ?? props.config.destinationToken?.symbol;
  return (
    <>
      <section className="nx-output-screen" inert={Boolean(catalog && picker)}>
        <header className="nx-header nx-output-head">
          <button type="button" className="nx-output-back" aria-label="Go back" onClick={onBack}>
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m12 5-7 7 7 7M5 12h15" />
            </svg>
          </button>
          <h2>
            {props.config.title ??
              (props.config.appearance?.appName
                ? `Deposit on ${props.config.appearance.appName}`
                : symbol
                  ? `Deposit ${symbol}`
                  : "Deposit")}
          </h2>
          <HistoryButton onClick={props.onHistory} />
        </header>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!catalog) return;
            setRequote(false);
            if (quote?.isExecutable && Number(quote.expiry) * 1000 > Date.now()) setReview(true);
            else void request();
          }}
        >
          <ExactOutAmount
            catalog={catalog}
            quote={quote}
            configuredToken={props.config.destinationToken}
            value={text}
            onChangeDestination={props.onChangeDestination}
            onRefresh={catalog || catalogError ? refresh : undefined}
            onChange={(value) => {
              setText(value);
              invalidate();
            }}
          />
          {catalog ? (
            <FundingSources
              catalog={catalog}
              manual={manual}
              quote={quote}
              local={local}
              error={error}
              busy={busy || awaitingRoute}
              canEdit={Boolean(text.trim()) && !catalog.walletOnly}
              onEdit={() => setPicker(true)}
              onAuto={() => {
                setSelection({ tab: "All" });
                invalidate();
                onAction("sources.changed");
              }}
            />
          ) : (
            <section className="nx-output-card nx-output-sources" aria-label="Funding assets">
              <div className="nx-output-line">
                <h3 className="nx-output-eyebrow">Pay with</h3>
                {catalogError && (
                  <button type="button" className="nx-output-edit" onClick={refresh}>
                    Try again
                  </button>
                )}
              </div>
              <p className="nx-output-empty" role={catalogError ? "alert" : "status"}>
                {catalogError ?? "Loading funding assets…"}
              </p>
            </section>
          )}
          {catalog && freshness}
          <div className="nx-actions">
            {offerRoute && (
              <button type="button" className="nx-secondary" onClick={() => void request(true)}>
                Check an intent route instead
              </button>
            )}
            <button
              className="nx-primary"
              data-blocked={quote?.isExecutable === false}
              type="submit"
              disabled={
                !catalog ||
                !Number(text) ||
                busy ||
                awaitingRoute ||
                manual?.length === 0 ||
                Boolean(quote && !quote.isExecutable)
              }
            >
              {(busy || awaitingRoute) && <span className="nx-output-spinner" aria-hidden="true" />}
              {!Number(text)
                ? "Enter amount"
                : !catalog
                  ? catalogError
                    ? "Funding unavailable"
                    : "Loading funding assets…"
                  : busy || awaitingRoute
                    ? "Calculating route…"
                    : quote && !quote.isExecutable
                      ? "Insufficient balance"
                      : error
                        ? "Try again"
                        : "Deposit"}
            </button>
          </div>
        </form>
      </section>
      {catalog && picker && (
        <SourcePicker
          catalog={catalog}
          selected={selected}
          selection={selection}
          requiredUsd={
            quote?.input.length
              ? quote.input.reduce((total, input) => total + Number(input.totalRequiredUsd), 0)
              : local
                ? dollarEstimate(local.text, local.asset)
                : undefined
          }
          onAction={onAction}
          onBack={() => setPicker(false)}
          onApply={(next) => {
            const ids = next.ids;
            setPicker(false);
            setSelection(next);
            if (
              manual === ids ||
              (manual &&
                ids &&
                manual.length === ids.length &&
                manual.every((id, i) => id === ids[i]))
            )
              return;
            invalidate();
            onAction("sources.changed");
          }}
        />
      )}
    </>
  );
}

export default function ExactOut(props: DepositFlowProps) {
  const { catalog, error, retry, balanceStatus, refreshBalances, observeBalances } =
    useFundingCatalog(props);
  const destination = props.config.destination;
  const sessionKey = [
    props.account,
    destination?.chainId,
    destination?.token,
    destination?.recipient,
  ].join(":");
  return (
    <div
      className="nx-funding-sheet-host nx-output-host"
      style={{ "--nx-output-art": `url("${backdrop}")` } as CSSProperties}
    >
      <style>{styles}</style>
      <AmountForm
        key={sessionKey}
        props={props}
        catalog={catalog}
        catalogError={error}
        refresh={catalog ? refreshBalances : retry}
        freshness={
          <BalanceFreshness
            status={balanceStatus}
            onRefresh={refreshBalances}
            onObserve={observeBalances}
          />
        }
      />
    </div>
  );
}
