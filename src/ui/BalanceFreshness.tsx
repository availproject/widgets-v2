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

export function BalanceFreshness({ label = "Balances", status, onRefresh, onObserve }: Props) {
  useEffect(() => onObserve?.(), [onObserve]);
  const notice = status.partial ? "Some balances could not be checked." : status.error;
  return (
    <div className="nx-balance-freshness" data-fresh={!notice}>
      <style>{styles}</style>
      <div className="nx-balance-summary">
        <strong>{label}</strong>
        {notice && <span role="status">{notice}</span>}
      </div>
      <button
        type="button"
        className="nx-refresh-balances"
        onClick={onRefresh}
        aria-label={`Refresh ${label.toLowerCase()}`}
      >
        Refresh
      </button>
    </div>
  );
}
