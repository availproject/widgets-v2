import type { ReactNode } from "react";
import { AnimatedAmount } from "./AnimatedAmount";
import { AssetLogo } from "./AssetLogo";
import styles from "./deposit-destination.css?inline";

export function DepositDestination({
  symbol,
  chainName,
  tokenLogo,
  chainLogo,
  children,
  label = "You receive",
  amount,
  fiat,
  loading,
}: {
  symbol: string;
  chainName: string;
  tokenLogo?: string;
  chainLogo?: string;
  children?: ReactNode;
  label?: string;
  amount?: string;
  fiat?: string;
  loading?: boolean;
}) {
  return (
    <section className="nx-destination" aria-label="Deposit destination">
      <style>{styles}</style>
      {children ?? (
        <>
          <p className="nx-destination-label">{label}</p>
          <div className="nx-receive-line" aria-busy={loading}>
            <span className="nx-receive-value">
              {loading ? (
                <span className="nx-destination-pending" role="status" aria-label="Getting quote">
                  …
                </span>
              ) : amount ? (
                <AnimatedAmount value={amount} />
              ) : (
                "—"
              )}
            </span>
            {fiat && <span className="nx-receive-usd">≈ {fiat}</span>}
          </div>
        </>
      )}
      <div className="nx-destination-meta">
        <span>
          <AssetLogo label={symbol} url={tokenLogo} />
          <strong>{symbol}</strong>
        </span>
        <span className="nx-destination-network">
          <span>on</span>
          {chainLogo && <AssetLogo label={chainName} url={chainLogo} />}
          <span>{chainName}</span>
        </span>
      </div>
    </section>
  );
}
