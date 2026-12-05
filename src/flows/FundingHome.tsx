import { type ComponentProps, useEffect, useMemo } from "react";
import type { IntentClient } from "../api/client";
import { Home } from "../ui/Home";
import { formatUsd, summarizePortfolioUsd } from "./portfolio-usd";
import { useFundingBalances } from "./useFundingBalances";

export function FundingHome({
  client,
  account,
  ...home
}: ComponentProps<typeof Home> & {
  client: IntentClient;
  account: string;
}) {
  const { balanceData, balanceStatus, observeBalances } = useFundingBalances(client, account, true);
  useEffect(observeBalances, [observeBalances]);
  const portfolio = useMemo(
    () => balanceData && summarizePortfolioUsd(balanceData.balances, balanceData.errored),
    [balanceData],
  );
  const lastKnown = balanceStatus.stale && balanceStatus.updatedAt !== undefined;
  const qualifiers = [portfolio?.partial && "partial", lastKnown && "last known"].filter(Boolean);
  let label = "Unavailable";
  if (portfolio?.total !== undefined) {
    label = formatUsd(portfolio.total);
    if (qualifiers.length) label += ` (${qualifiers.join(", ")})`;
  }
  return (
    <Home
      {...home}
      balanceLabel={label}
      balanceLoading={!balanceData && (!balanceStatus.error || balanceStatus.refreshing)}
    />
  );
}
