import { formatUnits } from "viem";
import type { Quote } from "../api/types";
import type { DirectOptions } from "../execution/direct";
import type { AssetUnit } from "../execution/wallet-asset";
import { DepositDestination } from "../ui/DepositDestination";
import { formatUsd } from "./portfolio-usd";
import type { FundingCatalog } from "./useFundingCatalog";

export function ReviewAmount({
  quote,
  direct,
  directUnit,
  catalog,
  label,
}: {
  quote?: Quote;
  direct?: DirectOptions;
  directUnit?: AssetUnit;
  catalog?: FundingCatalog;
  label: string;
}) {
  const unit = directUnit ?? catalog?.token;
  if (!unit || !(direct || quote)) return null;
  const chainId = direct ? `EVM_${direct.chainId}` : quote?.output.chainId;
  const chain = catalog?.chains.find((c) => c.chainId === chainId);
  const fiat = quote ? Number(quote.output.amountUsd) : undefined;
  const amount = direct?.amount ?? BigInt(quote?.output.amount ?? 0);
  return (
    <DepositDestination
      label={label}
      amount={formatUnits(amount, unit.decimals)}
      fiat={fiat !== undefined && Number.isFinite(fiat) ? formatUsd(fiat) : undefined}
      symbol={unit.symbol}
      tokenLogo={catalog?.token.logo}
      chainName={chain?.name ?? `Chain ${chainId?.replace(/^EVM_/, "")}`}
      chainLogo={chain?.logo}
    />
  );
}
