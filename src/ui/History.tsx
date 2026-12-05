import styles from "./history.css?inline";
import { type ExplorerLink, ExternalLink, Icon, ScreenHeader } from "./Screen";

export interface HistoryEntry {
  id: string;
  title: string;
  method?: "wallet" | "cash";
  status: string;
  amountLabel?: string;
  dateLabel?: string;
  description?: string;
  tone?: "neutral" | "positive" | "warning" | "negative";
  links?: readonly ExplorerLink[];
}

export interface HistoryIssue {
  message: string;
  retryLabel: string;
  onRetry(): void;
}

export interface HistoryProps {
  entries: readonly HistoryEntry[];
  loading?: boolean;
  issues?: readonly HistoryIssue[];
  onBack: () => void;
  onMore?: () => void;
}

export function History({ entries, loading = false, issues = [], onBack, onMore }: HistoryProps) {
  return (
    <section className="nx-panel nx-history-panel">
      <style>{styles}</style>
      <ScreenHeader title="Deposit history" onBack={onBack} />
      {issues.map((issue) => (
        <div className="nx-feedback" role="alert" key={issue.retryLabel}>
          {issue.message}
          <button type="button" className="nx-secondary" onClick={issue.onRetry}>
            {issue.retryLabel}
          </button>
        </div>
      ))}
      {!entries.length && !loading && !issues.length && (
        <div className="nx-history-empty">
          <span className="nx-figure">
            <Icon name="history" />
          </span>
          <h3>No deposits yet</h3>
          <p className="nx-muted">Your deposits will appear here.</p>
        </div>
      )}
      <ol className="nx-list nx-history" aria-label="Deposits" aria-busy={loading}>
        {entries.map((entry) => (
          <li key={entry.id}>
            <div className="nx-entry">
              <div className="nx-history-asset">
                {entry.method && (
                  <span className="nx-history-icon" aria-hidden="true">
                    <Icon name={entry.method === "cash" ? "card" : "wallet"} />
                  </span>
                )}
                <div className="nx-copy">
                  <strong>{entry.title}</strong>
                  {entry.description && (
                    <small className="nx-reference" title={entry.description}>
                      {entry.description}
                    </small>
                  )}
                  {entry.dateLabel && <small>{entry.dateLabel}</small>}
                </div>
              </div>
              <div className="nx-entry-meta">
                {entry.amountLabel && <strong className="nx-amount">{entry.amountLabel}</strong>}
                <span className="nx-status" data-tone={entry.tone ?? "neutral"}>
                  {entry.status}
                </span>
              </div>
            </div>
            {entry.links?.map((link) => (
              <ExternalLink key={link.href} link={link} />
            ))}
          </li>
        ))}
      </ol>
      {loading && (
        <p className="nx-feedback nx-muted" role="status">
          Loading deposits…
        </p>
      )}
      {onMore && (
        <div className="nx-actions">
          <button type="button" className="nx-secondary" onClick={onMore}>
            Load more deposits
          </button>
        </div>
      )}
    </section>
  );
}
