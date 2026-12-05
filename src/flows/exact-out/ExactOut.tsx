import { type ReactNode, useEffect, useState } from "react";
import { BalanceFreshness } from "../../ui/BalanceFreshness";
import { HistoryButton, ScreenHeader } from "../../ui/Screen";
import { DepositReview } from "../DepositReview";
import { assetId, parseTokenAmount } from "../funding";
import type { DepositFlowProps } from "../types";
import { type FundingCatalog, useFundingCatalog } from "../useFundingCatalog";
import { hasDirectCandidate } from "./directFunding";
import { ExactOutAmount } from "./ExactOutAmount";
import { ExactOutState } from "./ExactOutState";
import styles from "./exact-out.css?inline";
import { FundingSources } from "./FundingSources";
import { resolveSources } from "./fundingRequest";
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
  const [text, setText] = useState(
    props.initialFunding?.amount ?? props.config.prefill?.amount ?? "",
  );
  const [manual, setManual] = useState<string[]>();
  const [picker, setPicker] = useState(Boolean(props.initialFunding));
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
    setRequote(true);
    reset();
  };
  const editAmount = () => {
    setReview(false);
    setRequote(true);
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
  return (
    <div className="nx-funding-sheet-host">
      <style>{styles}</style>
      <section className="nx-output-screen" inert={picker}>
        <div className="nx-output-head">
          <ScreenHeader
            title={`Deposit ${catalog.token.symbol}`}
            onBack={onBack}
            action={<HistoryButton onClick={props.onHistory} />}
          />
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setRequote(false);
            if (quote?.isExecutable && Number(quote.expiry) * 1000 > Date.now()) setReview(true);
            else void request();
          }}
        >
          <ExactOutAmount
            catalog={catalog}
            quote={quote}
            value={text}
            onChange={(value) => {
              setText(value);
              invalidate();
            }}
          />
          <FundingSources
            catalog={catalog}
            manual={manual}
            quote={quote}
            busy={busy}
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
          {freshness}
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
                !text.trim() ||
                busy ||
                manual?.length === 0 ||
                Boolean(quote && !quote.isExecutable)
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
      {picker && (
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
