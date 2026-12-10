import type { Chain, Token } from "../../api/client";
import { AnimatedAmount } from "../../ui/AnimatedAmount";
import { AssetLogo } from "../../ui/AssetLogo";
import { DetailsTip } from "../../ui/DetailsTip";
import { formatUsd } from "../portfolio-usd";
import { displayDepositAmount } from "../quoted-deposit";

function displayAmount(value: string) {
  const [whole, fraction = ""] = value.split(".");
  if (whole.length >= 7) {
    const places = whole.length >= 10 ? 9 : 6;
    const scaled = `${whole.slice(0, -places)}.${whole.slice(-places)}${fraction}`;
    return displayDepositAmount(scaled) + (places === 9 ? "B" : "M");
  }
  return displayDepositAmount(value);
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
