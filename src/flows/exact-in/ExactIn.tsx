import { type ReactNode, useEffect, useRef, useState } from "react";
import { formatUnits } from "viem";
import type { Quote } from "../../api/client";
import { widgetError } from "../../api/errors";
import { DirectError, type DirectOptions } from "../../execution/direct";
import { AssetLogo } from "../../ui/AssetLogo";
import { BalanceFreshness } from "../../ui/BalanceFreshness";
import { DepositDestination } from "../../ui/DepositDestination";
import { ScreenHeader } from "../../ui/Screen";
import { DepositReview } from "../DepositReview";
import { assetId } from "../funding";
import type { DepositFlowProps } from "../types";
import { type FundingCatalog, useFundingCatalog } from "../useFundingCatalog";
import type { Amounts } from "./amounts";
import { directExactIn } from "./direct";
import { FundingPicker } from "./FundingPicker";
import css from "./input.css?inline";
import { quoteExactIn } from "./quote";
import { useEditedQuote } from "./useEditedQuote";
import { Waiting } from "./Waiting";
import { fundingWarning } from "./warning";

function Form({
  props,
  catalog,
  freshness,
}: {
  props: DepositFlowProps;
  catalog: FundingCatalog;
  freshness: ReactNode;
}) {
  const [amounts, setAmounts] = useState<Amounts>({});
  const [pick, setPick] = useState(false);
  const [quote, setQuote] = useState<Quote>();
  const [direct, setDirect] = useState<DirectOptions>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offerRoute, setOfferRoute] = useState(false);
  const [previouslyQuoted, setPreviouslyQuoted] = useState(false);
  const editedQuote = useEditedQuote(
    props,
    catalog,
    amounts,
    previouslyQuoted && !pick && !busy && !quote && !direct,
  );
  const controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => controller.current?.abort(), []);
  const ids = Object.keys(amounts);
  const edit = () => {
    controller.current?.abort();
    setQuote(undefined);
    setDirect(undefined);
    setError("");
    setBusy(false);
    setOfferRoute(false);
  };
  const load = async (routed = false) => {
    const cached = editedQuote();
    if (cached && !routed) {
      setQuote(cached);
      return;
    }
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    setQuote(undefined);
    setDirect(undefined);
    setError("");
    setOfferRoute(false);
    try {
      const plan = routed
        ? undefined
        : await directExactIn(props, catalog, amounts, current.signal);
      if (current.signal.aborted) return;
      if (plan) {
        setDirect(plan);
        return;
      }
      props.onAction("quote.requested");
      const result = await quoteExactIn(props, catalog, amounts, current.signal);
      if (!current.signal.aborted) {
        setPreviouslyQuoted(true);
        setQuote(result);
        props.onAction("quote.ready");
      }
    } catch (e) {
      if (!current.signal.aborted) {
        const message = widgetError(e);
        setError(message);
        props.onError?.(message);
        setOfferRoute(
          e instanceof DirectError && e.reason === "gas" && !props.config.destination?.call,
        );
      }
    } finally {
      if (!current.signal.aborted) setBusy(false);
    }
  };
  if (busy) return <Waiting onBack={edit} />;
  if (direct || quote)
    return (
      <DepositReview
        {...props}
        catalog={catalog}
        direct={direct}
        quote={quote}
        onDone={props.onBack}
        onBack={edit}
        onRefresh={() => void load(true)}
      />
    );
  if (pick)
    return (
      <>
        {freshness}
        <FundingPicker
          catalog={catalog}
          ids={ids}
          onChain={() => props.onAction("chain.selected")}
          onBack={() => setPick(false)}
          onApply={(rows) => {
            setAmounts(Object.fromEntries(rows.map((id) => [id, amounts[id] ?? ""])));
            setPick(false);
            edit();
            props.onAction("token.selected");
            props.onAction("sources.changed");
          }}
        />
      </>
    );
  const warning = fundingWarning(
    ids,
    catalog.balances,
    catalog.chains,
    assetId(catalog.token.chainId, catalog.token.address),
    catalog.balancesStale,
  );
  const chain = catalog.chains.find((c) => c.chainId === catalog.token.chainId);
  return (
    <section className="nx-panel">
      <style>{css}</style>
      <ScreenHeader title={`Deposit ${catalog.token.symbol}`} onBack={props.onBack} />
      <DepositDestination
        symbol={catalog.token.symbol}
        tokenLogo={catalog.token.logo}
        chainName={chain?.name ?? catalog.token.chainId}
        chainLogo={chain?.logo}
      />
      <fieldset className="nx-exact-in-spend">
        <legend>Your spend</legend>
        <div className="nx-spend-list">
          {ids.map((id) => {
            const asset = catalog.balances.find((a) => assetId(a.chainId, a.address) === id);
            if (!asset) return null;
            const network =
              catalog.chains.find((c) => c.chainId === asset.chainId)?.name ?? asset.chainId;
            return (
              <label key={id} className="nx-spend-row">
                <span className="nx-spend-asset">
                  <AssetLogo label={asset.symbol} url={asset.logo} />
                  <span className="nx-copy">
                    <strong>{asset.symbol}</strong>
                    <small>{network}</small>
                  </span>
                </span>
                <input
                  aria-label={`Amount of ${asset.symbol} on ${network}`}
                  value={amounts[id]}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  onChange={(e) => {
                    setAmounts({ ...amounts, [id]: e.target.value });
                    edit();
                  }}
                />
                <small className="nx-spend-balance">
                  Balance {formatUnits(BigInt(asset.actualBalance), asset.decimals)} {asset.symbol}
                </small>
              </label>
            );
          })}
          <button type="button" className="nx-spend-select" onClick={() => setPick(true)}>
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="10" cy="10" r="8" />
              <path d="M6.5 10h7M10 6.5v7" strokeLinecap="round" />
            </svg>
            {ids.length ? "Change funding assets" : "Select funding assets"}
          </button>
        </div>
      </fieldset>
      {freshness}
      {warning && <p role="status">{warning}</p>}
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        className="nx-primary"
        disabled={!ids.length || ids.some((id) => !amounts[id])}
        onClick={() => void load()}
      >
        Review deposit
      </button>
      {offerRoute && (
        <button type="button" className="nx-secondary" onClick={() => void load(true)}>
          Check a routed quote
        </button>
      )}
    </section>
  );
}
export default function ExactIn(props: DepositFlowProps) {
  const { catalog, error, retry, balanceStatus, refreshBalances, observeBalances } =
    useFundingCatalog(props.client, props.account, props.config.destination);
  if (error)
    return (
      <section className="nx-panel">
        <ScreenHeader title="Funding assets" onBack={props.onBack} />
        <p role="alert">{error}</p>
        <button type="button" className="nx-secondary" onClick={retry}>
          Try again
        </button>
      </section>
    );
  if (!catalog) return <Waiting onBack={props.onBack} />;
  return (
    <Form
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
