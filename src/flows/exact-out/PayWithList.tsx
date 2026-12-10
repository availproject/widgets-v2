import { useRef } from "react";
import { formatUnits } from "viem";
import type { Balance, Chain } from "../../api/types";
import { AssetLogo } from "../../ui/AssetLogo";
import { Icon } from "../../ui/Screen";
import { formatTokenBalance } from "../funding-options";
import { formatUsd } from "../portfolio-usd";

export interface PaymentSource {
  id: string;
  symbol: string;
  asset?: Balance;
  chain?: Chain;
  chainId: string;
  units: string;
  usd?: number | null;
}

function sourceTier(source: PaymentSource) {
  const verified = source.asset?.verified !== false;
  if ((source.usd ?? 0) > 0) return verified ? 0 : 1;
  return verified ? 2 : 3;
}

function compareSources(a: PaymentSource, b: PaymentSource) {
  return (
    sourceTier(a) - sourceTier(b) ||
    (b.usd ?? 0) - (a.usd ?? 0) ||
    a.symbol.localeCompare(b.symbol) ||
    (a.chain?.name ?? a.chainId).localeCompare(b.chain?.name ?? b.chainId)
  );
}

export function PayWithList({ sources, label }: { sources: PaymentSource[]; label: string }) {
  const list = useRef<HTMLUListElement>(null);
  const scrollable = sources.length > 3;
  return (
    <div className="nx-output-list-wrap">
      <ul ref={list} className="nx-output-list" aria-label={label} data-scrollable={scrollable}>
        {[...sources]
          .sort(compareSources)
          .map(({ id, symbol, asset, chain, chainId, units, usd }) => (
            <li className="nx-output-source" key={id}>
              <span className="nx-output-logo">
                <AssetLogo label={symbol} url={asset?.logo} />
                {chain?.logo && (
                  <span className="nx-output-network">
                    <AssetLogo label={chain.name} url={chain.logo} />
                  </span>
                )}
              </span>
              <div className="nx-output-source-name">
                <strong>
                  {symbol} {asset?.verified === false && <small>Unverified</small>}
                </strong>
                <small>on {chain?.name ?? chainId}</small>
              </div>
              <div className="nx-output-required">
                <strong
                  title={
                    asset ? `${formatUnits(BigInt(units), asset.decimals)} ${symbol}` : undefined
                  }
                >
                  {asset
                    ? `${formatTokenBalance(units, asset.decimals, symbol)} ${symbol}`
                    : `${units} base units`}
                </strong>
                {usd != null && Number.isFinite(usd) && (
                  <small>{usd > 0 && usd < 0.01 ? "<$0.01" : formatUsd(usd)}</small>
                )}
              </div>
            </li>
          ))}
      </ul>
      {scrollable && (
        <button
          className="nx-output-scroll"
          type="button"
          aria-label="Scroll payment sources"
          onClick={() => {
            const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            list.current?.scrollBy({ top: 64, behavior: reduced ? "instant" : "smooth" });
          }}
        >
          <Icon name="right" size={14} />
        </button>
      )}
    </div>
  );
}
