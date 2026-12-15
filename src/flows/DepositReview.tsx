import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { Quote } from "../api/client";
import { isWalletRejection, widgetError } from "../api/errors";
import type { Hex } from "../evm";
import { activeIntentJournal } from "../execution/active-intent";
import type { DirectOptions } from "../execution/direct";
import { withDirectHistory } from "../execution/local-history";
import { executeDirectReceipt } from "../execution/receipt-fees";
import { receiptUrl } from "../execution/receipt-url";
import { RevertedTransaction } from "../execution/recovery";
import { runQuote, trackIntent } from "../execution/runner";
import type { ExecutionStep } from "../execution/wallet";
import { Progress, type ProgressStep } from "../ui/Progress";
import { Result } from "../ui/Result";
import { HistoryButton } from "../ui/Screen";
import { activityFlow as Activity } from "./activity-entry";
import { depositConfirmationStep, eventStep, pendingSteps, updateStep } from "./deposit-timeline";
import { ReceiptReference } from "./ReceiptReference";
import { ReviewAmount } from "./ReviewAmount";
import { ReviewForm } from "./ReviewForm";
import styles from "./review.css?inline";
import { ReviewDetails, SpendDisclosure } from "./review-details";
import { reviewValues } from "./review-values";
import type { DepositFlowProps } from "./types";
import type { FundingCatalog } from "./useFundingCatalog";

