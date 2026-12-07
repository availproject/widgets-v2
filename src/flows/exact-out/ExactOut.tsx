import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { BalanceFreshness } from "../../ui/BalanceFreshness";
import { HistoryButton } from "../../ui/Screen";
import { DepositReview } from "../DepositReview";
import { assetId, parseTokenAmount } from "../funding";
import type { DepositFlowProps } from "../types";
import { type FundingCatalog, useFundingCatalog } from "../useFundingCatalog";
import backdrop from "./card-bg.png?url&no-inline";
import { hasDirectCandidate } from "./directFunding";
import { ExactOutAmount } from "./ExactOutAmount";
import styles from "./exact-out.css?inline";
import { FundingSources } from "./FundingSources";
import { resolveSources } from "./fundingRequest";
import { SourcePicker } from "./SourcePicker";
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
  const [manual, setManual] = useState<string[]>();
  const [picker, setPicker] = useState(false);
  const [review, setReview] = useState(false);
  const [requote, setRequote] = useState(Boolean(text));
  const { quote, direct, busy, error, offerRoute, request, reset } = useExactOutQuote(
    props,
    catalog,
    text,
    manual,
  );
  const selected =
    manual ?? quote?.input.map((leg) => assetId(leg.chainId, leg.tokenAddress)) ?? [];
  // Price valid routed edits after a pause. Direct wallet checks require an explicit action.
  useEffect(() => {
    if (!catalog || !requote || catalog.walletOnly || picker || !text || manual?.length === 0)
      return;
    try {
      const amount = parseTokenAmount(text, catalog.token.decimals);
      if (hasDirectCandidate(catalog, amount, resolveSources(manual, catalog.balances))) return;
    } catch {
      return;
    }
    const timer = setTimeout(() => {
      setRequote(false);
      void request(true);
    }, 400);
    return () => clearTimeout(timer);
  }, [requote, text, picker, manual, catalog, request]);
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
    <div
      className="nx-funding-sheet-host nx-output-host"
      style={{ "--nx-output-art": `url("${backdrop}")` } as CSSProperties}
    >
      <style>{styles}</style>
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
              busy={busy}
              canEdit={Boolean(text.trim()) && !catalog.walletOnly}
              onEdit={() => {
                if (busy) reset();
                setPicker(true);
              }}
              onAuto={() => {
                setManual(undefined);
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
          {error && (
            <p className="nx-feedback" role="alert">
              {error}
            </p>
          )}
          <div className="nx-actions">
            {offerRoute && (
              <button type="button" className="nx-secondary" onClick={() => void request(true)}>
                Check an intent route instead
              </button>
            )}
            <button
              className="nx-primary"
              type="submit"
              disabled={
                !catalog ||
                !Number(text) ||
                busy ||
                manual?.length === 0 ||
                Boolean(quote && !quote.isExecutable)
              }
            >
              {!Number(text)
                ? "Enter amount"
                : !catalog
                  ? catalogError
                    ? "Funding unavailable"
                    : "Loading funding assets…"
                  : busy
                    ? "Checking funding…"
                    : quote
                      ? "Review deposit"
                      : error
                        ? "Check funding again"
                        : "Check funding"}
            </button>
          </div>
        </form>
      </section>
      {catalog && picker && (
        <SourcePicker
          catalog={catalog}
          selected={selected}
          onAction={onAction}
          onBack={() => setPicker(false)}
          onApply={(ids) => {
            setManual(ids);
            setPicker(false);
            invalidate();
            onAction("sources.changed");
          }}
        />
      )}
    </div>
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
  );
}
