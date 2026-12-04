import type { Hex } from "viem";
import type { ExecutionStep } from "../../execution/wallet";
import { Progress, type ProgressStep } from "../../ui/Progress";
import { Result } from "../../ui/Result";
import { ExternalLink } from "../../ui/Screen";
import type { CashSession } from "./api";
import styles from "./cash.css?inline";
import type { Payment } from "./storage";

export interface StageProps {
  payment: Payment;
  session?: CashSession;
  error?: string;
  busy: boolean;
  step?: ExecutionStep;
  depositHash?: Hex;
  explorerUrl?: string;
  depositRecipient?: string;
  onRecover: () => void;
  onRetry: () => void;
  onDeposit: () => void;
  onDone: () => void;
}
const progressText = {
  AWAITING_USER: "Open the provider to complete your purchase.",
  ACTION_REQUIRED: "Your provider needs more information. Reopen the payment to continue.",
  PROCESSING: "The provider is processing your payment.",
  SETTLING: "The provider is transferring the tokens to your wallet.",
  SETTLED: "Your provider confirmed delivery to your wallet.",
} as const;
const failureText = {
  FAILED:
    "Your provider reported a failed payment. Check the payment with your provider before making another purchase.",
  CANCELLED:
    "Your provider cancelled the payment. Check with the provider if your payment method was charged.",
  REFUNDED:
    "Your provider marked this payment as refunded. Check the refund with the payment provider.",
} as const;
export function PaymentStage({
  payment,
  session,
  error,
  busy,
  step,
  explorerUrl,
  depositRecipient,
  depositHash,
  onRecover,
  onRetry,
  onDeposit,
  onDone,
}: StageProps) {
  const checkout = session?.widgetUrl ?? session?.fallbackWidgetUrl;
  const state = session?.state;
  const txLink = (hash?: Hex) =>
    explorerUrl && hash
      ? { label: "View transaction", href: `${explorerUrl.replace(/\/+$/, "")}/tx/${hash}` }
      : undefined;
  const receiptLink = txLink(depositHash);
  if (depositHash)
    return (
      <Result
        status="success"
        links={receiptLink ? [receiptLink] : []}
        message="Your wallet deposit was confirmed on the destination chain."
        details={[{ label: "Transaction", value: depositHash }]}
        onDone={onDone}
      />
    );
  if (state && state in failureText)
    return (
      <Result
        status="failure"
        title={
          state === "REFUNDED"
            ? "Payment refunded"
            : state === "CANCELLED"
              ? "Payment cancelled"
              : "Payment failed"
        }
        message={failureText[state as keyof typeof failureText]}
        details={[
          { label: "Provider", value: payment.body.provider },
          { label: "Payment reference", value: payment.sessionId ?? payment.key },
        ]}
        onDone={onDone}
      />
    );
  const settled = state === "SETTLED";
  const paying = state === "ACTION_REQUIRED" || state === "AWAITING_USER";
  const steps: ProgressStep[] = [
    {
      id: "purchase",
      label: "Pay your provider",
      status: !state || paying ? "active" : "complete",
      description: !state
        ? "Checking the payment session…"
        : progressText[state as keyof typeof progressText],
    },
    {
      id: "receive",
      label: "Receive tokens in your wallet",
      status: settled ? "complete" : !state || paying ? "pending" : "active",
      description:
        settled && session?.transaction?.destinationAmount
          ? `${session?.transaction?.destinationAmount} ${payment.asset.name}`
          : undefined,
    },
    {
      id: "deposit",
      label: "Deposit from your wallet",
      link: txLink(step?.hash),
      status: settled ? "active" : "pending",
      description:
        step?.label ??
        (settled ? "Review the funded amount and confirm the deposit in your wallet." : undefined),
    },
  ];
  return (
    <div>
      <Progress title="Cash deposit" steps={steps} onBack={busy ? undefined : onDone} />
      <section className="nx-panel">
        <style>{styles}</style>
        {settled && (
          <dl className="nx-cash-summary">
            <div>
              <dt>Received</dt>
              <dd>
                {session?.transaction?.destinationAmount} {payment.asset.name}
              </dd>
            </div>
            <div>
              <dt>Deposit recipient</dt>
              <dd>{depositRecipient}</dd>
            </div>
            <div>
              <dt>Funded wallet</dt>
              <dd>{payment.body.walletAddress}</dd>
            </div>
            <div>
              <dt>Network</dt>
              <dd>{payment.asset.chainId}</dd>
            </div>
          </dl>
        )}
        {error && (
          <p className="nx-feedback" role="alert">
            {error}
          </p>
        )}
        <div className="nx-actions">
          {paying && !checkout && (
            <p className="nx-feedback" role="status">
              The provider has not supplied a checkout link. Keep this payment open or check again
              later.
            </p>
          )}
          {paying && checkout && (
            <ExternalLink
              link={{
                href: checkout,
                label:
                  state === "ACTION_REQUIRED" ? "Continue with provider" : "Open payment provider",
              }}
            />
          )}
          {!payment.sessionId && !busy && (
            <button type="button" className="nx-primary" onClick={onRecover}>
              Recover this payment session
            </button>
          )}
          {settled && (
            <button type="button" className="nx-primary" disabled={busy} onClick={onDeposit}>
              {busy ? "Waiting for wallet confirmation…" : "Confirm deposit in wallet"}
            </button>
          )}
          {error && payment.sessionId && !settled && (
            <button type="button" className="nx-secondary" disabled={busy} onClick={onRetry}>
              Check payment status again
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
