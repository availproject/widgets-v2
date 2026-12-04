import { useEffect, useState } from "react";
import type { Balance, Chain, IntentClient, Token } from "../api/client";
import { widgetError } from "../api/errors";
import { canonicalToken, sameToken } from "./funding";

export interface FundingCatalog {
  token: Token;
  balances: Balance[];
  chains: Chain[];
  partialBalances: boolean;
}

type Snapshot = { catalog?: FundingCatalog; error?: string; loading: boolean };

export function useFundingCatalog(
  client: IntentClient,
  account: string,
  destination?: { chainId: number; token: string },
) {
  const chainId = destination && `EVM_${destination.chainId}`;
  const tokenAddress = destination && canonicalToken(destination.token);
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>({ loading: true });
  // biome-ignore lint/correctness/useExhaustiveDependencies: retry explicitly requests a fresh catalog.
  useEffect(() => {
    if (!chainId || !tokenAddress) {
      setSnapshot({
        loading: false,
        error: "This app must configure a destination token and network before deposits can begin.",
      });
      return;
    }
    const controller = new AbortController();
    const signal = controller.signal;
    setSnapshot({ loading: true });
    Promise.all([
      client.getTokens({ chainId, contract: tokenAddress, unverified: "true" }, signal),
      client.getChains({ destinationChain: chainId, destinationToken: tokenAddress }, signal),
      client.getBalances(account, signal),
    ])
      .then(([page, chains, balances]) => {
        if (signal.aborted) return;
        const token = page.tokens.find(
          (asset) => asset.chainId === chainId && sameToken(asset.address, tokenAddress),
        );
        if (!token)
          throw new Error(
            "The configured destination token is unavailable. Ask the app to check its token and network.",
          );
        setSnapshot({
          loading: false,
          catalog: {
            token,
            balances: balances.balances,
            chains,
            partialBalances: balances.errored,
          },
        });
      })
      .catch((error) => {
        if (!signal.aborted) setSnapshot({ loading: false, error: widgetError(error) });
      });
    return () => controller.abort();
  }, [client, account, chainId, tokenAddress, revision]);
  return { ...snapshot, retry: () => setRevision((value) => value + 1) };
}
