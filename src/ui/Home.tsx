import { useId, useState } from "react";
import styles from "./home.css?inline";
import { Icon, ScreenHeader } from "./Screen";

interface HomeProps {
  title?: string;
  balanceLabel?: string;
  cashEnabled?: boolean;
  onWallet: () => void;
  onCash: () => void;
  onHistory?: () => void;
}

export function Home({
  title = "Deposit",
  balanceLabel,
  cashEnabled = false,
  onWallet,
  onCash,
  onHistory,
}: HomeProps) {
  const [method, setMethod] = useState<"wallet" | "cash" | undefined>();
  const name = useId();
  const canContinue = method === "wallet" || (method === "cash" && cashEnabled);
  return (
    <section className="nx-panel nx-home">
      <style>{styles}</style>
      <ScreenHeader
        title={title}
        description="Choose how to fund your deposit."
        action={
          onHistory && (
            <button
              type="button"
              className="nx-icon"
              aria-label="View deposit history"
              onClick={onHistory}
            >
              <Icon name="history" />
            </button>
          )
        }
      />
      <fieldset className="nx-methods">
        <legend className="nx-sr">Funding method</legend>
        <label className="nx-row nx-method">
          <input
            type="radio"
            name={name}
            checked={method === "wallet"}
            onChange={() => setMethod("wallet")}
          />
          <span className="nx-copy">
            <strong>Deposit with Wallet</strong>
            <small>
              {balanceLabel ? `Wallet balance: ${balanceLabel}` : "Use funds in your wallet"}
            </small>
          </span>
          <span className="nx-method-icon">
            <Icon name="wallet" />
          </span>
        </label>
        {cashEnabled && (
          <label className="nx-row nx-method">
            <input
              type="radio"
              name={name}
              checked={method === "cash"}
              onChange={() => setMethod("cash")}
            />
            <span className="nx-copy">
              <strong>Deposit with Cash</strong>
              <small>Buy crypto with local currency</small>
            </span>
            <span className="nx-method-icon">
              <Icon name="card" />
            </span>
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