interface ReviewProps extends DepositFlowProps {
  quote?: Quote;
  direct?: DirectOptions;
  catalog?: FundingCatalog;
  onRefresh(): void;
  onDone?(): void;
}
interface Outcome {
  status: "pending" | "success" | "failure";
  message: string;
  trackId?: string;
  transactionHash?: Hex;
  directFee?: string;
  seconds?: number;
}
export function DepositReview({
  config,
  quote,
  direct,
  client,
  account,
  provider,
  onBack,
  onDone,
  onAction,
  onError,
  onComplete,
  onRefresh,
  catalog,
}: ReviewProps) {
  const values = useMemo(() => reviewValues({ catalog, quote, direct }), [catalog, quote, direct]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: completed signatures can be reused only within this reviewed quote, account and wallet.
  const signed = useMemo(() => new WeakMap<object, Hex>(), [quote, account, provider]);
  const [history, setHistory] = useState(false);
  const [working, setWorking] = useState(false);
  const [steps, setSteps] = useState<ProgressStep[]>([]);
  const [outcome, setOutcome] = useState<Outcome>();
  const [message, setMessage] = useState("");
  const [rejections, setRejections] = useState(0);
  const started = useRef(0);
  const active = useRef<AbortController | undefined>(undefined);
  const hasWalletEffects = useRef(false);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (!quote || working || outcome || hasWalletEffects.current) return;
    const wait = Math.max(0, Number(quote.expiry) * 1000 - Date.now());
    const timer = setTimeout(
      () => {
        onAction("quote.expired");
        onRefresh();
      },
      Math.min(wait, 2147483647),
    );
    return () => clearTimeout(timer);
  }, [quote, working, onAction, onRefresh, outcome]);
  function transactionLink(chainId: number | string | undefined, hash?: Hex) {
    if (!hash || chainId === undefined) return;
    const chain = String(chainId).replace(/^EVM_/, "");
    const base =
      catalog?.chains.find((entry) => entry.chainId === `EVM_${chain}`)?.explorerUrl ??
      (String(config.destination?.chainId) === chain ? config.destination?.explorerUrl : undefined);
    const href = receiptUrl(base, hash);
    return href ? { href, label: "View transaction" } : undefined;
  }
  async function execute(trackOnly?: string) {
    if (active.current) return;
    const controller = new AbortController();
    const signal = controller.signal;
    active.current = controller;
    setWorking(true);
    setMessage("");
    setOutcome(undefined);
    let tracking = trackOnly;
    let submitStarted = false;
    let payment: Awaited<ReturnType<typeof executeDirectReceipt>> | undefined;
    const journal = quote ? activeIntentJournal(config, account) : undefined;
    const confirmation = depositConfirmationStep(
      catalog?.token.symbol ?? config.destinationToken?.symbol,
      config.appearance?.appName,
    );
    const onStep = (event: ExecutionStep) => {
      if (quote) journal?.step(quote.quoteId, event);
      if (signal.aborted) return;
      if (event.kind === "submit") submitStarted = true;
      if (event.hash) hasWalletEffects.current = true;
      const item = eventStep(event, transactionLink(event.chainId, event.hash));
      setSteps((list) => updateStep(list, item));
      if (event.state === "waiting" && event.kind === "approval") onAction("approval.requested");
      if (event.state === "waiting" && event.kind === "permit") onAction("permit.requested");
      if (event.state === "complete" && event.kind === "intent") onAction("intent.signed");
      if (event.state === "complete" && event.kind === "native") onAction("native.sent");
    };
    try {
      if (!trackOnly) {
        started.current = Date.now();
        setSteps(pendingSteps(quote, confirmation));
      }
      if (!tracking) onAction("deposit.started");
      if (direct) {
        payment = await executeDirectReceipt(
          direct,
          signal,
          withDirectHistory(account, direct.chainId, onStep, {
            token: direct.token,
            amountLabel:
              direct.mode !== "reserve-gas" && values.output
                ? `${values.output.amount} ${values.output.symbol}`
                : undefined,
          }),
          catalog?.chains,
          config.destination?.nativeCurrency,
        );
      } else if (quote) {
        if (!tracking) {
          journal?.begin(quote.quoteId);
          const submitted = await runQuote({
            client,
            account,
            provider,
            quote,
            signed,
            onStep,
            signal,
          });
          tracking = submitted.quoteId;
          onAction("intent.submitted");
        }
        if (signal.aborted) return;
        setSteps((list) => updateStep(list, { ...confirmation, status: "active" }));
        const status = await trackIntent(
          client,
          tracking,
          () => {
            if (!signal.aborted) onAction("status.updated");
          },
          signal,
        );
        if (status.status === "fulfilled" || status.status === "expired")
          journal?.clear(quote.quoteId);
        if (status.status !== "fulfilled") {
          const failure =
            "The intent expired. Check each source transaction and its refund status in deposit history before sending funds again.";
          setOutcome({ status: "failure", message: failure });
          onError?.(failure);
          onAction("deposit.failed");
          return;
        }
      } else throw new Error("Request a new quote before continuing.");
      if (!signal.aborted) {
        setOutcome({
          status: "success",
          transactionHash: payment?.hash,
          directFee: payment?.fee,
          seconds: Math.floor((Date.now() - started.current) / 1000),
          message: direct
            ? "Your wallet confirmed the destination transaction."
            : "The Intent API confirmed your deposit was fulfilled.",
        });
        onAction("deposit.confirmed");
        onComplete?.(transactionLink(direct?.chainId, payment?.hash)?.href);
      }
    } catch (e) {
      if (signal.aborted) return;
      onError?.(widgetError(e));
      if (isWalletRejection(e)) {
        onAction("wallet.rejected");
        setRejections((n) => n + 1);
        if (rejections === 0) {
          setMessage(widgetError(e));
          return;
        }
      }
      if (tracking || submitStarted) {
        setOutcome({
          status: "pending",
          trackId: tracking ?? quote?.quoteId,
          message:
            "Submission status needs confirmation. Check the existing intent before attempting another deposit.",
        });
      } else if (e instanceof RevertedTransaction) {
        setMessage(widgetError(e));
      } else if (payment?.hash || hasWalletEffects.current) {
        setMessage(
          `${widgetError(e)} Check your wallet activity. Continuing this review reuses recorded transaction hashes.`,
        );
      } else if (isWalletRejection(e))
        setOutcome({
          status: "failure",
          message:
            "The wallet request was declined twice. Check wallet activity before starting another deposit.",
        });
      else setMessage(widgetError(e));
    } finally {
      if (!signal.aborted) setWorking(false);
      active.current = undefined;
    }
  }
  if (history)
    return (
      <Suspense fallback={<p role="status">Loading deposit history…</p>}>
        <Activity
          {...{ config, client, account, provider, onAction }}
          onBack={() => setHistory(false)}
        />
      </Suspense>
    );
  const historyAction = (
    <HistoryButton
      onClick={() => {
        onAction("history.opened");
        setHistory(true);
      }}
    />
  );
  const exactOutput = config.route === "exactOut";
  const amountSummary = (label: string, seconds?: number) => (
    <ReviewAmount
      output={values.output}
      label={label}
      seconds={seconds}
      approximate={Boolean(quote)}
    />
  );
  if (working)
    return (
      <Progress
        action={historyAction}
        summary={amountSummary(
          `${config.appearance?.appName ?? values.output?.chain ?? "Destination"} receives`,
        )}
        spend={
          <>
            <style>{styles}</style>
            <SpendDisclosure values={values} />
          </>
        }
        steps={steps}
      />
    );
  if (outcome) {
    const receipt = transactionLink(direct?.chainId, outcome.transactionHash);
    return (
      <Result
        status={outcome.status}
        message={outcome.message}
        action={historyAction}
        title={
          outcome.status === "success"
            ? "Deposit Complete"
            : outcome.status === "pending"
              ? "Deposit Pending"
              : "Deposit Failed"
        }
        summary={amountSummary(
          outcome.status === "success" && direct ? "You deposited" : "Quoted deposit",
          outcome.seconds,
        )}
        breakdown={
          <ReviewDetails
            values={values}
            direct={direct}
            directFee={outcome.directFee}
            quote={quote}
            catalog={catalog}
            exactOutput={exactOutput}
            appName={config.appearance?.appName}
            reference={
              <ReceiptReference
                link={receipt}
                hash={outcome.transactionHash}
                intentId={quote?.quoteId}
              />
            }
            receipt
            success={outcome.status === "success"}
          />
        }
        onDone={onDone ?? onBack}
        retryLabel="Check status"
        onRetry={
          outcome.trackId
            ? () => {
                onAction("retry");
                void execute(outcome.trackId);
              }
            : undefined
        }
      />
    );
  }
  return (
    <ReviewForm
      values={values}
      direct={direct}
      quote={quote}
      catalog={catalog}
      exactOutput={exactOutput}
      appName={config.appearance?.appName}
      onBack={onBack}
      history={historyAction}
    >
      {message && <p role="alert">{message}</p>}
      <button
        type="button"
        className="nx-primary"
        disabled={(!direct && !quote) || quote?.isExecutable === false}
        onClick={() => {
          if (message) onAction("retry");
          void execute();
        }}
      >
        {message ? "Try again" : "Deposit now"}
      </button>
    </ReviewForm>
  );
}
