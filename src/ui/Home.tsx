import { useEffect, useId, useState } from "react";
import { FundingLogos } from "./FundingLogos";
import styles from "./home.css?inline";
import { Icon, ScreenHeader } from "./Screen";

interface HomeProps {
  title?: string;
  balanceLabel?: string;
  balanceLoading?: boolean;
  cashEnabled?: boolean;
  onWallet: () => void;
  onCash: () => void;
  onChangeToken?: () => void;
}

export function Home({
  title = "Deposit",
  balanceLabel,
  balanceLoading = false,
  cashEnabled = false,
  onWallet,
  onCash,
  onChangeToken,
}: HomeProps) {
  const [method, setMethod] = useState<"wallet" | "cash">();
  const name = useId();
  const canContinue = method === "wallet" || (method === "cash" && cashEnabled);

  useEffect(() => {
    if (!cashEnabled) setMethod((selected) => (selected === "cash" ? undefined : selected));
  }, [cashEnabled]);

  return (
    <section className="nx-panel nx-home">
      <style>{styles}</style>
      <ScreenHeader title={title} description="Select a funding method" />
      {onChangeToken && (
        <button type="button" className="nx-token-change" onClick={onChangeToken}>
          Change deposit token <Icon name="right" size={16} />
        </button>
      )}
      <fieldset className="nx-methods">
        <legend className="nx-sr">Funding method</legend>
        <label className="nx-method">
          <input
            type="radio"
            name={name}
            aria-labelledby={`${name}-wallet`}
            aria-describedby={`${name}-balance`}
            checked={method === "wallet"}
            onChange={() => setMethod("wallet")}
          />
          <span className="nx-method-copy">
            <strong id={`${name}-wallet`}>Deposit with Wallet</strong>
            <small className="nx-method-balance" id={`${name}-balance`}>
              Wallet balance:{" "}
              {balanceLoading ? (
                <span className="nx-method-loading">
                  <span className="nx-sr">Loading</span>
                </span>
              ) : (
                (balanceLabel ?? "—")
              )}
            </small>
          </span>
          <FundingLogos method="wallet" />
        </label>
        {cashEnabled && (
          <label className="nx-method">
            <input
              type="radio"
              name={name}
              aria-labelledby={`${name}-cash`}
              aria-describedby={`${name}-payments`}
              checked={method === "cash"}
              onChange={() => setMethod("cash")}
            />
            <span className="nx-method-copy">
              <strong id={`${name}-cash`}>Deposit with Cash</strong>
              <small id={`${name}-payments`}>Card, Apple Pay, Bank Transfer</small>
            </span>
            <FundingLogos method="cash" />
          </label>
        )}
      </fieldset>
      <div className="nx-actions">
        <button
          type="button"
          className="nx-primary"
          disabled={!canContinue}
          onClick={method === "cash" ? onCash : onWallet}
        >
          Continue
        </button>
      </div>
    </section>
  );
}
