import { useId, useState } from "react";
import { Icon, ScreenHeader } from "./Screen";
import styles from "./selector.css?inline";

export interface SelectorOption {
  id: string;
  label: string;
  description?: string;
  trailing?: string;
  logoUrl?: string;
  keywords?: string;
  disabledReason?: string;
}

export interface SelectorControls {
  onSelect: (id: string) => void;
  onBack?: () => void;
  onDone?: () => void;
  onRetry?: () => void;
  onMore?: () => void;
  loading?: boolean;
  error?: string;
}

interface SelectorProps extends SelectorControls {
  title: string;
  noun: "tokens" | "chains";
  options: SelectorOption[];
  selected: readonly string[];
  multiple?: boolean;
}

const pageSize = 40;

function AssetLogo({ label, url }: { label: string; url?: string }) {
  const [failed, setFailed] = useState<string>();
  return (
    <span className="nx-figure nx-asset-logo" aria-hidden="true">
      {url?.startsWith("https://") && url !== failed ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(url)}
        />
      ) : (
        label.slice(0, 2).toUpperCase()
      )}
    </span>
  );
}

export function AssetSelector({
  title,
  noun,
  options,
  selected,
  onSelect,
  multiple = false,
  onBack,
  onDone,
  loading,
  error,
  onRetry,
  onMore,
}: SelectorProps) {
  const searchId = useId();
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const query = search.trim().toLowerCase();
  const filtered = query
    ? options.filter((option) =>
        [option.id, option.label, option.description, option.keywords].some((value) =>
          value?.toLowerCase().includes(query),
        ),
      )
    : options;
  const selectedIds = new Set(selected);
  return (
    <section className="nx-panel">
      <style>{styles}</style>
      <ScreenHeader title={title} onBack={onBack} />
      <div className="nx-search">
        <Icon name="search" size={18} />
        <label className="nx-sr" htmlFor={searchId}>
          Search {noun}
        </label>
        <input
          type="search"
          id={searchId}
          placeholder={`Search ${noun}`}
          value={search}
          autoComplete="off"
          onChange={(event) => {
            setSearch(event.target.value);
            setLimit(pageSize);
          }}
        />
      </div>
      {error && (
        <div role="alert" className="nx-feedback">
          {error}
          {onRetry && (
            <button className="nx-secondary" type="button" onClick={onRetry}>
              Try again
            </button>
          )}
        </div>
      )}
      <ul className="nx-list nx-selector-list" aria-label={title} aria-busy={Boolean(loading)}>
        {filtered.slice(0, limit).map((option) => {
          const checked = selectedIds.has(option.id);
          const body = (
            <>
              <AssetLogo label={option.label} url={option.logoUrl} />
              <span className="nx-copy">
                <strong>{option.label}</strong>
                {(option.disabledReason || option.description) && (
                  <small>{option.disabledReason || option.description}</small>
                )}
              </span>
              {option.trailing && <span className="nx-trailing nx-amount">{option.trailing}</span>}
            </>
          );
          return (
            <li key={option.id}>
              {multiple ? (
                <label className="nx-row nx-option">
                  {body}
                  <input
                    type="checkbox"
                    disabled={Boolean(option.disabledReason)}
                    checked={checked}
                    onChange={() => onSelect(option.id)}
                  />
                </label>
              ) : (
                <button
                  type="button"
                  className="nx-row nx-option"
                  disabled={Boolean(option.disabledReason)}
                  aria-pressed={checked}
                  onClick={() => onSelect(option.id)}
                >
                  {body}
                  {checked && <Icon name="check" size={18} />}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {loading && (
        <p className="nx-feedback nx-muted" role="status">
          Loading {noun}…
        </p>
      )}
      {!loading && !error && !filtered.length && (
        <p className="nx-feedback nx-muted" role="status">
          {query ? `No ${noun} match your search.` : `No ${noun} are available.`}
        </p>
      )}
      <div className="nx-actions">
        {filtered.length > limit ? (
          <button type="button" className="nx-secondary" onClick={() => setLimit(limit + pageSize)}>
            Show more {noun}
          </button>
        ) : (
          onMore && (
            <button type="button" className="nx-secondary" disabled={loading} onClick={onMore}>
              Load more {noun}
            </button>
          )
        )}
        {multiple && onDone && (
          <button type="button" className="nx-primary" onClick={onDone}>
            Done
          </button>
        )}
      </div>
    </section>
  );
}
