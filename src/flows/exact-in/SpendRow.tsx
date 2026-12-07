import { useState } from "react";
import { formatUnits } from "viem";
import type { Balance, Chain } from "../../api/types";
import { isNativeToken } from "../../evm";
import { AssetLogo } from "../../ui/AssetLogo";
import { DepositAmountInput } from "../../ui/DepositAmountInput";
import { formatUsd } from "../portfolio-usd";
import { dollarEstimate, tokenFromDollars } from "../spend-value";

export function SpendRow({
  asset,
  chain,
  value,
  onChange,
  onPick,
  onRemove,
  direct,
  expanded,
  onFocus,
}: {
  asset: Balance;
  chain?: Chain;
  value: string;
  onChange: (value: string) => void;
  onPick: () => void;
  onRemove: () => void;
  direct: boolean;
  expanded: boolean;
  onFocus: () => void;
}) {
  const [dollarEdit, setDollarEdit] = useState<{
    text: string;
    available: string;
    usd: number | null;
  }>();
  // When the price basis changes, show the exact token units reviewed by the wallet.
  const usdInput =
    dollarEdit?.available === asset.usableBalance && dollarEdit?.usd === asset.valueUsd
      ? dollarEdit.text
      : undefined;
  const setUsd = (text?: string) =>
    setDollarEdit(
      text === undefined
        ? undefined
        : { text, available: asset.usableBalance, usd: asset.valueUsd },
    );
  const network = chain?.name ?? asset.chainId;
  const fiat = dollarEstimate(value, asset);
  const priced = Number(asset.valueUsd) > 0 && BigInt(asset.usableBalance) > 0n;
  const inDollars = priced && usdInput !== undefined;
  const max = BigInt(
    direct && !isNativeToken(asset.address) ? asset.actualBalance : asset.usableBalance,
  );
  const change = (text: string) => {
    if (inDollars) {
      setUsd(text);
      onChange(tokenFromDollars(text, asset));
    } else {
      setUsd(undefined);
      onChange(text);
    }
  };
  return (
    <div className="nx-spend-row" data-expanded={expanded}>
      <button
        type="button"
        className="nx-spend-asset"
        aria-label={`Change ${asset.symbol} on ${network}`}
        onClick={onPick}
      >
        <span className="nx-spend-icon">
          <AssetLogo label={asset.symbol} url={asset.logo} />
          {chain?.logo && (
            <span>
              <AssetLogo label={network} url={chain.logo} />
            </span>
          )}
        </span>
        <span className="nx-copy">
          <strong>
            {asset.symbol} <span aria-hidden="true">⌄</span>
          </strong>
          <small>{network}</small>
        </span>
      </button>
      <div className="nx-spend-editor">
        <DepositAmountInput
          aria-label={
            inDollars
              ? `US dollars of ${asset.symbol} on ${network}`
              : `Amount of ${asset.symbol} on ${network}`
          }
          value={inDollars ? (usdInput ?? "") : value}
          inputMode="decimal"
          autoComplete="off"
          onFocus={onFocus}
          placeholder={inDollars ? "$0" : "0"}
          onChange={change}
        />
        {priced && (
          <button
            type="button"
            aria-label={`Enter ${asset.symbol} in ${inDollars ? "tokens" : "US dollars"}`}
            onClick={() =>
              setUsd(
                inDollars ? undefined : fiat === undefined ? "" : String(Number(fiat.toFixed(8))),
              )
            }
          >
            {inDollars
              ? `${value || "0"} ${asset.symbol}`
              : fiat === undefined
                ? "USD"
                : formatUsd(fiat)}{" "}
            ⇄
          </button>
        )}
      </div>
      <button
        type="button"
        className="nx-spend-remove"
        aria-label={`Remove ${asset.symbol} on ${network}`}
        onClick={onRemove}
      >
        ×
      </button>
      <div className="nx-row-expanded">
        <div>
          <span>
            Balance {formatUnits(BigInt(asset.actualBalance), asset.decimals)} {asset.symbol}
          </span>
          {[20, 50, 100].map((percent) => (
            <button
              type="button"
              key={percent}
              onClick={() => {
                const requested = (BigInt(asset.actualBalance) * BigInt(percent)) / 100n;
                const portion = requested < max ? requested : max;
                const next = formatUnits(portion, asset.decimals);
                setUsd(undefined);
                onChange(next);
              }}
            >
              {percent === 100 ? "MAX" : `${percent}%`}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
