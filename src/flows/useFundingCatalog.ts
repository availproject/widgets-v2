import { useCallback, useEffect, useMemo, useState } from "react";
import type { Balance, Chain, IntentClient, Token } from "../api/client";
import { widgetError } from "../api/errors";
import { BALANCE_TIMEOUT_MS } from "../balance-policy";
import { canonicalToken, sameToken } from "./funding";
import type { DepositFlowProps } from "./types";
import { useFundingBalances } from "./useFundingBalances";
import { useWalletBalance } from "./useWalletBalance";
import { hasDestinationBalance, walletFundingCatalog, withDestinationLogo } from "./wallet-catalog";

export interface FundingCatalog {
  token: Token;
  balances: Balance[];
  chains: Chain[];
  partialBalances: boolean;
  /** Only the local destination balance is available. Routed funding requires the Intent API. */
  walletOnly?: boolean;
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

export function useFundingCatalog({ client, account, config, provider }: DepositFlowProps) {
  const destination = config.destination;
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
    const { signal } = controller;
    const timeout = setTimeout(
      () => controller.abort(new DOMException("Loading deposit assets timed out.", "TimeoutError")),
      BALANCE_TIMEOUT_MS,
    );
    const target = { client, chainId, address: tokenAddress };
    // Keep a usable wallet fallback mounted while retrying this same destination.
    setSnapshot((previous) =>
      previous?.client === client &&
      previous.chainId === chainId &&
      previous.address === tokenAddress
        ? previous
        : target,
    );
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
        if (!signal.aborted || signal.reason?.name === "TimeoutError")
          setSnapshot({ ...target, error: widgetError(issue) });
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [client, chainId, tokenAddress, validAccount, configured, revision]);
  const current =
    snapshot?.client === client && snapshot.chainId === chainId && snapshot.address === tokenAddress
      ? snapshot
      : undefined;
  const metadata = current?.metadata;
  const complete = Boolean(metadata && balanceData);
  const missingHolding =
    balanceData && !hasDestinationBalance(balanceData.balances, chainId, tokenAddress);
  const needsWallet =
    configured &&
    validAccount &&
    Boolean(
      current?.error || (!balanceData && balanceStatus.error) || (complete && missingHolding),
    );
  const wallet = useWalletBalance(provider, account, destination, needsWallet);
  const { catalog, unitError } = useMemo(() => {
    let local: FundingCatalog | undefined;
    if (needsWallet && wallet.asset && destination) {
      try {
        local = walletFundingCatalog(
          destination,
          wallet.asset,
          metadata,
          config.destinationToken?.logo,
        );
      } catch (issue) {
        return { unitError: widgetError(issue) };
      }
    }
    if (!metadata || !balanceData) return { catalog: local };
    const partial = balanceStatus.partial || balanceData.errored;
    return {
      catalog: {
        ...metadata,
        balances:
          local && missingHolding
            ? [...balanceData.balances, ...local.balances]
            : balanceData.balances,
        partialBalances: partial,
        balancesStale: balanceStatus.stale || partial,
      } satisfies FundingCatalog,
    };
  }, [
    metadata,
    balanceData,
    balanceStatus.partial,
    balanceStatus.stale,
    needsWallet,
    wallet.asset,
    destination,
    config.destinationToken?.logo,
    missingHolding,
  ]);
  const displayedCatalog = useMemo(
    () =>
      catalog &&
      withDestinationLogo(catalog, config.destinationToken?.logo, config.appearance?.appLogoURL),
    [catalog, config.destinationToken?.logo, config.appearance?.appLogoURL],
  );
  const error = !configured
    ? "This app must configure a destination token and network before deposits can begin."
    : !validAccount
      ? "Reconnect a valid EVM wallet before funding this deposit."
      : (unitError ?? current?.error ?? (!balanceData ? balanceStatus.error : undefined));
  const retry = useCallback(() => {
    if (current?.error) setRevision((value) => value + 1);
    if (!balanceData || balanceStatus.stale) refreshBalances();
  }, [current?.error, balanceData, balanceStatus.stale, refreshBalances]);
  return {
    catalog: displayedCatalog,
    error,
    loading: !catalog && !error,
    retry,
    balanceStatus: catalog?.walletOnly
      ? {
          ...balanceStatus,
          partial: true,
          error:
            "Only the destination token could be checked in your wallet. Retry to load other funding assets.",
        }
      : balanceStatus,
    refreshBalances: error ? retry : refreshBalances,
    observeBalances,
  };
}
