import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { widgetError } from "../api/errors";
import { assertDepositAmount } from "../compat/deposit-amount";
import { assertDepositDecimals } from "../compat/deposit-units";
import { type DirectOptions, prepareDirect } from "../execution/direct";
import type { WalletAsset } from "../execution/wallet-asset";
import { BalanceFreshness } from "../ui/BalanceFreshness";
import { DirectEntry } from "../ui/DirectEntry";
import { HistoryButton, ScreenHeader } from "../ui/Screen";
import { DepositReview } from "./DepositReview";
import { assetId, parseTokenAmount } from "./funding";
import type { DepositFlowProps } from "./types";
import { useWalletBalance } from "./useWalletBalance";

export default function WalletFundingGate({
  children,
  ...props
}: DepositFlowProps & { children: (seed?: DepositFlowProps["initialFunding"]) => ReactNode }) {
  const { account, provider, config, onBack } = props;
  const [seed, setSeed] = useState<DepositFlowProps["initialFunding"]>();
  const [useRoute, setUseRoute] = useState(false);
  const [error, setError] = useState("");
  const [text, setText] = useState(
    config.route === "exactOut" ? (config.prefill?.amount ?? "") : "",
  );
  const [preparing, setPreparing] = useState(false);
  const [direct, setDirect] = useState<{ options: DirectOptions; unit: WalletAsset }>();
  const active = useRef<AbortController | null>(null);
  const destination = config.destination;

  const balances = useWalletBalance(provider, account, destination, !useRoute && !direct);
  const { invalidate } = balances;
  const report = props.onAction;
  const onReviewAction = useCallback<DepositFlowProps["onAction"]>(
    (action) => {
      if (action === "deposit.confirmed") invalidate(true);
      report(action);
    },
    [report, invalidate],
  );
  const source = balances.asset;
  const checking = !balances.updatedAt && !balances.error && !source;
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (!direct && balances.updatedAt && !source && !balances.error) setUseRoute(true);
  }, [direct, balances.updatedAt, source, balances.error]);
  if (useRoute || !destination) return children(seed);
  const chooseRoute = (select?: "add" | "change") => {
    if (select && source)
      setSeed({
        id: assetId(`EVM_${destination.chainId}`, destination.token),
        amount: text,
        select,
      });
    active.current?.abort();
    setUseRoute(true);
  };
  const backToInput = () => {
    setDirect(undefined);
    setError("");
  };
  async function review() {
    if (!source || !destination || active.current) return;
    const controller = new AbortController();
    const signal = controller.signal;
    active.current = controller;
    setError("");
    setPreparing(true);
    try {
      assertDepositDecimals(source.decimals, config.destinationToken?.decimals);
      const amount = parseTokenAmount(text, source.decimals);
      assertDepositAmount(amount, source.decimals, config.validation);
      const options = { account, provider, ...destination, amount };
      const plan = await prepareDirect({ ...options, signal });
      signal.throwIfAborted();
      if (!plan.gasEstimateComplete)
        throw new Error(
          "The wallet could not estimate the deposit contract call. Ask the app for its gas limit or choose another funding asset.",
        );
      setDirect({ options, unit: source });
    } catch (issue) {
      if (!signal.aborted) {
        const message = widgetError(issue);
        setError(message);
        props.onError?.(message);
      }
    } finally {
      if (!signal.aborted) setPreparing(false);
      active.current = null;
    }
  }
  if (direct)
    return (
      <DepositReview
        {...props}
        direct={direct.options}
        directUnit={direct.unit}
        onAction={onReviewAction}
        onBack={backToInput}
        onRefresh={backToInput}
        onDone={onBack}
      />
    );
  return (
    <section className="nx-panel">
      <ScreenHeader
        title={source ? `Deposit ${source.symbol}` : "Deposit from your wallet"}
        action={<HistoryButton onClick={props.onHistory} />}
        onBack={onBack}
      />
      {checking && <p role="status">Checking the destination balance in your wallet…</p>}
      {source && (
        <DirectEntry
          asset={source}
          token={destination.token}
          logo={config.destinationToken?.logo}
          network={destination.chainId}
          exactOut={config.route === "exactOut"}
          value={text}
          setValue={setText}
          disabled={preparing}
          appName={config.appearance?.appName}
          onPick={chooseRoute}
        />
      )}
      {(source || balances.error) && (
        <BalanceFreshness status={balances} onRefresh={balances.refresh} label="Wallet balance" />
      )}
      {source?.gasBalance === 0n && (
        <p role="alert">
          Add native currency on this network for the transaction fee, or choose other funding
          assets.
        </p>
      )}
      {error && (
        <p className="nx-feedback" role="alert">
          {error}
        </p>
      )}
      <div className="nx-actions">
        {source && (
          <button
            type="button"
            className="nx-primary"
            onClick={() => void review()}
            disabled={
              preparing || !text.trim() || source.balance === 0n || source.gasBalance === 0n
            }
          >
            {preparing ? "Checking deposit and gas…" : "Review direct deposit"}
          </button>
        )}
        {balances.error && (
          <button type="button" className="nx-secondary" onClick={() => chooseRoute()}>
            Choose other funding assets
          </button>
        )}
      </div>
    </section>
  );
}
