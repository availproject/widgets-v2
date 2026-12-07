import { type ReactNode, useEffect, useRef, useState } from "react";
import { formatUnits } from "viem";
import { widgetError } from "../../api/errors";
import { AnimatedAmount } from "../../ui/AnimatedAmount";
import amountCss from "../../ui/deposit-destination.css?inline";
import { QuoteClock } from "../../ui/QuoteClock";
import { HistoryButton, Icon, ScreenHeader } from "../../ui/Screen";
import { DepositReview } from "../DepositReview";
import { assetId } from "../funding";
import { formatUsd } from "../portfolio-usd";
import { depositAmount } from "../quote";
import { quotedDepositUsd } from "../quoted-deposit";
import { dollarEstimate } from "../spend-value";
import type { DepositFlowProps } from "../types";
import type { FundingCatalog } from "../useFundingCatalog";
import { type Amounts, sourceAmount } from "./amounts";
import { FundingPicker } from "./FundingPicker";
import css from "./input.css?inline";
import { QuoteDetails } from "./QuoteDetails";
import { ReceiveEstimate } from "./ReceiveEstimate";
import { type DollarDraft, SpendRow } from "./SpendRow";
import { useInputReview } from "./useInputReview";
import { fundingWarning } from "./warning";

export function SpendEditor({
  props,
  catalog,
  freshness,
  balanceIssue,
  firstSource,
  onChooseFirst,
}: {
  props: DepositFlowProps;
  catalog: FundingCatalog;
  freshness: ReactNode;
  balanceIssue: boolean;
  firstSource: string;
  onChooseFirst(): void;
}) {
  const [amounts, setAmounts] = useState<Amounts>(() => ({ [firstSource]: "" }));
  const [drafts, setDrafts] = useState<Record<string, DollarDraft | null | undefined>>({});
  const [pick, setPick] = useState<string>();
  const [activeRow, setActiveRow] = useState<string | undefined>(firstSource);
  const [leaving, setLeaving] = useState<{ id: string; index: number; value: string }[]>([]);
  const exitTimers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  useEffect(() => {
    const timers = exitTimers.current;
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, []);
  const ids = Object.keys(amounts);
  const { quote, direct, busy, error, offerRoute, editedQuote, load, edit } = useInputReview(
    props,
    catalog,
    amounts,
    Boolean(pick),
  );
  const chooseSource = (id: string) => {
    if (pick !== id) {
      setDrafts((previous) =>
        Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id && key !== pick)),
      );
    }
    setAmounts((previous) =>
      pick === "add"
        ? { ...previous, [id]: "" }
        : Object.fromEntries(
            Object.entries(previous).map(([key, amount]) =>
              key === pick && key !== id ? [id, ""] : [key, amount],
            ),
          ),
    );
    setActiveRow(id);
    setLeaving((previous) => previous.filter((item) => item.id !== id));
    setPick(undefined);
    edit();
    props.onAction("token.selected");
    props.onAction("sources.changed");
  };
  const removeSource = (id: string) => {
    edit();
    props.onAction("sources.changed");
    if (ids.length === 1) onChooseFirst();
    else {
      if (activeRow === id) setActiveRow(undefined);
      if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        setLeaving((previous) => [...previous, { id, index: ids.indexOf(id), value: amounts[id] }]);
        const timer = setTimeout(() => {
          setLeaving((previous) => previous.filter((item) => item.id !== id));
          exitTimers.current.delete(timer);
        }, 350);
        exitTimers.current.add(timer);
      }
      setAmounts((previous) =>
        Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id)),
      );
    }
  };
  const warning = fundingWarning(
    ids,
    catalog.balances,
    catalog.chains,
    assetId(catalog.token.chainId, catalog.token.address),
    catalog.balancesStale,
  );
  const chain = catalog.chains.find((c) => c.chainId === catalog.token.chainId);
  const target = assetId(catalog.token.chainId, catalog.token.address);
  const isDirect = ids.length === 1 && ids[0] === target;
  const rows = ids.map((id) => {
    const asset = catalog.balances.find((entry) => assetId(entry.chainId, entry.address) === id);
    const value = amounts[id];
    let issue: string | undefined;
    if (asset && value) {
      try {
        sourceAmount(value, asset, isDirect, Boolean(catalog.balancesStale));
      } catch (cause) {
        issue = widgetError(cause);
      }
    }
    return { id, asset, value, issue };
  });
  const empty = rows.every((row) => !row.value);
  const ready = rows.every((row) => row.asset && row.value && !row.issue);
  const active = rows.find((row) => row.id === activeRow);
  const settle = Boolean(active?.value && !active.issue && !pick && !direct && !quote);
  // After a valid edit settles, the amount row returns to its compact state.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new edit or percentage restarts this delay.
  useEffect(() => {
    if (!settle) return;
    const timer = setTimeout(() => setActiveRow(undefined), 2500);
    return () => clearTimeout(timer);
  }, [settle, activeRow, amounts]);
  if (direct || quote)
    return (
      <DepositReview
        {...props}
        catalog={catalog}
        direct={direct}
        quote={quote}
        onDone={props.onBack}
        onBack={edit}
        onRefresh={() => void load(Boolean(quote))}
      />
    );
  const preview = editedQuote?.quote;
  const pending = busy || Boolean(editedQuote && !preview && !editedQuote.error);
  const output = preview
    ? formatUnits(BigInt(depositAmount(preview)), catalog.token.decimals)
    : ready && isDirect
      ? amounts[target]
      : undefined;
  const spend = rows.reduce(
    (sum, row) =>
      sum + (!row.value ? 0 : !row.asset ? NaN : (dollarEstimate(row.value, row.asset) ?? NaN)),
    0,
  );
  const total = preview
    ? preview.input.reduce((sum, source) => sum + Number(source.totalRequiredUsd), 0)
    : spend;
  const fiat = preview ? quotedDepositUsd(preview) : ready && isDirect ? spend : undefined;
  const visible = rows.map((row) => ({ ...row, exiting: false }));
  for (const entry of leaving) {
    const asset = catalog.balances.find((a) => assetId(a.chainId, a.address) === entry.id);
    if (asset && !ids.includes(entry.id))
      visible.splice(entry.index, 0, { ...entry, asset, issue: undefined, exiting: true });
  }
  const openPicker = (id: string) => {
    edit();
    setPick(id);
  };
  return (
    <div className="nx-funding-sheet-host">
      <section
        className="nx-panel nx-input-screen"
        inert={Boolean(pick)}
        data-empty-focus={Boolean(active && !active.value)}
        aria-busy={busy}
        onPointerDown={(event) => {
          if (
            active?.value &&
            !active.issue &&
            event.target instanceof Element &&
            !event.target.closest("button,input,.nx-spend-row,.nx-spend-tip")
          )
            setActiveRow(undefined);
        }}
      >
        <style>{amountCss}</style>
        <style>{css}</style>
        <div className="nx-input-card nx-editor-card">
          <ScreenHeader
            title={`Deposit ${catalog.token.symbol}`}
            onBack={onChooseFirst}
            action={
              <>
                <HistoryButton onClick={props.onHistory} />
                <details className="nx-input-balance-menu">
                  <summary aria-label="Quote validity and wallet balance">
                    <QuoteClock key={preview?.quoteId} expiry={preview?.expiry} />
                  </summary>
                  <div>{balanceIssue ? "Check the balance notice below." : freshness}</div>
                </details>
                {props.onClose && (
                  <button
                    className="nx-icon"
                    type="button"
                    aria-label="Close"
                    onClick={props.onClose}
                  >
                    <Icon name="close" size={14} />
                  </button>
                )}
              </>
            }
          />
          <ReceiveEstimate
            amount={output}
            fiat={Number.isFinite(fiat) ? fiat : undefined}
            pending={pending && !isDirect}
            highImpact={Boolean(
              preview && fiat !== undefined && total > 0 && (total - fiat) / total > 0.03,
            )}
            label={
              props.config.appearance?.appName ?? props.config.appearance?.heading ?? "Deposit"
            }
            empty={empty}
            direct={isDirect}
            token={catalog.token}
            chain={chain}
          />
          <fieldset className="nx-exact-in-spend">
            <legend>
              Your Spend{" "}
              <span className="nx-spend-total">
                <AnimatedAmount value={Number.isFinite(total) ? formatUsd(total) : "–"} />{" "}
                <small>Total</small>
              </span>
            </legend>
            <div className="nx-spend-list">
              {visible.map(({ id, asset, value, issue, exiting }) =>
                asset ? (
                  <div
                    className="nx-spend-presence"
                    key={id}
                    data-exiting={exiting}
                    inert={exiting}
                    aria-hidden={exiting || undefined}
                  >
                    <div>
                      <SpendRow
                        expanded={activeRow === id}
                        onFocus={() => setActiveRow(id)}
                        asset={asset}
                        chain={catalog.chains.find((c) => c.chainId === asset.chainId)}
                        value={value}
                        draft={drafts[id]}
                        onDraft={(draft) => setDrafts((previous) => ({ ...previous, [id]: draft }))}
                        direct={isDirect}
                        error={issue}
                        onPick={() => openPicker(id)}
                        onRemove={() => removeSource(id)}
                        onChange={(text) => {
                          setAmounts((previous) => ({ ...previous, [id]: text }));
                          edit();
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="nx-spend-unavailable" key={id}>
                    <span>This funding asset is unavailable.</span>
                    <button type="button" className="nx-secondary" onClick={() => removeSource(id)}>
                      Remove source
                    </button>
                  </div>
                ),
              )}
              {!catalog.walletOnly && (
                <button type="button" className="nx-spend-select" onClick={() => openPicker("add")}>
                  <span className="nx-spend-plus" aria-hidden="true">
                    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                      <path
                        d="M7 2.5v9M2.5 7h9"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                  Add another token
                </button>
              )}
            </div>
          </fieldset>
        </div>
        <QuoteDetails
          quote={preview}
          pending={pending && !isDirect}
          token={catalog.token}
          direct={isDirect}
        />
        {balanceIssue && freshness}
        {warning && (
          <p className="nx-input-impact" role="status">
            {warning}
          </p>
        )}
        {(error || editedQuote?.error) && (
          <p className="nx-input-error" role="alert">
            {error || editedQuote?.error}
          </p>
        )}
        <button
          type="button"
          className="nx-primary"
          disabled={!ready || pending || preview?.isExecutable === false}
          onClick={() => void load()}
        >
          {pending && <span className="nx-input-spinner" aria-hidden="true" />}
          {pending
            ? isDirect
              ? "Checking deposit…"
              : "Getting quote…"
            : error || editedQuote?.error
              ? "Retry quote"
              : ready
                ? "Deposit"
                : "Enter amount"}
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
