import { type ReactNode, useId, useState } from "react";
import { AssetLogo } from "./AssetLogo";
import { type ChainOption, ChainSelector } from "./ChainSelector";
import { HistoryButton, Icon, ScreenHeader } from "./Screen";
import { SelectorSheet } from "./SelectorSheet";
import styles from "./selector.css?inline";

export interface TokenOption {
  id: string;
  symbol: string;
  name?: string;
  chainName?: string;
  chainId?: string;
  chainLogo?: string;
  address?: string;
  logoUrl?: string;
  balanceLabel?: string;
  fiatLabel?: string;
  disabledReason?: string;
}

export interface SelectorControls {
  onSelect: (id: string) => void;
  onBack?: () => void;
  onHistory?: () => void;
  onClose?: () => void;
  onDone?: () => void;
  onRetry?: () => void;
  onMore?: () => void;
  onChain?: () => void;
  loading?: boolean;
  error?: string;
}

export interface TokenSelectorProps extends SelectorControls {
  tokens: readonly TokenOption[];
  selected?: readonly string[];
  multiple?: boolean;
  sheet?: boolean;
  title?: string;
  description?: ReactNode;
  emptyLabel?: string;
}

export function TokenContent({ token }: { token: TokenOption }) {
  return (
    <>
      <span className="nx-selector-pair">
        <AssetLogo label={token.symbol.slice(0, 1)} url={token.logoUrl} />
        {token.chainLogo && (
          <span className="nx-selector-chain-logo">
            <AssetLogo label={token.chainName ?? ""} url={token.chainLogo} />
          </span>
        )}
      </span>
      <span className="nx-selector-copy">
        <strong>{token.symbol}</strong>
        {(token.disabledReason || token.chainName || token.name) && (
          <small>{token.disabledReason ?? token.chainName ?? token.name}</small>
        )}
      </span>
      {(token.balanceLabel || token.fiatLabel) && (
        <span className="nx-selector-amount">
          <strong>{token.balanceLabel}</strong>
          {token.fiatLabel && <small>{token.fiatLabel}</small>}
        </span>
      )}
    </>
  );
}

const pageSize = 40;

export function AssetSelector({
  title = "Select token",
  description,
  tokens,
  selected = [],
  onSelect,
  multiple,
  sheet,
  onBack,
  onHistory,
  onClose,
  onDone,
  loading,
  error,
  onRetry,
  onMore,
  onChain,
  emptyLabel,
}: TokenSelectorProps) {
  const searchId = useId();
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [chain, setChain] = useState<string>();
  const chains = new Map<string, ChainOption>();
  for (const token of tokens) {
    if (token.chainId && !chains.has(token.chainId))
      chains.set(token.chainId, {
        id: token.chainId,
        name: token.chainName ?? token.chainId,
        logoUrl: token.chainLogo,
      });
  }
  const activeChain = chain && chains.has(chain) ? chain : undefined;
  const query = search.trim().toLowerCase();
  const filtered = tokens.filter(
    (token) =>
      (!activeChain || token.chainId === activeChain) &&
      [token.symbol, token.name, token.chainName, token.address]
        .join(" ")
        .toLowerCase()
        .includes(query),
  );
  const selectedIds = new Set(selected);
  const renderRow = (token: TokenOption, index: number) => {
    const checked = selectedIds.has(token.id);
    return (
      <li key={token.id} style={{ animationDelay: `${Math.min(index, 6) * 24}ms` }}>
        {multiple ? (
          <label className="nx-selector-row">
            <TokenContent token={token} />
            <input
              type="checkbox"
              disabled={Boolean(token.disabledReason)}
              checked={checked}
              onChange={() => onSelect(token.id)}
            />
          </label>
        ) : (
          <button
            type="button"
            className="nx-selector-row"
            disabled={Boolean(token.disabledReason)}
            aria-pressed={selected.length ? checked : undefined}
            onClick={() => onSelect(token.id)}
          >
            <TokenContent token={token} />
            {checked ? (
              <span className="nx-selector-check">
                <Icon name="check" size={12} />
              </span>
            ) : (
              <Icon name="right" size={16} />
            )}
          </button>
        )}
      </li>
    );
  };
  const content = (
    <div className="nx-asset-picker">
      <div className="nx-asset-controls">
        <label className="nx-asset-search" htmlFor={searchId}>
          <Icon name="search" size={16} />
          <input
            id={searchId}
            type="search"
            aria-label="Search token or chain"
            placeholder="Search token or chain"
            value={search}
            disabled={loading}
            autoComplete="off"
            onChange={(event) => {
              setSearch(event.target.value);
              setLimit(pageSize);
            }}
          />
        </label>
        {(chains.size > 0 || loading) && (
          <ChainSelector
            disabled={loading}
            chains={[...chains.values()]}
            value={activeChain}
            onChange={(id) => {
              setChain(id);
              setLimit(pageSize);
              onChain?.();
            }}
          />
        )}
        {sheet && onBack && (
          <button type="button" className="nx-selector-close" aria-label="Close" onClick={onBack}>
            <Icon name="close" size={16} />
          </button>
        )}
      </div>
      <div className="nx-asset-list" aria-busy={Boolean(loading)}>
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
        {loading && (
          <div role="status">
            <span className="nx-sr">Loading tokens…</span>
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} aria-hidden="true" className="nx-selector-skeleton">
                <i />
                <i />
                <i />
              </div>
            ))}
          </div>
        )}
        {!loading && !error && !filtered.length && (
          <p className="nx-selector-empty" role="status">
            {query || activeChain
              ? "No tokens match your search"
              : (emptyLabel ?? "No tokens are available")}
          </p>
        )}
        <ul className="nx-selector-list" aria-label={title}>
          {filtered.slice(0, limit).map(renderRow)}
        </ul>
        {filtered.length > limit ? (
          <button type="button" className="nx-secondary" onClick={() => setLimit(limit + pageSize)}>
            Show more tokens
          </button>
        ) : (
          onMore && (
            <button type="button" className="nx-secondary" disabled={loading} onClick={onMore}>
              Load more tokens
            </button>
          )
        )}
      </div>
      {multiple && onDone && (
        <div className="nx-selector-actions">
          <button type="button" className="nx-primary" onClick={onDone}>
            Done
          </button>
        </div>
      )}
    </div>
  );
  return (
    <>
      <style>{styles}</style>
      {sheet && onBack ? (
        <SelectorSheet title={title} onBack={onBack}>
          {content}
        </SelectorSheet>
      ) : (
        <section className="nx-panel nx-selector-screen">
          <ScreenHeader
            title={title}
            description={description}
            onBack={onBack}
            action={
              onClose ? (
                <button className="nx-icon" type="button" aria-label="Close" onClick={onClose}>
                  <Icon name="close" size={16} />
                </button>
              ) : (
                <HistoryButton onClick={onHistory} />
              )
            }
          />
          {content}
        </section>
      )}
    </>
  );
}
