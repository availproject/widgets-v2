import { useState } from "react";
import { formatUnits, type Hex } from "viem";
import type { ExecutionStep } from "../../execution/wallet";
import { Progress, type ProgressStep } from "../../ui/Progress";
import { Result } from "../../ui/Result";
import { ExternalLink } from "../../ui/Screen";
import type { CashSession } from "./api";
import styles from "./cash.css?inline";
import type { FundingPreview } from "./operations";
import type { Payment } from "./storage";

export interface StageProps {
  payment: Payment;
  landsAtWallet: boolean;
  session?: CashSession;
  error?: string;
  busy: boolean;
  step?: ExecutionStep;
  depositHash?: Hex;
  preview?: FundingPreview;
  nativeCurrency?: { decimals: number; symbol: string };
  explorerUrl?: string;
  depositRecipient?: string;
  onRecover: () => void;
  onRetry: () => void;
  onDeposit: () => void;
  onDone: () => void;
  onDiscard: () => void;
}
const progressText = {
  AWAITING_USER: "Open the provider to complete your purchase.",
  ACTION_REQUIRED: "Your provider needs more information. Reopen the payment to continue.",
  PROCESSING: "The provider is processing your payment.",
  SETTLING: "The provider is transferring the tokens to your wallet.",
  SETTLED: "Your payment provider reported settlement.",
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
  landsAtWallet,
  session,
  error,
  busy,
  step,
  explorerUrl,
  preview,
  nativeCurrency,
  depositRecipient,
  depositHash,
  onRecover,
  onRetry,
  onDeposit,
  onDone,
  onDiscard,
}: StageProps) {
  const [reconciled, setReconciled] = useState(false);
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
        cashArtwork
        status="success"
        links={receiptLink ? [receiptLink] : []}
        message={
          landsAtWallet
            ? "Your payment reached the destination wallet."
            : "Your wallet deposit was confirmed on the destination chain."
        }
        transactionHash={depositHash}
        details={[
          ...(payment.receivedLabel
            ? [{ label: "Deposit amount", value: payment.receivedLabel }]
            : []),
          { label: "Payment method", value: payment.body.paymentMethodType },
          { label: "Payment partner", value: payment.body.provider },
          {
            label: "Total charged",
            value: `${payment.body.sourceAmount} ${payment.body.sourceCurrencyCode}`,
          },
        ]}
        onDone={onDone}
      />
    );
  if (state && state in failureText)
    return (
      <Result
        cashArtwork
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
  const canRecover = !payment.sessionId && !busy;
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
      status: payment.fundingHash
        ? "complete"
        : settled && error
          ? "error"
          : !state || paying
            ? "pending"
            : "active",
      description:
        settled && session?.transaction?.destinationAmount
          ? `${session?.transaction?.destinationAmount} ${payment.asset.name}`
          : undefined,
    },
    {
      id: "deposit",
      label: landsAtWallet ? "Confirm delivery to your wallet" : "Deposit from your wallet",
      link: txLink(step?.hash),
      status: settled ? "active" : "pending",
      description:
        step?.label ??
        (settled
          ? landsAtWallet
            ? "Verify the payment receipt on the destination network."
            : "Review the funded amount and confirm the deposit in your wallet."
          : undefined),
    },
  ];
  return (
    <div className="nx-cash-stages">
      <style>{styles}</style>
      <Progress
        title="Cash deposit"
        steps={steps}
        onBack={busy ? undefined : onDone}
        summary={
          <div className="nx-cash-progress-summary">
            <span className="nx-cash-label">You Pay</span>
            <p className="nx-cash-value">
              {payment.body.sourceAmount} <small>{payment.body.sourceCurrencyCode}</small>
            </p>
          </div>
        }
      />
      <section className="nx-panel" hidden={!settled && !paying && !error && !canRecover}>
        {settled && (
          <dl className="nx-cash-summary">
            <div>
              <dt>{payment.receivedLabel ? "Received" : "Provider reports"}</dt>
              <dd>
                {payment.receivedLabel ??
                  [session?.transaction?.destinationAmount, payment.asset.name]
                    .filter(Boolean)
                    .join(" ")}
              </dd>
            </div>
            <div>
              <dt>Deposit recipient</dt>
              <dd>{depositRecipient}</dd>
            </div>
            {preview && (
              <>
                <div>
                  <dt>Est. deposit</dt>
                  <dd>{preview.amount}</dd>
                </div>
                <div>
                  <dt>{preview.complete ? "Est. network fee" : "Est. approval fee"}</dt>
                  <dd>
                    {nativeCurrency
                      ? `${formatUnits(preview.gas, nativeCurrency.decimals)} ${nativeCurrency.symbol}`
                      : `${preview.gas.toString()} wei`}
                  </dd>
                </div>
                {preview.target.toLowerCase() !== depositRecipient?.toLowerCase() && (
                  <div>
                    <dt>Transaction target</dt>
                    <dd>{preview.target}</dd>
                  </div>
                )}
              </>
            )}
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
          <div className="nx-feedback" role="alert">
            <p>{error}</p>
            {settled && !payment.fundingHash && (
              <dl className="nx-cash-summary">
                <div>
                  <dt>Payment reference</dt>
                  <dd>{payment.sessionId}</dd>
                </div>
                {session?.transaction?.txHash && (
                  <div>
                    <dt>Funding transaction</dt>
                    <dd>
                      {explorerUrl && /^0x[0-9a-f]{64}$/i.test(session.transaction.txHash) ? (
                        <ExternalLink
                          link={{
                            label: "View funding transaction",
                            href: `${explorerUrl.replace(/\/+$/, "")}/tx/${session.transaction.txHash}`,
                          }}
                        />
                      ) : (
                        session.transaction.txHash
                      )}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </div>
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
          {canRecover && (
            <button type="button" className="nx-primary" onClick={onRecover}>
              Recover this payment session
            </button>
          )}
          {canRecover && error && (
            <details>
              <summary>Unable to recover?</summary>
              <p>
                Check your provider’s activity using reference {payment.key}. Clear this local
                attempt only after confirming the purchase did not go through.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={reconciled}
                  onChange={(event) => setReconciled(event.target.checked)}
                />{" "}
                I checked with my provider
              </label>
              <button
                type="button"
                className="nx-secondary"
                disabled={!reconciled}
                onClick={onDiscard}
              >
                Clear this attempt
              </button>
            </details>
          )}
          {settled && (
            <button type="button" className="nx-primary" disabled={busy} onClick={onDeposit}>
              {busy
                ? "Checking your wallet…"
                : landsAtWallet
                  ? "Verify funding receipt"
                  : preview || payment.deposit?.transactions.deposit
                    ? "Confirm deposit in wallet"
                    : "Review wallet deposit"}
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
