import { useEffect, useMemo } from "react";
import type { Destination } from "../config";
import type { Address } from "../evm";
import type { HostWallet } from "../NexusProvider";
import { useStore } from "../store";
import { canRefreshBalances, watchBalanceVisibility } from "./balance-visibility";
import { createWalletBalance } from "./wallet-balance";

export function useWalletBalance(
  provider: HostWallet,
  account: Address,
  dest: Destination | undefined,
  enabled: boolean,
) {
  const chainId = dest?.chainId;
  const token = dest?.token;
  const symbol = dest?.nativeCurrency?.symbol;
  const decimals = dest?.nativeCurrency?.decimals;
  const source = useMemo(
    () =>
      createWalletBalance(
        { provider, account },
        chainId && token
          ? {
              chainId,
              token,
              nativeCurrency:
                symbol !== undefined && decimals !== undefined ? { symbol, decimals } : undefined,
            }
          : undefined,
      ),
    [provider, account, chainId, token, symbol, decimals],
  );
  const snapshot = useStore(source.state);

  useEffect(() => {
    if (!enabled || !chainId || !token) return;
    let listening = true;
    let previousChain: unknown;
    const refresh = () => {
      if (listening && canRefreshBalances()) void source.refresh();
    };
    const changeChain = (chain: unknown) => {
      if (chain !== undefined && chain === previousChain) return;
      previousChain = chain;
      source.invalidate(true);
      queueMicrotask(refresh);
    };
    const changeAccount = (accounts: unknown) => {
      if (
        Array.isArray(accounts) &&
        typeof accounts[0] === "string" &&
        accounts[0].toLowerCase() === account.toLowerCase()
      )
        return;
      source.invalidate(true);
    };
    const offline = () => {
      if (navigator.onLine === false)
        source.invalidate(false, "You are offline. Reconnect to refresh the wallet balance.");
    };
    const unwatch = watchBalanceVisibility(refresh, offline);
    const stopExpiry = source.watchExpiry(refresh);
    offline();
    if (provider.on && provider.removeListener) {
      provider.on("chainChanged", changeChain);
      provider.on("accountsChanged", changeAccount);
    }
    // Coalesce StrictMode's first setup and teardown before making wallet requests.
    queueMicrotask(refresh);
    return () => {
      listening = false;
      unwatch();
      stopExpiry();
      provider.removeListener?.("chainChanged", changeChain);
      provider.removeListener?.("accountsChanged", changeAccount);
      source.invalidate(false);
    };
  }, [source, provider, account, enabled, chainId, token]);
  return {
    ...snapshot,
    refresh: () => {
      if (enabled && canRefreshBalances()) void source.refresh(true);
    },
    invalidate: source.invalidate,
  };
}
