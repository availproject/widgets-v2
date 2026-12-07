import type { Chain, Token } from "../../api/client";
import { AnimatedAmount } from "../../ui/AnimatedAmount";
import { AssetLogo } from "../../ui/AssetLogo";
import { formatUsd } from "../portfolio-usd";
import { DetailsTip } from "./QuoteDetails";

function displayAmount(value: string) {
  const [whole, fraction = ""] = value.split(".");
  if (whole.length >= 7) {
    const places = whole.length >= 10 ? 9 : 6;
    const mark = places === 9 ? "B" : "M";
    const tenth = whole.slice(-places)[0];
    return whole.slice(0, -places) + (tenth === "0" ? "" : `.${tenth}`) + mark;
  }
  const cents = fraction.slice(0, 3).replace(/0+$/, "");
  return cents ? `${whole}.${cents}` : whole;
}

export function ReceiveEstimate({
  label,
  token,
  chain,
  amount,
  fiat,
  pending,
  highImpact,
  empty,
  direct,
}: {
  label: string;
  token: Token;
  chain?: Chain;
  amount?: string;
  fiat?: number;
  pending: boolean;
  highImpact: boolean;
  empty: boolean;
  direct: boolean;
}) {
  const compact = amount === undefined ? undefined : displayAmount(amount);
  const text = compact === undefined ? (empty ? "~0.00" : "–") : `${direct ? "" : "~"}${compact}`;
  const value = (
    <span className="nx-input-receive-value">
      <AnimatedAmount value={text} />
    </span>
  );
  return (
    <section className="nx-input-receive" aria-label="Deposit destination">
      <p>{label} receives</p>
      <div className="nx-input-estimate" aria-busy={pending}>
        {pending ? (
          <span className="nx-spend-shimmer nx-receive-shimmer" />
        ) : (
          <>
            {amount && compact && /[MB]$/.test(compact) ? (
              <DetailsTip label="Exact receive amount" trigger={value}>
                {amount} {token.symbol}
              </DetailsTip>
            ) : (
              value
            )}
            {(fiat !== undefined || empty) && (
              <span className="nx-input-receive-usd">
                <AnimatedAmount value={`≈ ${formatUsd(fiat ?? 0)}`} />
              </span>
            )}
          </>
        )}
      </div>
      <div className="nx-input-destination-meta">
        {pending ? (
          <span role="status">
            <i />
            Finding the best route...
          </span>
        ) : (
          <>
            <AssetLogo label={token.symbol} url={token.logo} />
            {token.symbol}
            <span>on</span>
            <AssetLogo label={chain?.name ?? token.chainId} url={chain?.logo} />
            {chain?.name ?? token.chainId}
          </>
        )}
      </div>
      {highImpact && (
        <p className="nx-input-impact" role="status">
          High price impact. You may receive less than expected.
        </p>
      )}
    </section>
  );
}
