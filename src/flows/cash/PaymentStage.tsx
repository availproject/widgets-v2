import type { Hex } from "viem";
import type { ExecutionStep } from "../../execution/wallet";
import { ExternalLink, ScreenHeader } from "../../ui/Screen";
import type { CashSession } from "./api";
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
export function PaymentStage({
  payment,
  session,
  error,
  busy,
  depositHash,
  onRecover,
  onRetry,
  onDeposit,
  onDone,
}: StageProps) {
  const checkout = session?.widgetUrl ?? session?.fallbackWidgetUrl;
  return (
    <section className="nx-panel">
      <ScreenHeader title="Cash deposit" onBack={busy ? undefined : onDone} />
      <p role="status" className="nx-feedback">
        {depositHash ? "Deposit confirmed." : (session?.state ?? "Checking your payment…")}
      </p>
      {checkout && (session?.state === "ACTION_REQUIRED" || session?.state === "AWAITING_USER") && (
        <ExternalLink link={{ href: checkout, label: "Open payment provider" }} />
      )}
      {error && <p role="alert">{error}</p>}
      <div className="nx-actions">
        {!payment.sessionId && (
          <button type="button" className="nx-primary" disabled={busy} onClick={onRecover}>
            Recover payment session
          </button>
        )}
        {session?.state === "SETTLED" && !depositHash && (
          <button type="button" className="nx-primary" disabled={busy} onClick={onDeposit}>
            Confirm deposit in wallet
          </button>
        )}
        {payment.sessionId && error && (
          <button type="button" className="nx-secondary" disabled={busy} onClick={onRetry}>
            Check payment again
          </button>
        )}
      </div>
    </section>
  );
}
