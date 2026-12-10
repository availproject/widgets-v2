import { createContext, type ReactNode, useContext, useEffect, useMemo } from "react";
import type { Address } from "./evm.js";
import { createFundingPreload, ProviderFunding, preloadClient } from "./funding-preload";
import { createHostSession, type HostWallet } from "./host-wallet.js";
import { useStore } from "./store.js";

export type { HostWallet } from "./host-wallet.js";

export interface NexusProviderConfig {
  network?: "mainnet";
  /** Middleware used for connected balances before a widget mounts and by widgets without an override. */
  apiBaseUrl?: string;
  identity?: { clientId?: string };
  observability?: { disableLogging?: boolean };
}
export interface NexusProviderProps {
  provider?: HostWallet;
  config?: NexusProviderConfig;
  children: ReactNode;
}

function providerConfig(
  network?: string,
  clientId?: string,
  disableLogging = false,
  apiBaseUrl?: string,
) {
  if (network !== undefined && network !== "mainnet")
    throw new Error("This widget supports the mainnet Nexus network only.");
  const hostname = typeof window === "undefined" ? "" : window.location.hostname.toLowerCase();
  const local =
    /^(?:localhost|.*\.localhost|.*\.local|\[::1\]|(?:127|10|0)\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[(?:f[cd]|fe[89ab])[0-9a-f:]*\])$/.test(
      hostname,
    );
  return {
    network: "mainnet" as const,
    apiBaseUrl,
    identity: { clientId: clientId?.trim() || (!local && hostname) || "localhost" },
    observability: { disableLogging },
  };
}

const emptySession = createHostSession();
const Context = createContext<
  | {
      session: ReturnType<typeof createHostSession>;
      direct?: HostWallet;
      configured: boolean;
      explicitIdentity: boolean;
      config: ReturnType<typeof providerConfig>;
    }
  | undefined
>(undefined);

export function NexusProvider({ provider, config, children }: NexusProviderProps) {
  const session = useMemo(createHostSession, []);
  const funding = useMemo(createFundingPreload, []);
  const configured = config !== undefined;
  const network = config?.network;
  const clientId = config?.identity?.clientId;
  const disableLogging = config?.observability?.disableLogging;
  const apiBaseUrl = config?.apiBaseUrl;
  const value = useMemo(
    () => ({
      session,
      direct: provider,
      configured,
      explicitIdentity: Boolean(clientId?.trim()),
      config: providerConfig(network, clientId, disableLogging, apiBaseUrl),
    }),
    [session, provider, configured, network, clientId, disableLogging, apiBaseUrl],
  );
  useEffect(() => {
    if (provider) void session.init(provider, undefined, true).catch(() => {});
    return session.disconnect;
  }, [provider, session]);
  const defaultClientId = configured ? value.config.identity.clientId : "widgets-v3";
  useEffect(() => {
    const client = preloadClient(apiBaseUrl, defaultClientId);
    const sync = () => {
      const state = session.state.getSnapshot();
      const current = provider ? provider === state.provider : !state.fromProp;
      funding.setAccount(current ? state.account : undefined, client);
    };
    const unsubscribe = session.state.subscribe(sync);
    sync();
    return () => {
      unsubscribe();
      funding.setAccount(undefined, undefined);
    };
  }, [provider, session, funding, apiBaseUrl, defaultClientId]);
  return (
    <Context.Provider value={value}>
      <ProviderFunding.Provider value={funding}>{children}</ProviderFunding.Provider>
    </Context.Provider>
  );
}

export interface NexusWallet {
  provider?: HostWallet;
  /** Account reported by the wallet's EIP-1193 interface. */
  account?: Address;
  error?: string;
  config: ReturnType<typeof providerConfig>;
  providerConfigured: boolean;
  explicitIdentity: boolean;
  connect(): Promise<void>;
}
export function useWallet(): NexusWallet {
  const context = useContext(Context);
  const session = context?.session ?? emptySession;
  const state = useStore(session.state);
  // Clear the previous account immediately on a host prop change, before effects run.
  const current = context?.direct ? context.direct === state.provider : !state.fromProp;
  return {
    provider: context?.direct ?? (current ? state.provider : undefined),
    account: current ? state.account : undefined,
    error: current ? state.error : undefined,
    config: context?.config ?? providerConfig(),
    providerConfigured: context?.configured ?? false,
    explicitIdentity: context?.explicitIdentity ?? false,
    connect: session.connect,
  };
}

export interface NexusContextValue extends NexusWallet {
  handleInit(provider: HostWallet, expectedAccount?: string): Promise<void>;
  handleDisconnect(): void;
}
export function useNexus(): NexusContextValue {
  const context = useContext(Context);
  const wallet = useWallet();
  if (!context) throw new Error("useNexus must be used within a NexusProvider.");
  return {
    ...wallet,
    handleInit: context.session.init,
    handleDisconnect: context.session.disconnect,
  };
}
