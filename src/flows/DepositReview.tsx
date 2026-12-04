import { useEffect, useRef, useState } from "react";
import type { Quote } from "../api/client";
import { isWalletRejection, widgetError } from "../api/errors";
import type { Hex } from "../evm";
import { activeIntentJournal } from "../execution/active-intent";
import type { DirectOptions } from "../execution/direct";
import { directOperationId, executeDirect } from "../execution/direct";
import { withDirectHistory } from "../execution/local-history";
import { receiptUrl } from "../execution/receipt-url";
import { createRecoveryStore, RevertedTransaction } from "../execution/recovery";
import { runQuote, trackIntent } from "../execution/runner";
import type { ExecutionStep } from "../execution/wallet";
import type { AssetUnit } from "../execution/wallet-asset";
import { Progress, type ProgressStep } from "../ui/Progress";
import { Result } from "../ui/Result";
import { ScreenHeader } from "../ui/Screen";
import { ReviewAmount } from "./ReviewAmount";
import { ReviewDetails } from "./review-details";
import type { DepositFlowProps } from "./types";
import type { FundingCatalog } from "./useFundingCatalog";

interface ReviewProps extends DepositFlowProps {
  quote?: Quote;
  direct?: DirectOptions;
  directUnit?: AssetUnit;
  catalog?: FundingCatalog;
  onRefresh(): void;
  onDone?(): void;
}
interface Outcome {
  status: "pending" | "success" | "failure";
  message: string;
  trackId?: string;
  transactionHash?: Hex;
}
export function DepositReview({
  config,
  quote,
  direct,
  directUnit,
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
  const [working, setWorking] = useState(false);
  const [steps, setSteps] = useState<ProgressStep[]>([]);
  const [outcome, setOutcome] = useState<Outcome>();
  const [message, setMessage] = useState("");
  const [rejections, setRejections] = useState(0);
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
    let directHash: Hex | undefined;
    const journal = quote ? activeIntentJournal(config, account) : undefined;
    const onStep = (event: ExecutionStep) => {
      if (quote) journal?.step(quote.quoteId, event);
      if (signal.aborted) return;
      if (event.kind === "submit") submitStarted = true;
      if (event.hash) hasWalletEffects.current = true;
      const chain = String(event.chainId ?? "").replace(/^EVM_/, "");
      const item: ProgressStep = {
        id: [event.kind, chain, event.label].join("/"),
        label: event.label,
        status: event.state === "complete" ? "complete" : "active",
        description:
          event.state === "confirming" ? "Waiting for the transaction receipt." : undefined,
        link: transactionLink(event.chainId, event.hash),
      };
      setSteps((list) => [...list.filter((s) => s.id !== item.id), item]);
      if (event.state === "waiting" && event.kind === "approval") onAction("approval.requested");
      if (event.state === "waiting" && event.kind === "permit") onAction("permit.requested");
      if (event.state === "complete" && event.kind === "intent") onAction("intent.signed");
      if (event.state === "complete" && event.kind === "native") onAction("native.sent");
    };
    try {
      if (!tracking) onAction("deposit.started");
      if (direct) {
        const store = createRecoveryStore(directOperationId(direct));
        directHash = await executeDirect({
          ...direct,
          signal,
          onStep: withDirectHistory(account, direct.chainId, onStep),
          checkpoint: store.read(),
          saveCheckpoint: store.save,
        });
        store.clear();
      } else if (quote) {
        if (!tracking) {
          journal?.begin(quote.quoteId);
          const submitted = await runQuote({ client, account, provider, quote, onStep, signal });
          tracking = submitted.quoteId;
          onAction("intent.submitted");
        }
        const status = await trackIntent(
          client,
          tracking,
          (s) => {
            if (signal.aborted) return;
            onAction("status.updated");
            setSteps((list) => [
              ...list.filter((row) => row.id !== "status"),
              {
                id: "status",
                label: "Tracking deposit",
                description: s.substatus || s.status,
                status: "active",
              },
            ]);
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
          transactionHash: directHash,
          message: direct
            ? "Your wallet confirmed the destination transaction."
            : "The Intent API confirmed your deposit was fulfilled.",
        });
        onAction("deposit.confirmed");
        onComplete?.(transactionLink(direct?.chainId, directHash)?.href);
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
      } else if (directHash || hasWalletEffects.current) {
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
  const amountSummary = (label: string) => (
    <ReviewAmount
      quote={quote}
      direct={direct}
      directUnit={directUnit}
      catalog={catalog}
      label={label}
    />
  );
  if (working)
    return (
      <Progress
        summary={amountSummary("Deposit amount")}
        steps={
          steps.length
            ? steps
            : [{ id: "wallet", status: "active", label: "Checking wallet and network" }]
        }
      />
    );
  if (outcome) {
    const receipt = transactionLink(direct?.chainId, outcome.transactionHash);
    return (
      <Result
        {...outcome}
        summary={amountSummary(
          outcome.status === "success" && direct ? "You deposited" : "Reviewed deposit",
        )}
        links={receipt ? [receipt] : undefined}
        details={quote ? [{ label: "Intent ID", value: quote.quoteId }] : undefined}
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
    <section className="nx-panel">
      <ScreenHeader title="Review deposit" onBack={onBack} />
      {amountSummary("You deposit")}
      <ReviewDetails directUnit={directUnit} quote={quote} direct={direct} catalog={catalog} />
      {direct?.call && (
        <p className="nx-muted">
          Your wallet may ask you to approve the token before calling the deposit contract.
        </p>
      )}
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
        Confirm deposit
      </button>
    </section>
  );
}
