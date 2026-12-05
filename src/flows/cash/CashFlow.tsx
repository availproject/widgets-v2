import { useEffect, useMemo, useRef, useState } from "react";
import { keccak256, stringToHex } from "viem";
import { widgetError } from "../../api/errors";
import { type DirectOptions, directOperationId, isNativeToken } from "../../execution/direct";
import { recordLocalDeposit } from "../../execution/local-history";
import type { ExecutionStep } from "../../execution/wallet";
import { Result } from "../../ui/Result";
import type { DepositFlowProps } from "../types";
import { type CashRequest, createCashClient } from "./api";
import { CashForm, type Selection } from "./CashForm";
import { CashReview } from "./CashReview";
import { type FundingPreview, paymentActions } from "./operations";
import { PaymentStage } from "./PaymentStage";
import { paymentError, recoverPayment } from "./recover";
import { type Payment, paymentStore } from "./storage";
import { useRequest } from "./useRequest";
import { useSession } from "./useSession";

type Connected = DepositFlowProps & {
  destination: NonNullable<DepositFlowProps["config"]["destination"]>;
  scope: string;
};
function Checkout({
  account,
  provider,
  client,
  onAction,
  onError,
  onComplete,
  onBack,
  destination,
  config,
  scope,
}: Connected) {
  const api = useMemo(
    () => createCashClient(config.apiBaseUrl, config.onramp?.clientSource),
    [config.apiBaseUrl, config.onramp?.clientSource],
  );
  const walletNativePayout =
    !destination.call &&
    destination.recipient.toLowerCase() === account.toLowerCase() &&
    isNativeToken(destination.token);
  const store = useMemo(() => paymentStore(scope, walletNativePayout), [scope, walletNativePayout]);
  const [restored] = useState(() =>
    recoverPayment(store.read, account, {
      chainId: `EVM_${destination.chainId}`,
      token: destination.token,
    }),
  );
  const [payment, setPayment] = useState<Payment | undefined>(restored.payment);
  const [selection, setSelection] = useState<Selection>();
  const [draft, setDraft] = useState<CashRequest>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<ExecutionStep>();
  const [preview, setPreview] = useState<FundingPreview>();
  const active = useRef<AbortController | null>(null);
  const tracker = useSession(api, payment?.confirmed ? undefined : payment?.sessionId);
  const activeChain = payment?.asset.chainId;
  const destinationChain = useRequest(
    useMemo(
      () =>
        activeChain
          ? async (signal: AbortSignal) => {
              const chains = await client.getChains(undefined, signal);
              return chains.find((chain) => chain.chainId === activeChain);
            }
          : undefined,
      [activeChain, client],
    ),
  );
  const { session } = tracker;
  const failed = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (
      !session ||
      !["FAILED", "REFUNDED", "CANCELLED"].includes(session.state) ||
      failed.current === session.sessionId
    )
      return;
    failed.current = session.sessionId;
    recordLocalDeposit(account, {
      id: session.sessionId,
      kind: "cash",
      chainId: String(destination.chainId),
      status: "failed",
    });
    onError?.(
      `The payment provider reported ${session.state.toLowerCase()}. Check the payment reference before trying again.`,
    );
    onAction("onramp.failed");
  }, [session, account, destination.chainId, onAction, onError]);
  const direct = (amount: bigint): DirectOptions => ({
    ...destination,
    provider,
    account,
    amount,
    mode: "reserve-gas",
  });
  useEffect(() => () => active.current?.abort(), []);
  function persist(value: Payment) {
    store.save(value);
    setPayment(value);
  }
  async function perform(stage: "onramp" | "deposit", run: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      if (navigator.locks) {
        await navigator.locks.request(
          `nexus-widget.cash.${scope}`,
          { ifAvailable: true },
          async (lock) => {
            if (!lock)
              throw new Error(
                "This cash deposit is open in another tab. Finish the current step there.",
              );
            await run(controller.signal);
          },
        );
      } else {
        await run(controller.signal);
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        const message = paymentError(reason) ?? widgetError(reason);
        setError(message);
        onError?.(message);
        onAction(stage === "onramp" ? "onramp.failed" : "deposit.failed");
      }
    } finally {
      if (active.current === controller) active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const { openSession, start, deposit } = paymentActions({
    api,
    store,
    persist,
    setPayment,
    onComplete,
    explorerUrl: destinationChain.value?.explorerUrl ?? destination.explorerUrl,
    account,
    destination,
    session,
    selection,
    payment,
    config,
    onAction,
    direct,
    setStep,
    preview,
    setPreview,
    perform,
  });
  if (restored.error)
    return (
      <Result
        status="failure"
        title="Payment recovery unavailable"
        message={restored.error}
        onDone={onBack}
      />
    );
  if (payment) {
    return (
      <PaymentStage
        explorerUrl={destinationChain.value?.explorerUrl}
        preview={preview}
        nativeCurrency={destinationChain.value?.nativeCurrency}
        landsAtWallet={
          !destination.call && destination.recipient.toLowerCase() === account.toLowerCase()
        }
        depositRecipient={destination.recipient}
        payment={payment}
        session={session}
        step={step}
        error={error ?? tracker.error}
        busy={busy}
        depositHash={payment.confirmed}
        onDiscard={() => {
          store.clear();
          setPayment(undefined);
          setSelection(undefined);
          setDraft(undefined);
          setError(undefined);
        }}
        onRecover={() => void perform("onramp", (signal) => openSession(payment, signal))}
        onRetry={() => {
          onAction("retry");
          setError(undefined);
          tracker.retry();
        }}
        onDeposit={deposit}
        onDone={() => {
          if (
            payment.confirmed ||
            (session && ["FAILED", "CANCELLED", "REFUNDED"].includes(session.state))
          )
            store.clear();
          onBack();
        }}
      />
    );
  }
  if (selection)
    return (
      <CashReview
        api={api}
        selection={selection}
        busy={busy}
        error={error}
        onStart={start}
        onBack={() => {
          setDraft(selection.request);
          setSelection(undefined);
          setError(undefined);
        }}
      />
    );
  return (
    <CashForm
      api={api}
      account={account}
      destination={destination}
      onBack={onBack}
      draft={draft}
      onReview={setSelection}
    />
  );
}

export default function CashFlow(props: DepositFlowProps) {
  const dest = props.config.destination;
  if (!dest || !props.config.onramp?.enabled)
    return (
      <Result
        status="failure"
        message="This app has not configured a cash deposit destination."
        onDone={props.onBack}
      />
    );
  // The documented builder receives an actual deposit amount only. Its fixed target and asset
  // identify a cash checkout before the payment provider quotes or settles an amount.
  const operation = props.config.destinationToken
    ? [
        "host-deposit",
        props.account.toLowerCase(),
        dest.chainId,
        dest.token.toLowerCase(),
        dest.recipient.toLowerCase(),
      ].join("/")
    : directOperationId({
        ...dest,
        account: props.account,
        provider: props.provider,
        amount: 1n,
        mode: "reserve-gas",
      });
  const scope = keccak256(stringToHex([props.config.apiBaseUrl ?? "", operation].join("|")));
  return <Checkout key={scope} {...props} destination={dest} scope={scope} />;
}
