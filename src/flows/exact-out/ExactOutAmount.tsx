import { type CSSProperties, useState } from "react";
import type { Quote } from "../../api/types";
import type { DepositDestinationToken } from "../../config";
import { AssetLogo } from "../../ui/AssetLogo";
import { DepositAmountInput } from "../../ui/DepositAmountInput";
import amountStyles from "../../ui/deposit-destination.css?inline";
import { Icon } from "../../ui/Screen";
import { assetId } from "../funding";
import { formatTokenBalance } from "../funding-options";
import { formatUsd, summarizePortfolioUsd } from "../portfolio-usd";
import { dollarEstimate, tokenFromDollars } from "../spend-value";
import type { FundingCatalog } from "../useFundingCatalog";
import { portfolioPortionUsd } from "./amount-shortcut";

interface Props {
  catalog?: FundingCatalog;
  configuredToken?: DepositDestinationToken;
  quote?: Quote;
  value: string;
  onChange: (value: string) => void;
  onChangeDestination?: () => void;
  onRefresh?: () => void;
}

export function ExactOutAmount({
  catalog,
  configuredToken,
  quote,
  value,
  onChange,
  onChangeDestination,
  onRefresh,
}: Props) {
  const token = catalog?.token ?? configuredToken;
  const symbol = token?.symbol ?? "Token";
  const chain = catalog?.chains.find((item) => item.chainId === catalog.token.chainId);
  const held = catalog?.balances.find(
    (item) =>
      assetId(item.chainId, item.address) === assetId(catalog.token.chainId, catalog.token.address),
  );
  const portfolio = catalog && summarizePortfolioUsd(catalog.balances, catalog.partialBalances);
  const [dollars, setDollars] = useState<{ value: string; usd: number; available: string }>();
  const [selectedPercent, setPercent] = useState<number>();
  const priced =
    held && held.valueUsd !== null && held.valueUsd > 0 && BigInt(held.usableBalance) > 0n;
  const usdMode = Boolean(
    priced && dollars && dollars.usd === held.valueUsd && dollars.available === held.usableBalance,
  );
  const setUnitAmount = (next: string, usd: boolean) => {
    if (usd && priced && held.valueUsd !== null) {
      setDollars({ value: next, usd: held.valueUsd, available: held.usableBalance });
      onChange(tokenFromDollars(next, held));
    } else {
      setDollars(undefined);
      onChange(next);
    }
  };
  const quotedUsd = quote?.output.amountUsd;
  const fiat =
    !value || Number(value) === 0
      ? 0
      : priced
        ? dollarEstimate(value, held)
        : quotedUsd
          ? Number(quotedUsd)
          : undefined;
  const displayFiat =
    fiat === undefined || !Number.isFinite(fiat) ? "—" : fiat === 0 ? "$0" : formatUsd(fiat);
  const walletBalance = held
    ? formatTokenBalance(held.actualBalance, held.decimals, held.symbol)
    : !catalog || catalog.balancesStale || catalog.partialBalances
      ? undefined
      : "0";
  const destinationName = chain ? `${symbol} on ${chain.name}` : symbol;
  const displayAmount = usdMode ? (dollars?.value ?? "") : value;
  const digits = displayAmount.split(".")[0].length;
  const separators = Math.max(0, Math.floor((digits - 1) / 3));
  const columns = Math.max(1, displayAmount.length + separators + Number(usdMode));
  const tokenContents = (
    <>
      <AssetLogo label={symbol} url={token?.logo ?? held?.logo} />
      <strong>{symbol}</strong>
      {chain && (
        <>
          <span>on</span>
          <AssetLogo label={chain.name} url={chain.logo} />
          <span>{chain.name}</span>
        </>
      )}
      {onChangeDestination && <Icon name="right" size={14} />}
    </>
  );
  return (
    <section className="nx-output-amount" aria-label="Deposit amount">
      <style>{amountStyles}</style>
      <div className="nx-destination">
        <p className="nx-destination-label">Amount to deposit</p>
        <div className="nx-receive-line">
          <div
            className="nx-receive-value nx-output-entry"
            style={{ "--nx-output-columns": columns } as CSSProperties}
          >
            {usdMode && <span aria-hidden="true">$</span>}
            <DepositAmountInput
              aria-label={usdMode ? "Amount to deposit in US dollars" : "Amount to deposit"}
              placeholder="0"
              size={columns}
              value={displayAmount}
              onChange={(next) => {
                setPercent(undefined);
                setUnitAmount(next, usdMode);
              }}
            />
          </div>
          <button
            className="nx-output-mode"
            type="button"
            disabled={!priced}
            aria-label={`Enter amount in ${usdMode ? symbol : "US dollars"}`}
            onClick={() => {
              if (!priced || held.valueUsd === null) return;
              if (usdMode) setDollars(undefined);
              else
                setDollars({
                  value: fiat ? String(Number(fiat.toFixed(8))) : "",
                  usd: held.valueUsd,
                  available: held.usableBalance,
                });
            }}
          >
            ≈ {usdMode ? `${value || "0"} ${symbol}` : displayFiat}
            {priced && " ↕"}
          </button>
        </div>
        {onChangeDestination ? (
          <button
            type="button"
            className="nx-destination-meta nx-output-token"
            aria-label={`Change deposit token, ${destinationName}`}
            onClick={onChangeDestination}
          >
            {tokenContents}
          </button>
        ) : (
          <span className="nx-destination-meta nx-output-token">{tokenContents}</span>
        )}
      </div>
      <div className="nx-output-balance">
        <button
          className="nx-output-refresh"
          type="button"
          onClick={onRefresh}
          disabled={!onRefresh}
          aria-label="Refresh balances"
          title="Refresh balances"
        >
          Total balance{" "}
          <strong>
            {portfolio?.total === undefined ? "—" : formatUsd(portfolio.total)}
            {portfolio?.total !== undefined && portfolio.partial && " (partial)"}
          </strong>
        </button>
        <span>
          Balance:{" "}
          <strong>
            {usdMode && held?.valueUsd != null
              ? formatUsd(held.valueUsd)
              : walletBalance === undefined
                ? "—"
                : `${walletBalance} ${symbol}`}
          </strong>
        </span>
      </div>
      <fieldset className="nx-output-percent">
        <legend className="nx-sr">Percentage of total funding balance</legend>
        {[25, 50, 75, 100].map((percent) => {
          const usd =
            !portfolio || portfolio.partial || catalog?.balancesStale
              ? undefined
              : portfolioPortionUsd(portfolio.total, percent, usdMode);
          const amount = usd && priced ? tokenFromDollars(usd, held) : "";
          return (
            <button
              type="button"
              key={percent}
              aria-pressed={selectedPercent === percent}
              disabled={!amount || amount === "0"}
              onClick={() => {
                if (usd === undefined) return;
                setPercent(percent);
                setUnitAmount(usdMode ? usd : amount, usdMode);
              }}
            >
              {percent === 100 ? "MAX" : `${percent}%`}
            </button>
          );
        })}
      </fieldset>
    </section>
  );
}
