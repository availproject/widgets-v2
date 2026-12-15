import { useEffect, useId, useState } from "react";
import { FundingLogos } from "./FundingLogos";
import styles from "./home.css?inline";
import { HistoryButton, Icon, ScreenHeader } from "./Screen";

const balanceDescription =
  "USD value of supported holdings available for funding after native gas reserves.";

interface HomeProps {
  title?: string;
  balanceLabel?: string;
  balanceLoading?: boolean;
  cashEnabled?: boolean;
  onWallet: () => void;
  onCash: () => void;
  onHistory?: () => void;
  onChangeToken?: () => void;
  selectedMethod?: "wallet" | "cash";
  onMethodChange?: (method: "wallet" | "cash") => void;
  opening?: boolean;
  feedback?: string;
}

export function Home({
  title = "Deposit",
  balanceLabel,
  balanceLoading = false,
  cashEnabled = false,
  onWallet,
  onCash,
  onHistory,
  onChangeToken,
  selectedMethod,
  onMethodChange,
  opening,
  feedback,
}: HomeProps) {
  const [localMethod, setLocalMethod] = useState<"wallet" | "cash">();
  const method = onMethodChange ? selectedMethod : localMethod;
  const select = onMethodChange ?? setLocalMethod;
  const name = useId();
  const canContinue = method === "wallet" || (method === "cash" && cashEnabled);

  useEffect(() => {
    if (!cashEnabled) setLocalMethod((selected) => (selected === "cash" ? undefined : selected));
  }, [cashEnabled]);

  return (
    <section className="nx-panel nx-home">
      <style>{styles}</style>
      <ScreenHeader
        title={title}
        description="Select a funding method"
        action={<HistoryButton onClick={onHistory} />}
      />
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
            disabled={opening}
            aria-labelledby={`${name}-wallet`}
            aria-describedby={`${name}-balance ${name}-balance-description`}
            checked={method === "wallet"}
            onChange={() => select("wallet")}
          />
          <span className="nx-method-copy">
            <strong id={`${name}-wallet`}>Deposit with Wallet</strong>
            <small className="nx-method-balance" id={`${name}-balance`} title={balanceDescription}>
              Wallet balance:{" "}
              {balanceLoading ? (
                <span className="nx-method-loading">
                  <span className="nx-sr">Loading</span>
                </span>
              ) : (
                (balanceLabel ?? "—")
              )}
            </small>
            <span className="nx-sr" id={`${name}-balance-description`}>
              {balanceDescription}
            </span>
          </span>
          <FundingLogos method="wallet" />
        </label>
        {cashEnabled && (
          <label className="nx-method">
            <input
              type="radio"
              name={name}
              disabled={opening}
              aria-labelledby={`${name}-cash`}
              aria-describedby={`${name}-payments`}
              checked={method === "cash"}
              onChange={() => select("cash")}
            />
            <span className="nx-method-copy">
              <strong id={`${name}-cash`}>Deposit with Cash</strong>
              <small id={`${name}-payments`}>Card, Apple Pay, Bank Transfer</small>
            </span>
            <FundingLogos method="cash" />
          </label>
        )}
      </fieldset>
      {feedback && (
        <p className="nx-feedback" role="alert">
          {feedback}
        </p>
      )}
      <div className="nx-actions">
        <button
          type="button"
          className="nx-primary"
          disabled={!canContinue || opening}
          aria-busy={opening || undefined}
          onClick={method === "cash" ? onCash : onWallet}
        >
          Continue
        </button>
      </div>
    </section>
  );
}
