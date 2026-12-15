import { useState } from "react";
import { formatUnits, type Hex } from "viem";
import type { ExecutionStep } from "../../execution/wallet";
import { Progress, type ProgressStep } from "../../ui/Progress";
import { Result } from "../../ui/Result";
import { ExternalLink } from "../../ui/Screen";
import type { CashSession } from "./api";
import styles from "./cash.css?inline";
import { cashCheckoutUrl } from "./checkout-window";
import type { FundingPreview } from "./operations";
import { canDiscardPayment, closedPaymentStatus } from "./recover";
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
  AWAITING_USER: "Complete the purchase in the provider tab.",
  ACTION_REQUIRED: "Your provider needs more information.",
  PROCESSING: "The provider is processing your payment.",
  SETTLING: "Tokens are on their way to your wallet.",
  SETTLED: "Your provider confirmed the purchase.",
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
  const checkout = cashCheckoutUrl(session);
  const state = session?.state;
  const closed = closedPaymentStatus(session);
  const canDiscard = canDiscardPayment(payment, session);
  const txLink = (hash?: Hex) =>
    explorerUrl && hash
      ? { label: "View transaction", href: `${explorerUrl.replace(/\/+$/, "")}/tx/${hash}` }
      : undefined;
  const receiptLink = txLink(depositHash);
  const charged = `${payment.body.sourceAmount} ${payment.body.sourceCurrencyCode}`;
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
          { label: "Total charged", value: charged },
        ]}
        onDone={onDone}
      />
    );
  if (closed)
    return (
      <Result
        cashArtwork
        status="failure"
        title={`Payment ${closed}`}
        message={error ?? "Check this payment with your provider before making another purchase."}
        details={[
          { label: "Provider", value: payment.body.provider },
          { label: "Payment reference", value: payment.sessionId ?? payment.key },
        ]}
        onRetry={canDiscard ? onDiscard : undefined}
        retryLabel="Start a new payment"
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
      description: !state ? "Checking payment…" : progressText[state as keyof typeof progressText],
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
  const txHash = session?.transaction?.txHash;
  const fundingLink =
    txHash && /^0x[0-9a-f]{64}$/i.test(txHash) ? txLink(txHash as Hex) : undefined;
  const depositFee =
    preview &&
    (nativeCurrency
      ? `${formatUnits(preview.gas, nativeCurrency.decimals)} ${nativeCurrency.symbol}`
      : `${preview.gas} wei`);
  const rows = [
    [
      payment.receivedLabel ? "Received" : "Provider reports",
      payment.receivedLabel ??
        [session?.transaction?.destinationAmount, payment.asset.name].filter(Boolean).join(" "),
    ],
    ["Deposit recipient", depositRecipient],
    ["Est. deposit", preview?.amount],
    [preview?.complete ? "Est. network fee" : "Est. approval fee", depositFee],
    [
      "Transaction target",
      preview?.target.toLowerCase() !== depositRecipient?.toLowerCase() && preview?.target,
    ],
    ["Funded wallet", payment.body.walletAddress],
    ["Network", payment.asset.chainId],
  ] as const;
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
            <p className="nx-cash-value">{charged}</p>
          </div>
        }
      />
      <section className="nx-panel" hidden={!settled && !paying && !error && !canRecover}>
        {settled && (
          <dl className="nx-cash-summary">
            {rows.map(
              ([label, value]) =>
                value && (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ),
            )}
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
                {txHash && (
                  <div>
                    <dt>Funding transaction</dt>
                    <dd>
                      {fundingLink ? (
                        <ExternalLink
                          link={{ ...fundingLink, label: "View funding transaction" }}
                        />
                      ) : (
                        txHash
                      )}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </div>
        )}
        <div className={error || settled ? "nx-actions" : undefined}>
          {paying &&
            (checkout ? (
              <ExternalLink
                className="nx-primary"
                link={{
                  href: checkout,
                  label:
                    state === "ACTION_REQUIRED"
                      ? "Continue with provider"
                      : "Open payment provider",
                }}
              />
            ) : (
              <p className="nx-feedback" role="status">
                Waiting for the provider link…
              </p>
            ))}
          {paying && canDiscard && (
            <details className="nx-cash-reset nx-disclosure">
              <summary className="nx-secondary">Start over</summary>
              <div>
                <p className="nx-feedback nx-muted">
                  Close the provider tab first. Start over only if you did not authorize payment.
                  This resets the saved checkout in this browser.
                </p>
                <button type="button" className="nx-secondary" disabled={busy} onClick={onDiscard}>
                  I didn’t pay. Start over
                </button>
              </div>
            </details>
          )}
          {canRecover && (
            <button type="button" className="nx-primary" onClick={onRecover}>
              Recover this payment session
            </button>
          )}
          {canRecover && canDiscard && error && (
            <details>
              <summary>Unable to recover?</summary>
              <p>
                Check reference {payment.key} with your provider. Clear this attempt only if the
                purchase did not go through.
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
                disabled={!reconciled || busy}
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
              Check payment status
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
