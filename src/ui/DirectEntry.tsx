import { formatUnits } from "viem";
import { isNativeToken } from "../execution/direct";
import type { WalletAsset } from "../execution/wallet-asset";
import { AssetLogo } from "./AssetLogo";
import { DepositAmountInput } from "./DepositAmountInput";
import { DepositDestination } from "./DepositDestination";
import css from "./direct-entry.css?inline";

export function DirectEntry({
  asset,
  token,
  logo,
  network,
  exactOut,
  value,
  setValue,
  disabled,
  appName,
  onPick,
}: {
  asset: WalletAsset;
  token: string;
  logo?: string;
  network: number;
  exactOut: boolean;
  value: string;
  setValue: (value: string) => void;
  disabled: boolean;
  appName?: string;
  onPick: (mode: "add" | "change") => void;
}) {
  const networkLabel = `Chain ${network}`;
  const balance = formatUnits(asset.balance, asset.decimals);
  const label = `Amount to deposit (${asset.symbol})`;
  const entry = (
    <DepositAmountInput
      aria-label={label}
      inputMode="decimal"
      autoComplete="off"
      disabled={disabled}
      placeholder="0"
      value={value}
      onChange={setValue}
    />
  );
  return (
    <div className="nx-direct-form">
      <style>{css}</style>
      {exactOut ? (
        <div className="nx-direct-out">
          <span>Deposit</span>
          <div>
            {entry}
            <strong>
              <AssetLogo label={asset.symbol} url={logo} />
              {asset.symbol}
            </strong>
          </div>
          <small>
            Balance: {balance} {asset.symbol}
          </small>
        </div>
      ) : (
        <DepositDestination
          amount={/^\d*\.?\d+$/.test(value) ? value : undefined}
          label={appName ? `${appName} receives` : "You receive"}
          symbol={asset.symbol}
          chainName={networkLabel}
          tokenLogo={logo}
        />
      )}
      <p className="nx-direct-label">{exactOut ? "Pay with" : "Your Spend"}</p>
      <div className="nx-direct-card">
        <div className="nx-direct-source">
          <button type="button" aria-label="Choose funding token" onClick={() => onPick("change")}>
            <AssetLogo label={asset.symbol} url={logo} />
            <span>
              <strong>{asset.symbol} ⌄</strong>
              <small>{networkLabel}</small>
            </span>
          </button>
          {exactOut ? <strong>{value || "—"}</strong> : entry}
        </div>
        <div className="nx-direct-available">
          Balance {balance} {asset.symbol}
          {!isNativeToken(token) && (
            <button type="button" disabled={disabled} onClick={() => setValue(balance)}>
              MAX
            </button>
          )}
        </div>
        <button type="button" className="nx-direct-pick" onClick={() => onPick("add")}>
          {exactOut ? "Change funding sources" : "Add another token"}{" "}
          <span aria-hidden="true">+</span>
        </button>
      </div>
    </div>
  );
}
