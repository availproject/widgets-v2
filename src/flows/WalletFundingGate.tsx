import { type ReactNode, useEffect, useRef, useState } from "react";
import { formatUnits } from "viem";
import { widgetError } from "../api/errors";
import { type DirectOptions, prepareDirect } from "../execution/direct";
import { readWalletAsset, type WalletAsset } from "../execution/wallet-asset";
import { ScreenHeader } from "../ui/Screen";
import { DepositReview } from "./DepositReview";
import { parseTokenAmount } from "./funding";
import type { DepositFlowProps } from "./types";

export default function WalletFundingGate({
  children,
  ...props
}: DepositFlowProps & { children?: ReactNode }) {
  const { account, provider, config, onBack } = props;
  const [useRoute, setUseRoute] = useState(false);
  const [source, setSource] = useState<WalletAsset>();
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [direct, setDirect] = useState<DirectOptions>();
  const active = useRef<AbortController | null>(null);
  const destination = config.destination;
  const chainId = destination?.chainId;
  const token = destination?.token;
  const nativeSymbol = destination?.nativeCurrency?.symbol;
  const nativeDecimals = destination?.nativeCurrency?.decimals;
  useEffect(() => {
    if (useRoute || !chainId || !token) return;
    const controller = new AbortController();
    const signal = controller.signal;
    setChecking(true);
    const nativeCurrency =
      nativeSymbol !== undefined && nativeDecimals !== undefined
        ? { symbol: nativeSymbol, decimals: nativeDecimals }
        : undefined;
    readWalletAsset({ account, provider, signal }, { chainId, token, nativeCurrency })
      .then((asset) => {
        if (signal.aborted) return;
        setSource(asset);
        if (!asset)
          setError(
            "No destination funds were found on the currently connected network. Choose other funding assets or check your wallet network.",
          );
      })
      .catch((issue) => {
        if (!signal.aborted) setError(widgetError(issue));
      })
      .finally(() => {
        if (!signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [useRoute, chainId, token, nativeSymbol, nativeDecimals, account, provider]);
  useEffect(() => () => active.current?.abort(), []);
  if (useRoute || !destination) return children;
  const chooseRoute = () => {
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
      const amount = parseTokenAmount(text, source.decimals);
      const options = { account, provider, ...destination, amount };
      const plan = await prepareDirect({ ...options, signal });
      signal.throwIfAborted();
      if (!plan.gasEstimateComplete)
        throw new Error(
          "The wallet could not estimate the deposit contract call. Ask the app for its gas limit or choose another funding asset.",
        );
      setDirect(options);
    } catch (issue) {
      if (!signal.aborted) setError(widgetError(issue));
    } finally {
      if (!signal.aborted) setPreparing(false);
      active.current = null;
    }
  }
  if (direct && source)
    return (
      <DepositReview
        {...props}
        direct={direct}
        directUnit={source}
        onBack={backToInput}
        onRefresh={backToInput}
        onDone={onBack}
      />
    );
  return (
    <section className="nx-panel">
      <ScreenHeader
        title="Deposit from your wallet"
        description={
          source
            ? `Available on network ${chainId}: ${formatUnits(source.balance, source.decimals)} ${source.symbol}`
            : undefined
        }
        onBack={onBack}
      />
      {checking && <p role="status">Checking the destination balance in your wallet…</p>}
      {source && (
        <label className="nx-wallet-amount">
          Amount to deposit ({source.symbol})
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            inputMode="decimal"
            placeholder="0"
            disabled={preparing}
          />
        </label>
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
            disabled={preparing || !text.trim() || source.gasBalance === 0n}
          >
            {preparing ? "Checking deposit and gas…" : "Review direct deposit"}
          </button>
        )}
        <button type="button" className="nx-secondary" onClick={chooseRoute}>
          Choose other funding assets
        </button>
      </div>
    </section>
  );
}
