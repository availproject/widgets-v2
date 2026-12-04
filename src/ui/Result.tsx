import type { Hex } from "../evm";
import { ReceiptHash } from "./ReceiptHash";
import styles from "./result.css?inline";
import { type ExplorerLink, ExternalLink, Icon } from "./Screen";

export interface ResultProps {
  status: "success" | "failure" | "pending";
  title?: string;
  message: string;
  details?: readonly { label: string; value: string }[];
  links?: readonly ExplorerLink[];
  transactionHash?: Hex;
  onDone: () => void;
  onRetry?: () => void;
  retryLabel?: string;
}

const presentation = {
  success: { title: "Deposit complete", icon: "check" },
  failure: { title: "Deposit needs attention", icon: "alert" },
  pending: { title: "Deposit pending", icon: "clock" },
} as const;

export function Result({
  status,
  title,
  message,
  details = [],
  links = [],
  transactionHash,
  onDone,
  onRetry,
  retryLabel = "Try again",
}: ResultProps) {
  const display = presentation[status];
  return (
    <section className="nx-panel">
      <style>{styles}</style>
      <div
        className="nx-outcome"
        data-outcome={status}
        role={status === "failure" ? "alert" : "status"}
      >
        <span className="nx-result-mark">
          <Icon name={display.icon} size={26} />
        </span>
        <h2>{title ?? display.title}</h2>
        <p>{message}</p>
      </div>
      {details.length > 0 && (
        <dl className="nx-details">
          {details.map((detail) => (
            <div key={detail.label}>
              <dt>{detail.label}</dt>
              <dd>{detail.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {transactionHash && <ReceiptHash hash={transactionHash} />}
      {links.length > 0 && (
        <div className="nx-result-links">
          {links.map((link) => (
            <ExternalLink key={link.href} link={link} />
          ))}
        </div>
      )}
      <div className="nx-actions">
        {onRetry && (
          <button type="button" className="nx-primary" onClick={onRetry}>
            {retryLabel}
          </button>
        )}
        <button type="button" className={onRetry ? "nx-secondary" : "nx-primary"} onClick={onDone}>
          Done
        </button>
      </div>
    </section>
  );
}
