import { formatUnits } from "viem";
import type { Quote } from "../api/types";
import type { DirectOptions } from "../execution/direct";
import { sameToken } from "./funding";
import { formatUsd } from "./portfolio-usd";
import { depositAmount } from "./quote";
import { quotedDepositUsd } from "./quoted-deposit";
import { dollarEstimate } from "./spend-value";
import type { FundingCatalog } from "./useFundingCatalog";

export interface ReviewData {
  quote?: Quote;
  direct?: DirectOptions;
  catalog?: FundingCatalog;
}

export function reviewValues({ quote, direct, catalog }: ReviewData) {
  function asset(
    chainId: string,
    address: string,
    raw: string,
    symbol?: string,
    usd?: number | string,
  ) {
    const held = catalog?.balances.find(
      (a) => a.chainId === chainId && sameToken(a.address, address),
    );
    const token =
      held ??
      (catalog?.token.chainId === chainId && sameToken(catalog.token.address, address)
        ? catalog.token
        : undefined);
    const chain = catalog?.chains.find((c) => c.chainId === chainId);
    const amount = token ? formatUnits(BigInt(raw), token.decimals) : raw;
    const value = usd === undefined ? held && dollarEstimate(amount, held) : Number(usd);
    return {
      key: chainId + address,
      chain: chain?.name ?? `Chain ${chainId.replace(/^EVM_/, "")}`,
      symbol: token ? token.symbol : symbol ? `${symbol} base units` : "base units",
      logo: token?.logo,
      chainLogo: chain?.logo,
      amount,
      value: Number.isFinite(value) ? value : undefined,
    };
  }
  const output = direct
    ? asset(`EVM_${direct.chainId}`, direct.token, String(direct.amount))
    : quote
      ? asset(
          quote.output.chainId,
          quote.output.tokenAddress,
          depositAmount(quote),
          undefined,
          quotedDepositUsd(quote),
        )
      : undefined;
  const sources =
    quote?.input.map((s) =>
      asset(s.chainId, s.tokenAddress, s.totalRequired, s.tokenSymbol, s.totalRequiredUsd),
    ) ?? (output ? [output] : []);
  const sourceUsd =
    sources.length && sources.every((s) => s.value !== undefined)
      ? formatUsd(sources.reduce((sum, s) => sum + (s.value ?? 0), 0))
      : undefined;
  const fees = quote
    ? Number(quote.fees.fulfillmentUsd) + Number(quote.fees.depositUsd)
    : undefined;
  return {
    output,
    sources,
    sourceUsd,
    fees: fees !== undefined && Number.isFinite(fees) ? formatUsd(fees) : undefined,
  };
}
export type ReviewValues = ReturnType<typeof reviewValues>;
