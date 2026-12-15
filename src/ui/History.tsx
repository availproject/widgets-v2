import { AssetLogo } from "./AssetLogo";
import styles from "./history.css?inline";
import { ExternalLink, Icon, ScreenHeader } from "./Screen";

export interface HistoryToken {
  key: string;
  symbol?: string;
  logo?: string;
  chain?: string;
  chainLogo?: string;
}

export interface HistoryEntry {
  id: string;
  method: "wallet" | "cash";
  status: string;
  time: number;
  asset?: HistoryToken;
  sources?: readonly HistoryToken[];
  amount?: string;
  minimum?: boolean;
  estimated?: boolean;
  href?: string;
}

const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

function timeLabel(time: number) {
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60_000));
  if (minutes >= 1440) return relativeTime.format(-Math.floor(minutes / 1440), "day");
  if (minutes >= 60) return relativeTime.format(-Math.floor(minutes / 60), "hour");
  return relativeTime.format(-minutes, "minute");
}

function HistoryMark({ token, cash = false }: { token?: HistoryToken; cash?: boolean }) {
  return (
    <span className="nx-history-mark" aria-hidden="true">
      {token?.symbol || token?.logo ? (
        <AssetLogo label={token.symbol ?? ""} url={token.logo} />
      ) : (
        <span className="nx-figure">
          <Icon name={cash ? "card" : "wallet"} size={19} />
        </span>
      )}
      {token?.chainLogo && (
        <span className="nx-history-chain">
          <AssetLogo label={token.chain ?? ""} url={token.chainLogo} />
        </span>
      )}
    </span>
  );
}

function HistoryCard({ entry, depositTitle }: { entry: HistoryEntry; depositTitle: string }) {
  const cash = entry.method === "cash";
  const subtitle = cash ? `${depositTitle} via Cash` : depositTitle;
  const status = entry.status;
  const tone =
    status === "fulfilled" || status === "confirmed"
      ? "positive"
      : status === "failed"
        ? "negative"
        : status === "expired"
          ? "warning"
          : "neutral";
  const date =
    entry.time > 0 && Number.isFinite(entry.time) && entry.time < 8.64e15
      ? new Date(entry.time)
      : undefined;
  return (
    <li>
      <div className="nx-entry">
        <div className="nx-history-asset">
          <HistoryMark token={entry.asset} cash={cash} />
          <div>
            <div className="nx-history-amount">
              <strong
                data-amount={entry.amount ? "" : undefined}
                title={entry.estimated ? "Estimated amount" : undefined}
              >
                {entry.minimum && <span className="nx-sr">Minimum </span>}
                {entry.estimated && "≈ "}
                {entry.amount ?? "—"}
              </strong>
              {entry.asset?.symbol && <span>{entry.asset.symbol}</span>}
            </div>
            <small className="nx-muted">{subtitle}</small>
          </div>
        </div>
        <div className="nx-entry-meta">
          <span className="nx-status" data-tone={tone}>
            {status}
          </span>
          {date && (
            <time dateTime={date.toISOString()} title={date.toLocaleString()}>
              {timeLabel(entry.time)}
            </time>
          )}
        </div>
      </div>
      {Boolean(entry.sources?.length || entry.href) && (
        <div className="nx-history-footer">
          {entry.sources?.length ? (
            <div
              className="nx-history-route"
              role="img"
              aria-label={`${entry.sources.map((source) => source.symbol ?? source.chain ?? "Token").join(", ")} to ${entry.asset?.symbol ?? "destination token"}`}
            >
              <span className="nx-history-sources">
                {entry.sources.map((source) => (
                  <HistoryMark key={source.key} token={source} />
                ))}
              </span>
              <span>→</span>
              <HistoryMark token={entry.asset} />
            </div>
          ) : null}
          {entry.href && <ExternalLink link={{ href: entry.href, label: "View" }} />}
        </div>
      )}
    </li>
  );
}

export interface HistoryIssue {
  message: string;
  retryLabel: string;
  onRetry(): void;
}

export interface HistoryProps {
  entries: readonly HistoryEntry[];
  depositTitle?: string;
  loading?: boolean;
  issues?: readonly HistoryIssue[];
  onBack: () => void;
  onMore?: () => void;
}

export function History({
  entries,
  depositTitle = "Deposit",
  loading = false,
  issues = [],
  onBack,
  onMore,
}: HistoryProps) {
  return (
    <section className="nx-panel nx-history-panel">
      <style>{styles}</style>
      <ScreenHeader title="Transaction History" onBack={onBack} />
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to focus and scroll the history, including records without links. */}
      <section className="nx-history-scroll" aria-label="Deposit history" tabIndex={0}>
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
            <HistoryCard key={entry.id} entry={entry} depositTitle={depositTitle} />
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
    </section>
  );
}
