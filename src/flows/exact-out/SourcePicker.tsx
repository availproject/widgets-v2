import { useMemo, useState } from "react";
import type { WidgetAction } from "../../diagnostics/actions";
import { TokenContent } from "../../ui/AssetSelector";
import { ChainSelector } from "../../ui/ChainSelector";
import { Icon } from "../../ui/Screen";
import { SelectorSheet } from "../../ui/SelectorSheet";
import selector from "../../ui/selector.css?inline";
import type { TokenOption } from "../../ui/TokenSelector";
import { assetId } from "../funding";
import { fundingOptions } from "../funding-options";
import { formatUsd } from "../portfolio-usd";
import type { FundingCatalog } from "../useFundingCatalog";
import styles from "./source-picker.css?inline";
import {
  inSourcePool,
  type PoolTab,
  poolTabs,
  type SourceSelection,
  sourceGroups,
  unifiedAmount,
} from "./source-pool";

const title = "Choose Assets to Pay with";
export function SourcePicker({
  catalog,
  selected,
  selection,
  requiredUsd,
  onApply,
  onAction,
  onBack,
}: {
  catalog: FundingCatalog;
  selected: readonly string[];
  selection: SourceSelection;
  requiredUsd?: number;
  onAction: (action: WidgetAction) => void;
  onApply: (selection: SourceSelection) => void;
  onBack: () => void;
}) {
  const [ids, setIds] = useState([...selected]);
  const [tab, setTab] = useState<PoolTab>(selection.tab);
  const [chain, setChain] = useState(selection.chain);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(40);
  const [expanded, setExpanded] = useState<string[]>([]);
  const assets = useMemo(
    () => new Map(catalog.balances.map((asset) => [assetId(asset.chainId, asset.address), asset])),
    [catalog.balances],
  );
  const options = useMemo(() => fundingOptions(catalog, [], "exact-out"), [catalog]);
  const chainIds = new Set(options.map((o) => o.chainId));
  const chains = catalog.chains
    .filter((c) => chainIds.has(c.chainId))
    .map((c) => ({ id: c.chainId, name: c.name, logoUrl: c.logo }));
  const selectedIds = new Set(ids);
  const words = query.toLowerCase().trim().split(/\s+/);
  const visible = options.filter((option) => {
    const asset = assets.get(option.id);
    const searchable = [option.symbol, option.name, option.chainName, option.address]
      .join(" ")
      .toLowerCase();
    return (
      asset &&
      (!chain || option.chainId === chain) &&
      inSourcePool(asset, tab) &&
      words.every((word) => searchable.includes(word))
    );
  });
  const groups = sourceGroups(visible, assets);
  const automaticAll = tab === "All" && !chain;
  const estimated = ids.map((id) => assets.get(id)?.valueUsd);
  const havePrices =
    !catalog.partialBalances && !catalog.balancesStale && estimated.every((usd) => usd != null);
  const covered = estimated.reduce<number>((sum, usd) => sum + (usd ?? 0), 0);
  const deficit =
    requiredUsd && Number.isFinite(requiredUsd) && havePrices && !automaticAll
      ? Math.max(0, requiredUsd - covered)
      : undefined;

  function changePool(next: PoolTab, selectedChain = chain) {
    setTab(next);
    setLimit(40);
    if (next === "Manual") return;
    if (next === "All" && !selectedChain) {
      setIds(selection.ids ? [] : [...selected]);
      return;
    }
    setIds(
      options
        .filter((option) => {
          const asset = assets.get(option.id);
          return (
            asset?.verified &&
            !option.disabledReason &&
            (!selectedChain || option.chainId === selectedChain) &&
            inSourcePool(asset, next)
          );
        })
        .map((option) => option.id),
    );
  }
  function toggle(targets: string[]) {
    const remove = targets.every((id) => selectedIds.has(id));
    setTab("Manual");
    setIds(remove ? ids.filter((id) => !targets.includes(id)) : [...new Set([...ids, ...targets])]);
    onAction("token.selected");
  }
  function tokenRow(option: TokenOption) {
    return (
      <label className="nx-selector-row">
        <TokenContent token={option} />
        <input
          type="checkbox"
          checked={selectedIds.has(option.id)}
          disabled={Boolean(option.disabledReason) && !selectedIds.has(option.id)}
          onChange={() => toggle([option.id])}
        />
      </label>
    );
  }

  return (
    <SelectorSheet title={title} onBack={onBack}>
      <style>{selector}</style>
      <style>{styles}</style>
      <div className="nx-asset-picker">
        <div className="nx-asset-controls">
          <label className="nx-asset-search">
            <Icon name="search" size={16} />
            <input
              aria-label="Search token or chain"
              placeholder="Search token or chain"
              type="search"
              autoComplete="off"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(40);
              }}
            />
          </label>
          <ChainSelector
            chains={chains}
            value={chain}
            onChange={(id) => {
              setChain(id);
              changePool(tab, id ?? "");
              onAction("chain.selected");
            }}
          />
          <button type="button" className="nx-selector-close" aria-label="Close" onClick={onBack}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <fieldset className="nx-output-tabs">
          <legend className="nx-sr">Funding asset filters</legend>
          {poolTabs.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={name === tab}
              onClick={() => changePool(name)}
            >
              {name}
            </button>
          ))}
        </fieldset>
        <div className="nx-output-selection">
          <small role="status">
            {tab === "Manual"
              ? `${ids.length} ${ids.length === 1 ? "asset" : "assets"} selected`
              : "Auto selection"}
          </small>
          {ids.length > 0 && (
            <button
              type="button"
              className="nx-link"
              onClick={() => {
                setTab("Manual");
                setIds([]);
              }}
            >
              Deselect all
            </button>
          )}
        </div>
        <section className="nx-asset-list" aria-label="Funding assets">
          {groups.length === 0 && (
            <p className="nx-selector-empty" role="status">
              {query || chain ? "No tokens match your search" : "No tokens are available"}
            </p>
          )}
          <ul className="nx-selector-list" aria-label={title}>
            {groups.slice(0, limit).map((group, index) => {
              const first = group.rows[0];
              const delay = { animationDelay: `${Math.min(index, 6) * 24}ms` };
              if (group.rows.length === 1)
                return (
                  <li key={group.key} style={delay}>
                    {tokenRow(first)}
                  </li>
                );
              const groupIds = group.rows
                .filter((row) => !row.disabledReason || selectedIds.has(row.id))
                .map((row) => row.id);
              const all = groupIds.length > 0 && groupIds.every((id) => selectedIds.has(id));
              const some = !all && groupIds.some((id) => selectedIds.has(id));
              const open = expanded.includes(group.key);
              const totalPriced = group.rows.every((row) => assets.get(row.id)?.valueUsd != null);
              return (
                <li key={group.key} style={delay}>
                  <div className="nx-selector-row nx-output-group">
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() =>
                        setExpanded(
                          open
                            ? expanded.filter((key) => key !== group.key)
                            : [...expanded, group.key],
                        )
                      }
                    >
                      <TokenContent
                        token={{
                          id: group.key,
                          symbol: group.key,
                          logoUrl: first.logoUrl,
                          chainName: "Unified balance",
                          balanceLabel: unifiedAmount(group.rows, assets, group.key),
                          fiatLabel: totalPriced ? formatUsd(group.usd) : undefined,
                        }}
                      />
                      <Icon name="right" size={16} />
                    </button>
                    <input
                      type="checkbox"
                      aria-label={`Select ${group.key} across networks`}
                      checked={all}
                      ref={(input) => {
                        if (input) input.indeterminate = some;
                      }}
                      disabled={!groupIds.length}
                      onChange={() => toggle(groupIds)}
                    />
                  </div>
                  {open && (
                    <ul className="nx-output-children" aria-label={`${group.key} by network`}>
                      {group.rows.map((option) => (
                        <li key={option.id}>{tokenRow(option)}</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          {groups.length > limit && (
            <button type="button" className="nx-secondary" onClick={() => setLimit(limit + 40)}>
              Show more tokens
            </button>
          )}
        </section>
        <footer className="nx-selector-actions">
          {Boolean(deficit && requiredUsd) && (
            <div className="nx-output-deficit" role="status">
              <span>
                Required <strong>{formatUsd(deficit ?? 0)} more</strong>
              </span>
              <progress value={covered} max={requiredUsd} aria-label="Estimated source coverage" />
            </div>
          )}
          <button
            type="button"
            className="nx-primary"
            disabled={!automaticAll && !ids.length}
            onClick={() => onApply({ ids: automaticAll ? undefined : ids, tab, chain })}
          >
            Done
          </button>
        </footer>
      </div>
    </SelectorSheet>
  );
}
