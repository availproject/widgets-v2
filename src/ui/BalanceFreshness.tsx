import { useEffect } from "react";
import styles from "./balance-freshness.css?inline";

export interface BalanceFreshnessStatus {
  updatedAt?: number;
  refreshing: boolean;
  stale: boolean;
  partial?: boolean;
  error?: string;
}

interface Props {
  label?: string;
  status: BalanceFreshnessStatus;
  onRefresh(): void;
  /** Subscribe for the time that the funding form or its asset selector is visible. */
  onObserve?: () => () => void;
}

const formatTime = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});

export function BalanceFreshness({ label = "Balances", status, onRefresh, onObserve }: Props) {
  useEffect(() => onObserve?.(), [onObserve]);
  const time = status.updatedAt === undefined ? undefined : new Date(status.updatedAt);
  const fresh = Boolean(
    time && !status.refreshing && !status.error && !status.stale && !status.partial,
  );
  const caption = status.refreshing
    ? "Checking…"
    : status.partial
      ? "Some balances could not be checked."
      : status.error
        ? "Refresh failed."
        : status.stale && time
          ? "May be out of date."
          : time
            ? "Up to date."
            : "Waiting for an update.";
  return (
    <div className="nx-balance-freshness" data-fresh={fresh}>
      <style>{styles}</style>
      <div
        className="nx-balance-summary"
        aria-live={status.error || status.partial ? "polite" : "off"}
      >
        <strong>{label}</strong>
        <span className={fresh ? "nx-sr" : undefined}>
          {caption}{" "}
          {time && (
            <>
              Last checked <time dateTime={time.toISOString()}>{formatTime.format(time)}</time>.
            </>
          )}
        </span>
        {status.error && !status.partial && <span>{status.error}</span>}
      </div>
      <button
        type="button"
        className="nx-refresh-balances"
        disabled={status.refreshing}
        onClick={onRefresh}
        aria-label={`Refresh ${label.toLowerCase()}`}
      >
        Refresh
      </button>
    </div>
  );
}
