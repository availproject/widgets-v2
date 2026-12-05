import { type ReactNode, useEffect, useRef, useState } from "react";
import { formatUnits } from "viem";
import type { Quote } from "../../api/client";
import { widgetError } from "../../api/errors";
import { DirectError, type DirectOptions } from "../../execution/direct";
import { BalanceFreshness } from "../../ui/BalanceFreshness";
import { DepositDestination } from "../../ui/DepositDestination";
import { HistoryButton, ScreenHeader } from "../../ui/Screen";
import { DepositReview } from "../DepositReview";
import { assetId } from "../funding";
import { formatUsd } from "../portfolio-usd";
import type { DepositFlowProps } from "../types";
import { type FundingCatalog, useFundingCatalog } from "../useFundingCatalog";
import type { Amounts } from "./amounts";
import { directExactIn } from "./direct";
import { FundingPicker } from "./FundingPicker";
import css from "./input.css?inline";
import { quoteExactIn } from "./quote";
import { SpendRow } from "./SpendRow";
import { useEditedQuote } from "./useEditedQuote";
import { Waiting } from "./Waiting";
import { fundingWarning } from "./warning";

function Form({
  props,
  catalog,
  freshness,
  observe,
}: {
  props: DepositFlowProps;
  catalog: FundingCatalog;
  freshness: ReactNode;
  observe: () => () => void;
}) {
  const [amounts, setAmounts] = useState<Amounts>(() =>
    props.initialFunding &&
    catalog.balances.some((a) => assetId(a.chainId, a.address) === props.initialFunding?.id)
      ? { [props.initialFunding.id]: props.initialFunding.amount }
      : {},
  );
  const [pick, setPick] = useState<string | undefined>(() =>
    Object.keys(amounts).length && props.initialFunding
      ? props.initialFunding.select === "add"
        ? "add"
        : props.initialFunding.id
      : undefined,
  );
  const [activeRow, setActiveRow] = useState<string>();
  const [quote, setQuote] = useState<Quote>();
  const [direct, setDirect] = useState<DirectOptions>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offerRoute, setOfferRoute] = useState(false);

  const editedQuote = useEditedQuote(props, catalog, amounts, !pick && !busy && !quote && !direct);
  const controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => controller.current?.abort(), []);
  const ids = Object.keys(amounts);
  const choosingFirst = !ids.length;
  useEffect(() => (choosingFirst ? observe() : undefined), [choosingFirst, observe]);
  const edit = () => {
    controller.current?.abort();
    setQuote(undefined);
    setDirect(undefined);
    setError("");
    setBusy(false);
    setOfferRoute(false);
  };
  const load = async (routed = false) => {
    const cached = editedQuote?.quote;
    if (cached && !routed && Number(cached.expiry) * 1000 > Date.now()) {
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
  const chooseSource = (id: string) => {
    setAmounts((previous) =>
      !pick || pick === "add"
        ? { ...previous, [id]: "" }
        : Object.fromEntries(
            Object.entries(previous).map(([key, amount]) =>
              key === pick && key !== id ? [id, ""] : [key, amount],
            ),
          ),
    );
    setPick(undefined);
    edit();
    props.onAction("token.selected");
    props.onAction("sources.changed");
  };
  const removeSource = (id: string) => {
    setAmounts((previous) =>
      Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id)),
    );
    edit();
    props.onAction("sources.changed");
  };
  if (!ids.length)
    return (
      <FundingPicker
        screen
        description={`From ${props.account.slice(0, 6)}…${props.account.slice(-4)}`}
        onHistory={props.onHistory}
        catalog={catalog}
        ids={ids}
        onChain={() => props.onAction("chain.selected")}
        onSelect={chooseSource}
        onBack={props.onBack}
      />
    );
  const warning = fundingWarning(
    ids,
    catalog.balances,
    catalog.chains,
    assetId(catalog.token.chainId, catalog.token.address),
    catalog.balancesStale,
  );
  const chain = catalog.chains.find((c) => c.chainId === catalog.token.chainId);
  const target = assetId(catalog.token.chainId, catalog.token.address);
  const directAmount =
    ids.length === 1 && ids[0] === target && /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(amounts[target])
      ? amounts[target]
      : undefined;
  const preview = editedQuote?.quote;
  const output = preview
    ? formatUnits(BigInt(preview.output.amount), catalog.token.decimals)
    : directAmount;
  const fiat = preview ? Number(preview.output.amountUsd) : undefined;
  const total = preview?.input.reduce((sum, source) => sum + Number(source.amountUsd), 0);
  const fee = preview && Number(preview.fees.fulfillmentUsd) + Number(preview.fees.depositUsd);
  return (
    <div className="nx-funding-sheet-host">
      <section className="nx-panel" inert={Boolean(pick)}>
        <style>{css}</style>
        <ScreenHeader
          title={`Deposit ${catalog.token.symbol}`}
          action={<HistoryButton onClick={props.onHistory} />}
          onBack={props.onBack}
        />
        <DepositDestination
          amount={output}
          fiat={fiat !== undefined && Number.isFinite(fiat) ? formatUsd(fiat) : undefined}
          loading={Boolean(editedQuote && !preview && !editedQuote.error)}
          label={
            props.config.appearance?.appName
              ? `${props.config.appearance.appName} receives`
              : "You receive"
          }
          symbol={catalog.token.symbol}
          tokenLogo={catalog.token.logo}
          chainName={chain?.name ?? catalog.token.chainId}
          chainLogo={chain?.logo}
        />
        <fieldset className="nx-exact-in-spend">
          <legend>
            Your Spend{" "}
            {total !== undefined && Number.isFinite(total) && (
              <span className="nx-spend-total">
                {formatUsd(total)} <small>Total</small>
              </span>
            )}
          </legend>
          <div className="nx-spend-list">
            {ids.map((id) => {
              const asset = catalog.balances.find((a) => assetId(a.chainId, a.address) === id);
              if (!asset)
                return (
                  <div className="nx-spend-unavailable" key={id}>
                    <span>This funding asset is unavailable.</span>
                    <button type="button" className="nx-secondary" onClick={() => removeSource(id)}>
                      Remove source
                    </button>
                  </div>
                );
              return (
                <SpendRow
                  key={id}
                  expanded={activeRow === id}
                  onFocus={() => setActiveRow(id)}
                  asset={asset}
                  chain={catalog.chains.find((c) => c.chainId === asset.chainId)}
                  value={amounts[id]}
                  direct={id === target && ids.length === 1}
                  onPick={() => setPick(id)}
                  onRemove={() => removeSource(id)}
                  onChange={(text) => {
                    setAmounts({ ...amounts, [id]: text });
                    edit();
                  }}
                />
              );
            })}
            <button type="button" className="nx-spend-select" onClick={() => setPick("add")}>
              Add another token{" "}
              <span className="nx-spend-plus" aria-hidden="true">
                +
              </span>
            </button>
          </div>
        </fieldset>
        <div className="nx-spend-fees">
          <span>
            Fee <strong>{fee !== undefined && Number.isFinite(fee) ? formatUsd(fee) : "—"}</strong>
          </span>
          <span>
            Max Slippage <b>Auto</b>
          </span>
        </div>
        {freshness}
        {warning && <p role="status">{warning}</p>}
        {(error || editedQuote?.error) && <p role="alert">{error || editedQuote?.error}</p>}
        <button
          type="button"
          className="nx-primary"
          disabled={
            Boolean(editedQuote && !preview && !editedQuote.error) || ids.some((id) => !amounts[id])
          }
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
      {pick && (
        <FundingPicker
          catalog={catalog}
          ids={ids}
          editing={pick === "add" ? undefined : pick}
          onChain={() => props.onAction("chain.selected")}
          onBack={() => setPick(undefined)}
          onSelect={chooseSource}
        />
      )}
    </div>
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
      observe={observeBalances}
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
