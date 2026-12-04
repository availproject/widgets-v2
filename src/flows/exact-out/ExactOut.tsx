import { type ReactNode, useEffect, useState } from "react";
import { BalanceFreshness } from "../../ui/BalanceFreshness";
import { DepositAmountInput } from "../../ui/DepositAmountInput";
import { DepositDestination } from "../../ui/DepositDestination";
import { ScreenHeader } from "../../ui/Screen";
import { DepositReview } from "../DepositReview";
import { assetId, parseTokenAmount } from "../funding";
import type { DepositFlowProps } from "../types";
import { type FundingCatalog, useFundingCatalog } from "../useFundingCatalog";
import { hasDirectCandidate } from "./directFunding";
import { ExactOutState } from "./ExactOutState";
import styles from "./exact-out.css?inline";
import { resolveSources } from "./fundingRequest";
import { QuoteFunding } from "./QuoteFunding";
import { SourcePicker } from "./SourcePicker";
import { useExactOutQuote } from "./useExactOutQuote";

function AmountForm({
  props,
  catalog,
  freshness,
}: {
  props: DepositFlowProps;
  catalog: FundingCatalog;
  freshness: ReactNode;
}) {
  const { onAction, onBack } = props;
  const [text, setText] = useState(props.config.prefill?.amount ?? "");
  const [manual, setManual] = useState<string[]>();
  const [picker, setPicker] = useState(false);
  const [review, setReview] = useState(false);
  const [requote, setRequote] = useState(false);
  const { quote, direct, busy, error, offerRoute, request, reset } = useExactOutQuote(
    props,
    catalog,
    text,
    manual,
  );
  const selected =
    manual ?? quote?.input.map((leg) => assetId(leg.chainId, leg.tokenAddress)) ?? [];
  // Refresh a previously priced route after edits. Wallet network changes require a click.
  useEffect(() => {
    if (!requote || picker || !text || manual?.length === 0) return;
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
    setRequote((current) => current || Boolean(quote));
    reset();
  };
  const editAmount = () => {
    setReview(false);
    reset();
  };
  if (direct || (review && quote?.isExecutable)) {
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
  if (picker) {
    return (
      <>
        {freshness}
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
      </>
    );
  }
  const chain = catalog.chains.find((item) => item.chainId === catalog.token.chainId);
  return (
    <section className="nx-panel">
      <style>{styles}</style>
      <ScreenHeader title={`Deposit ${catalog.token.symbol}`} onBack={onBack} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setRequote(false);
          if (quote?.isExecutable) setReview(true);
          else void request();
        }}
      >
        <DepositDestination
          symbol={catalog.token.symbol}
          chainName={chain?.name ?? catalog.token.chainId}
          tokenLogo={catalog.token.logo}
          chainLogo={chain?.logo}
        >
          <DepositAmountInput
            label="Amount to deposit"
            value={text}
            onChange={(value) => {
              setText(value);
              invalidate();
            }}
          />
        </DepositDestination>
        <div className="nx-funding-control">
          <span className="nx-copy">
            <strong>Funding assets</strong>
            <small>
              {manual === undefined ? "Selected automatically" : `${manual.length} selected`}
            </small>
          </span>
          <button
            type="button"
            className="nx-text-button"
            onClick={() => {
              if (busy) reset();
              setPicker(true);
            }}
          >
            Change
          </button>
        </div>
        {manual !== undefined && (
          <button
            type="button"
            className="nx-text-button"
            onClick={() => {
              setManual(undefined);
              invalidate();
              onAction("sources.changed");
            }}
          >
            Use automatic selection
          </button>
        )}
        {manual?.length === 0 && (
          <p className="nx-feedback" role="status">
            Select a funding asset or use automatic selection.
          </p>
        )}
        {freshness}
        {quote && <QuoteFunding quote={quote} balances={catalog.balances} />}
        {busy && (
          <p className="nx-feedback nx-muted" role="status">
            Checking funding for your deposit…
          </p>
        )}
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
              !text.trim() || busy || manual?.length === 0 || Boolean(quote && !quote.isExecutable)
            }
          >
            {busy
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
  );
}

export default function ExactOut(props: DepositFlowProps) {
  const { catalog, error, retry, balanceStatus, refreshBalances, observeBalances } =
    useFundingCatalog(props.client, props.account, props.config.destination);
  if (!catalog)
    return (
      <ExactOutState
        loading={!error}
        message={error ?? "Loading your deposit asset and wallet balances…"}
        onBack={props.onBack}
        onRetry={error ? retry : undefined}
      />
    );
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
