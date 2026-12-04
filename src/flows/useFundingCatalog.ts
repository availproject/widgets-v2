import { useCallback, useEffect, useMemo, useState } from "react";
import type { Balance, Chain, IntentClient, Token } from "../api/client";
import { widgetError } from "../api/errors";
import { canonicalToken, sameToken } from "./funding";
import { useFundingBalances } from "./useFundingBalances";

export interface FundingCatalog {
  token: Token;
  balances: Balance[];
  chains: Chain[];
  partialBalances: boolean;
  /** Older or incomplete balances are for display; validate spending against the wallet or quote. */
  balancesStale?: boolean;
}
interface CatalogSnapshot {
  client: IntentClient;
  chainId: string;
  address: string;
  metadata?: Pick<FundingCatalog, "token" | "chains">;
  error?: string;
}

export function useFundingCatalog(
  client: IntentClient,
  account: string,
  destination?: { chainId: number; token: string },
) {
  const chainId = destination ? `EVM_${destination.chainId}` : "";
  const tokenAddress = destination ? canonicalToken(destination.token) : "";
  const validAccount = /^0x[0-9a-f]{40}$/i.test(account);
  const configured = Boolean(chainId && tokenAddress);
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<CatalogSnapshot>();
  const { balanceData, balanceStatus, observeBalances, refreshBalances } = useFundingBalances(
    client,
    account,
    configured && validAccount,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision explicitly retries failed chain and token metadata.
  useEffect(() => {
    if (!configured || !validAccount) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const target = { client, chainId, address: tokenAddress };
    setSnapshot(target);
    Promise.all([
      client.getTokens({ chainId, contract: tokenAddress, unverified: "true" }, signal),
      client.getChains({ destinationChain: chainId, destinationToken: tokenAddress }, signal),
    ])
      .then(([page, chains]) => {
        if (signal.aborted) return;
        const token = page.tokens.find(
          (asset) => asset.chainId === chainId && sameToken(asset.address, tokenAddress),
        );
        if (!token)
          throw new Error(
            "The configured destination token is unavailable. Ask the app to check its token and network.",
          );
        setSnapshot({ ...target, metadata: { token, chains } });
      })
      .catch((issue) => {
        if (!signal.aborted) setSnapshot({ ...target, error: widgetError(issue) });
      });
    return () => controller.abort();
  }, [client, chainId, tokenAddress, validAccount, configured, revision]);
  const current =
    snapshot?.client === client && snapshot.chainId === chainId && snapshot.address === tokenAddress
      ? snapshot
      : undefined;
  const metadata = current?.metadata;
  const catalog = useMemo(
    () =>
      metadata && balanceData
        ? {
            ...metadata,
            balances: balanceData.balances,
            partialBalances: Boolean(balanceStatus.partial || balanceData.errored),
            balancesStale: Boolean(
              balanceStatus.stale || balanceStatus.partial || balanceData.errored,
            ),
          }
        : undefined,
    [metadata, balanceData, balanceStatus.stale, balanceStatus.partial],
  );
  const error = !configured
    ? "This app must configure a destination token and network before deposits can begin."
    : !validAccount
      ? "Reconnect a valid EVM wallet before funding this deposit."
      : (current?.error ?? (!balanceData ? balanceStatus.error : undefined));
  const retry = useCallback(() => {
    if (current?.error) setRevision((value) => value + 1);
    if (!balanceData || balanceStatus.stale) refreshBalances();
  }, [current?.error, balanceData, balanceStatus.stale, refreshBalances]);
  return {
    catalog,
    error,
    loading: !catalog && !error,
    retry,
    balanceStatus,
    refreshBalances,
    observeBalances,
  };
}
