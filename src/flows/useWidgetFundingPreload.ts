import { useContext, useEffect, useMemo } from "react";
import type { ResolvedWidgetConfig } from "../config";
import { ProviderFunding, preloadClient } from "../funding-preload";
import { useWallet } from "../NexusProvider";
import { whenBalanceReadsAvailable } from "./balance-visibility";
import { loadFundingMetadata } from "./funding-metadata";

export function useWidgetFundingPreload(
  config: ResolvedWidgetConfig | undefined,
  documented: boolean,
  choosingDestination: boolean,
  expectedAccount?: string,
) {
  const funding = useContext(ProviderFunding);
  const wallet = useWallet();
  const baseUrl = config?.apiBaseUrl ?? wallet.config.apiBaseUrl;
  const clientId =
    config?.clientId ??
    (documented || wallet.providerConfigured ? wallet.config.identity.clientId : "widgets-v3");
  const valid = Boolean(config);
  const client = useMemo(
    () => (valid ? preloadClient(baseUrl, clientId) : undefined),
    [valid, baseUrl, clientId],
  );
  useEffect(() => funding?.register(client, expectedAccount), [funding, client, expectedAccount]);
  const account = wallet.account?.toLowerCase();
  const ready = Boolean(account && (!expectedAccount || expectedAccount.toLowerCase() === account));
  const chain = config?.destination?.chainId;
  const token = config?.destination?.token;
  useEffect(() => {
    if (!client || !ready || choosingDestination || !chain || !token) return;
    const controller = new AbortController();
    const stop = whenBalanceReadsAvailable(() => {
      void loadFundingMetadata(client, `EVM_${chain}`, token, controller.signal).catch(() => {});
    });
    return () => {
      stop();
      controller.abort();
    };
  }, [client, ready, choosingDestination, chain, token]);
  return { baseUrl, clientId };
}
