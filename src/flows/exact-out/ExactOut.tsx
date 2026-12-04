import { useEffect, useState } from "react";
import { ScreenHeader } from "../../ui/Screen";
import { DepositReview } from "../DepositReview";
import { parseTokenAmount } from "../funding";
import type { DepositFlowProps } from "../types";
import { type FundingCatalog, useFundingCatalog } from "../useFundingCatalog";
import { AmountInput } from "./AmountInput";
import styles from "./exact-out.css?inline";
import { QuoteFunding } from "./QuoteFunding";
import { useExactOutQuote } from "./useExactOutQuote";

function AmountForm({ props, catalog }: { props: DepositFlowProps; catalog: FundingCatalog }) {
  const { onAction, onBack } = props;
  const [text, setText] = useState("");
  const [review, setReview] = useState(false);
  const [requote, setRequote] = useState(false);
  const { quote, busy, error, request, reset } = useExactOutQuote(props, catalog, text);
  // Refresh a previously priced route after edits.
  useEffect(() => {
    if (!requote || !text) return;
    try {
      parseTokenAmount(text, catalog.token.decimals);
    } catch {
      return;
    }
    const timer = setTimeout(() => {
      setRequote(false);
      void request();
    }, 400);
    return () => clearTimeout(timer);
  }, [requote, text, catalog, request]);
  useEffect(() => {
    if (!quote || review) return;
    const expiry = Number(quote.expiry) * 1000;
    if (!Number.isFinite(expiry) || expiry <= Date.now()) {
      reset();
      return;
    }
    const timer = setTimeout(
      () => {
        onAction("quote.expired");
        void request();
      },
      Math.min(expiry - Date.now(), 2_147_483_647),
    );
    return () => clearTimeout(timer);
  }, [quote, review, reset, request, onAction]);
  const invalidate = () => {
    setRequote((current) => current || Boolean(quote));
    reset();
  };
  const editAmount = () => {
    setReview(false);
    reset();
  };
  if (review && quote?.isExecutable) {
    return (
      <DepositReview
        {...props}
        catalog={catalog}
        onDone={props.onBack}
        quote={quote}
        onBack={editAmount}
        onRefresh={() => {
          setReview(false);
          void request();
        }}
      />
    );
  }
  const chainName =
    catalog.chains.find((chain) => chain.chainId === catalog.token.chainId)?.name ??
    catalog.token.chainId;
  return (
    <section className="nx-panel">
      <style>{styles}</style>
      <ScreenHeader
        title="Deposit an exact amount"
        description={`Receive ${catalog.token.symbol} on ${chainName}.`}
        onBack={onBack}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setRequote(false);
          if (quote?.isExecutable) setReview(true);
          else void request();
        }}
      >
        <AmountInput
          symbol={catalog.token.symbol}
          value={text}
          onChange={(value) => {
            setText(value);
            invalidate();
          }}
        />
        {catalog.partialBalances && (
          <p className="nx-feedback" role="status">
            Some wallet balances could not be loaded. The quote will check available funding.
          </p>
        )}
        {quote && <QuoteFunding quote={quote} balances={catalog.balances} />}
        {error && (
          <p className="nx-feedback" role="alert">
            {error}
          </p>
        )}
        <div className="nx-actions">
          <button
            className="nx-primary"
            type="submit"
            disabled={!text.trim() || busy || Boolean(quote && !quote.isExecutable)}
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
  const { catalog, error, retry } = useFundingCatalog(
    props.client,
    props.account,
    props.config.destination,
  );
  if (!catalog)
    return (
      <section className="nx-panel">
        <ScreenHeader title="Deposit an exact amount" onBack={props.onBack} />
        <p role={error ? "alert" : "status"}>{error ?? "Loading your deposit asset…"}</p>
        {error && (
          <button type="button" className="nx-secondary" onClick={retry}>
            Try again
          </button>
        )}
      </section>
    );
  const destination = props.config.destination;
  const sessionKey = [
    props.account,
    destination?.chainId,
    destination?.token,
    destination?.recipient,
  ].join(":");
  return <AmountForm key={sessionKey} props={props} catalog={catalog} />;
}
