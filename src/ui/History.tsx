import styles from "./history.css?inline";
import { type ExplorerLink, ExternalLink, Icon, ScreenHeader } from "./Screen";

export interface HistoryEntry {
  id: string;
  title: string;
  status: string;
  amountLabel?: string;
  dateLabel?: string;
  description?: string;
  tone?: "neutral" | "positive" | "warning" | "negative";
  links?: readonly ExplorerLink[];
}

export interface HistoryProps {
  entries: readonly HistoryEntry[];
  loading?: boolean;
  error?: string;
  onBack: () => void;
  onRetry?: () => void;
  onMore?: () => void;
}

export function History({
  entries,
  loading = false,
  error,
  onBack,
  onRetry,
  onMore,
}: HistoryProps) {
  return (
    <section className="nx-panel">
      <style>{styles}</style>
      <ScreenHeader title="Deposit history" onBack={onBack} />
      {error && (
        <div className="nx-feedback" role="alert">
          {error}
          {onRetry && (
            <button type="button" className="nx-secondary" onClick={onRetry}>
              Try again
            </button>
          )}
        </div>
      )}
      {!entries.length && !loading && !error && (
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
              <div className="nx-copy">
                <strong>{entry.title}</strong>
                {entry.description && <small>{entry.description}</small>}
                {entry.dateLabel && <small>{entry.dateLabel}</small>}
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
          <button type="button" className="nx-secondary" onClick={onMore} disabled={loading}>
            Load more deposits
          </button>
        </div>
      )}
    </section>
  );
}
