import { formatUnits } from "viem";
import type { Quote } from "../../api/types";
import { AssetLogo } from "../../ui/AssetLogo";
import { DepositAmountInput } from "../../ui/DepositAmountInput";
import { assetId } from "../funding";
import { formatUsd, portfolioUsd } from "../portfolio-usd";
import type { FundingCatalog } from "../useFundingCatalog";

interface Props {
  catalog: FundingCatalog;
  quote?: Quote;
  value: string;
  onChange: (value: string) => void;
}

export function ExactOutAmount({ catalog, quote, value, onChange }: Props) {
  const { balances, token, chains } = catalog;
  const chain = chains.find((item) => item.chainId === token.chainId);
  const destinationId = assetId(token.chainId, token.address);
  const held = balances.find((item) => assetId(item.chainId, item.address) === destinationId);
  const total = portfolioUsd(balances, catalog.partialBalances);
  const destinationBalance = held
    ? formatUnits(BigInt(held.actualBalance), held.decimals)
    : catalog.balancesStale || catalog.partialBalances
      ? undefined
      : "0";
  const usd = quote?.output.amountUsd;
  return (
    <section className="nx-output-card" aria-label="Deposit amount">
      <div className="nx-output-line">
        <span className="nx-output-eyebrow">Deposit</span>
        <span className="nx-output-caption">
          Total Balance: <strong>{total === undefined ? "—" : formatUsd(total)}</strong>
        </span>
      </div>
      <div className="nx-output-entry">
        <DepositAmountInput
          aria-label="Amount to deposit"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={value}
          onChange={onChange}
        />
        <span
          className="nx-output-token"
          title={`${token.symbol} on ${chain?.name ?? token.chainId}`}
        >
          <span className="nx-output-logo">
            <AssetLogo label={token.symbol} url={token.logo} />
            {chain?.logo && (
              <span className="nx-output-network">
                <AssetLogo label={chain.name} url={chain.logo} />
              </span>
            )}
          </span>
          <span>{token.symbol}</span>
        </span>
      </div>
      <div className="nx-output-line nx-output-caption">
        <span>
          {usd && Number.isFinite(Number(usd))
            ? `≈ ${formatUsd(Number(usd))}`
            : (chain?.name ?? token.chainId)}
        </span>
        <span>
          Balance:{" "}
          <strong>
            {destinationBalance === undefined ? "—" : `${destinationBalance} ${token.symbol}`}
          </strong>
        </span>
      </div>
    </section>
  );
}
