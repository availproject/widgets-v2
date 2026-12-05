import { type ComponentProps, useEffect, useMemo, useState } from "react";
import type { IntentClient } from "../api/client";
import type { HostWallet } from "../host-wallet";
import { Home } from "../ui/Home";
import { formatUsd, portfolioUsd } from "./portfolio-usd";
import { useFundingBalances } from "./useFundingBalances";

export function FundingHome({
  client,
  provider,
  account,
  destinationChain,
  ...home
}: ComponentProps<typeof Home> & {
  client: IntentClient;
  provider: HostWallet;
  account: string;
  destinationChain?: number;
}) {
  const [chainId, setChainId] = useState<number>();
  useEffect(() => {
    let mounted = true;
    let observed = false;
    const update = (raw: unknown) => {
      if (mounted)
        setChainId(typeof raw === "string" && /^0x[\da-f]+$/i.test(raw) ? Number(raw) : undefined);
    };
    const changed = (raw: unknown) => {
      observed = true;
      update(raw);
    };
    if (provider.removeListener) provider.on?.("chainChanged", changed);
    void provider
      .request({ method: "eth_chainId" })
      .then((raw) => {
        if (!observed) update(raw);
      })
      .catch(() => {});
    return () => {
      mounted = false;
      provider.removeListener?.("chainChanged", changed);
    };
  }, [provider]);
  // Wallet-only funding must work without the middleware. Reuse its cached USD total when available.
  const remote = chainId !== undefined && chainId !== destinationChain;
  const { balanceData, balanceStatus, observeBalances } = useFundingBalances(
    client,
    account,
    true,
    remote,
  );
  useEffect(() => (remote ? observeBalances() : undefined), [remote, observeBalances]);
  const total = useMemo(
    () =>
      balanceData &&
      portfolioUsd(balanceData.balances, balanceStatus.partial || balanceData.errored),
    [balanceData, balanceStatus.partial],
  );
  const label = total === undefined ? undefined : formatUsd(total);
  return (
    <Home
      {...home}
      balanceLabel={label && balanceStatus.stale ? `${label} (last known)` : label}
      balanceLoading={remote && balanceStatus.refreshing && !balanceData}
    />
  );
}
