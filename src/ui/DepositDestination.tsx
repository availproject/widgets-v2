import type { ReactNode } from "react";
import { AssetLogo } from "./AssetLogo";
import styles from "./deposit-destination.css?inline";

export function DepositDestination({
  symbol,
  chainName,
  tokenLogo,
  chainLogo,
  children,
}: {
  symbol: string;
  chainName: string;
  tokenLogo?: string;
  chainLogo?: string;
  children?: ReactNode;
}) {
  return (
    <section className="nx-destination" aria-label="Deposit destination">
      <style>{styles}</style>
      {children ?? (
        <>
          <p className="nx-destination-label">Estimated deposit</p>
          <p className="nx-destination-pending" title="The amount is calculated at review.">
            <span aria-hidden="true">—</span>
            <span className="nx-sr">Amount available at review</span>
          </p>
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
