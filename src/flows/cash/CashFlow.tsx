import { useEffect, useMemo, useRef, useState } from "react";
import { keccak256, stringToHex } from "viem";
import { widgetError } from "../../api/errors";
import { type DirectOptions, directOperationId } from "../../execution/direct";
import type { ExecutionStep } from "../../execution/wallet";
import { Result } from "../../ui/Result";
import type { DepositFlowProps } from "../types";
import { createCashClient } from "./api";
import { CashForm, type Selection } from "./CashForm";
import { CashReview } from "./CashReview";
import { paymentActions } from "./operations";
import { PaymentStage } from "./PaymentStage";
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
  onBack,
  destination,
  config,
  scope,
}: Connected) {
  const api = useMemo(
    () => createCashClient(config.apiBaseUrl, config.onramp?.clientSource),
    [config.apiBaseUrl, config.onramp?.clientSource],
  );
  const store = useMemo(() => paymentStore(scope), [scope]);
  const [payment, setPayment] = useState<Payment>();
  const [selection, setSelection] = useState<Selection>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<ExecutionStep>();
  const active = useRef<AbortController | null>(null);
  const tracker = useSession(api, payment?.confirmed ? undefined : payment?.sessionId);
  const activeChain = payment?.asset.chainId;
  const explorer = useRequest(
    useMemo(
      () =>
        activeChain
          ? async (signal: AbortSignal) => {
              const chains = await client.getChains(undefined, signal);
              return chains.find((chain) => chain.chainId === activeChain)?.explorerUrl;
            }
          : undefined,
      [activeChain, client],
    ),
  );
  const { session } = tracker;
  const direct = (amount: bigint): DirectOptions => ({
    ...destination,
    provider,
    account,
    amount,
    mode: "reserve-gas",
  });
  useEffect(() => () => active.current?.abort(), []);
  const funded = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (session?.state === "SETTLED" && funded.current !== session.sessionId) {
      funded.current = session.sessionId;
      onAction("onramp.funded");
    }
  }, [session, onAction]);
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
      await run(controller.signal);
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(widgetError(reason));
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
    account,
    destination,
    session,
    selection,
    payment,
    config,
    onAction,
    direct,
    setStep,
    perform,
  });
  if (payment) {
    return (
      <PaymentStage
        explorerUrl={explorer.value}
        depositRecipient={destination.recipient}
        payment={payment}
        session={session}
        step={step}
        error={error ?? tracker.error}
        busy={busy}
        depositHash={payment.confirmed}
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
  const operation = directOperationId({
    ...dest,
    account: props.account,
    provider: props.provider,
    amount: 1n,
    mode: "reserve-gas",
  });
  const scope = keccak256(stringToHex([props.config.apiBaseUrl ?? "", operation].join("|")));
  return <Checkout key={scope} {...props} destination={dest} scope={scope} />;
}
