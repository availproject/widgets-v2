import { useEffect, useId, useRef } from "react";
import { formatUnits } from "viem";
import type { Balance, Chain } from "../../api/types";
import { isNativeToken } from "../../evm";
import { AnimatedAmount } from "../../ui/AnimatedAmount";
import { AssetLogo } from "../../ui/AssetLogo";
import { DepositAmountInput } from "../../ui/DepositAmountInput";
import { formatTokenBalance } from "../funding-options";
import { formatUsd } from "../portfolio-usd";
import { dollarEstimate, tokenFromDollars } from "../spend-value";

export interface DollarDraft {
  text: string;
  available: string;
  usd: number | null;
}

export function SpendRow({
  asset,
  chain,
  value,
  draft,
  onDraft,
  onChange,
  onPick,
  onRemove,
  direct,
  expanded,
  onFocus,
  error,
}: {
  asset: Balance;
  chain?: Chain;
  value: string;
  draft?: DollarDraft | null;
  onDraft(draft: DollarDraft | null): void;
  onChange(value: string): void;
  onPick(): void;
  onRemove(): void;
  direct: boolean;
  expanded: boolean;
  onFocus(): void;
  error?: string;
}) {
  const field = useRef<HTMLDivElement>(null);
  const errorId = useId();
  const priced = Number(asset.valueUsd) > 0 && BigInt(asset.usableBalance) > 0n;
  // Keep the original dollar text through review. A changed price basis reveals the
  // unchanged token units instead of silently repricing a previous instruction.
  const usdInput =
    draft === undefined && priced && !value
      ? ""
      : draft?.available === asset.usableBalance && draft?.usd === asset.valueUsd
        ? draft.text
        : undefined;
  const setUsd = (text?: string) =>
    onDraft(
      text === undefined ? null : { text, available: asset.usableBalance, usd: asset.valueUsd },
    );
  const cashBalance = dollarEstimate(
    formatUnits(BigInt(asset.actualBalance), asset.decimals),
    asset,
  );
  const network = chain?.name ?? asset.chainId;
  const fiat = dollarEstimate(value, asset);
  const inDollars = priced && usdInput !== undefined;
  const max = BigInt(
    direct && !isNativeToken(asset.address) ? asset.actualBalance : asset.usableBalance,
  );
  const text = inDollars ? usdInput : value;
  const secondary = inDollars
    ? `≈ ${value || "0.00"} ${asset.symbol}`
    : `≈ ${fiat === undefined && value ? "–" : formatUsd(fiat ?? 0)}`;
  const change = (next: string) => {
    const fraction = next.split(".")[1];
    if (fraction && fraction.length > (inDollars ? 2 : asset.decimals)) return;
    if (inDollars) {
      setUsd(next);
      onChange(tokenFromDollars(next, asset));
    } else onChange(next);
  };
  useEffect(() => {
    if (expanded) field.current?.querySelector("input")?.focus({ preventScroll: true });
  }, [expanded]);

  return (
    <div className="nx-spend-row" data-expanded={expanded} data-invalid={Boolean(error)}>
      <button
        type="button"
        className="nx-spend-asset"
        aria-label={`Change ${asset.symbol} on ${network}`}
        onClick={onPick}
      >
        <span className="nx-spend-icon">
          <AssetLogo label={asset.symbol} url={asset.logo} />
          <span>
            <AssetLogo label={network} url={chain?.logo} />
          </span>
        </span>
        <span className="nx-copy">
          <strong>
            {asset.symbol}{" "}
            <svg aria-hidden="true" viewBox="0 0 12 12" width="12" height="12">
              <path
                d="m3 4.5 3 3 3-3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </strong>
          <small>{network}</small>
        </span>
      </button>
      <div className="nx-spend-editor" ref={field}>
        <div className="nx-source-amount" data-empty={!text} data-usd={inDollars}>
          {inDollars && <span aria-hidden="true">$</span>}
          <DepositAmountInput
            aria-label={
              inDollars
                ? `US dollars of ${asset.symbol} on ${network}`
                : `Amount of ${asset.symbol} on ${network}`
            }
            value={text}
            onFocus={onFocus}
            onClick={onFocus}
            placeholder="0"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            onChange={change}
          />
        </div>
        {priced && (
          <div className="nx-source-units">
            <AnimatedAmount value={secondary} />
            <button
              type="button"
              aria-label={`Enter ${asset.symbol} in ${inDollars ? "tokens" : "US dollars"}`}
              aria-pressed={inDollars}
              onClick={() => {
                setUsd(
                  inDollars ? undefined : fiat === undefined ? "" : String(Number(fiat.toFixed(2))),
                );
                onFocus();
              }}
            >
              ↕
            </button>
          </div>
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
      <div className="nx-row-expanded" inert={!expanded && !error}>
        <div>
          <div className="nx-spend-shortcuts">
            <span>
              Balance:{" "}
              {inDollars
                ? formatUsd(cashBalance ?? 0)
                : `${formatTokenBalance(asset.actualBalance, asset.decimals, asset.symbol)} ${asset.symbol}`}
            </span>
            {[20, 50, 100].map((percent) => (
              <button
                type="button"
                key={percent}
                onClick={() => {
                  const requested = (BigInt(asset.actualBalance) * BigInt(percent)) / 100n;
                  const portion = requested < max ? requested : max;
                  const next = formatUnits(portion, asset.decimals);
                  const usd = dollarEstimate(next, asset);
                  if (inDollars && usd !== undefined) {
                    // A percentage chooses exact base units. Preserve those units when showing rounded fiat.
                    setUsd(usd.toFixed(2));
                  }
                  onChange(next);
                }}
              >
                {percent === 100 ? "MAX" : `${percent}%`}
              </button>
            ))}
          </div>
          {error && (
            <p className="nx-input-error" id={errorId} role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
