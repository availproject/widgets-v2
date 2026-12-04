import { createContext, type ReactNode, useContext, useEffect, useMemo } from "react";
import { isAddress } from "viem";
import type { Address } from "./evm.js";
import type { WalletProvider } from "./execution/wallet.js";
import { createStore, useStore } from "./store";

export interface HostWallet extends WalletProvider {
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
}
interface WalletState {
  account?: Address;
  error?: string;
}
const emptyStore = createStore<WalletState>({});
const Context = createContext<{ provider?: HostWallet; store: typeof emptyStore }>({
  store: emptyStore,
});
function readAccount(accounts: unknown): WalletState {
  return Array.isArray(accounts) &&
    typeof accounts[0] === "string" &&
    isAddress(accounts[0], { strict: false })
    ? { account: accounts[0] }
    : {};
}
export function NexusProvider({
  provider,
  children,
}: {
  provider?: HostWallet;
  children: ReactNode;
}) {
  const wallet = useMemo(() => ({ provider, store: createStore<WalletState>({}) }), [provider]);
  useEffect(() => {
    if (!provider) return;
    let active = true;
    let revision = 0;
    const changed = (accounts: unknown) => {
      revision++;
      if (active) wallet.store.set(readAccount(accounts));
    };
    const disconnected = () => changed([]);
    provider.on?.("accountsChanged", changed);
    provider.on?.("disconnect", disconnected);
    provider
      .request({ method: "eth_accounts" })
      .then((accounts) => {
        if (active && revision === 0) changed(accounts);
      })
      .catch(() => {
        if (active && revision === 0)
          wallet.store.set({
            error: "The wallet could not provide an account. Reconnect to continue.",
          });
      });
    return () => {
      active = false;
      provider.removeListener?.("accountsChanged", changed);
      provider.removeListener?.("disconnect", disconnected);
    };
  }, [provider, wallet]);
  return <Context.Provider value={wallet}>{children}</Context.Provider>;
}
export function useWallet() {
  const { provider, store } = useContext(Context);
  const state = useStore(store);
  return {
    ...state,
    provider,
    connect: async () => {
      if (!provider) throw new Error("Connect your wallet in the host app first.");
      store.set(readAccount(await provider.request({ method: "eth_requestAccounts" })));
    },
  };
}
