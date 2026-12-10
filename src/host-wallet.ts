import { isAddress, zeroAddress } from "viem";
import { isWalletRejection } from "./api/errors.js";
import type { Address } from "./evm.js";
import type { WalletProvider } from "./execution/wallet.js";
import { createStore } from "./store.js";

export interface HostWallet extends WalletProvider {
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
}
interface WalletState {
  provider?: HostWallet;
  fromProp?: boolean;
  account?: Address;
  error?: string;
}

const unavailable = "The wallet could not provide an account. Reconnect to continue.";
function firstAccount(accounts: unknown): Address | undefined {
  const first: unknown = Array.isArray(accounts) ? accounts[0] : undefined;
  return typeof first === "string" && isAddress(first, { strict: false }) && first !== zeroAddress
    ? first
    : undefined;
}

/** Each provider tree owns its adapter, listeners and outstanding account reads. */
export function createHostSession() {
  const state = createStore<WalletState>({});
  let revision = 0;
  let detach: (() => void) | undefined;

  function disconnect() {
    ++revision;
    detach?.();
    detach = undefined;
    state.set({});
  }

  async function read(method: "eth_accounts" | "eth_requestAccounts", expectedAccount?: string) {
    const { provider, fromProp } = state.getSnapshot();
    if (!provider) throw new Error("Connect your wallet in the host app first.");
    const requestRevision = ++revision;
    try {
      const accounts = await provider.request({ method });
      if (requestRevision !== revision) return;
      const account = firstAccount(accounts);
      if (expectedAccount && expectedAccount.toLowerCase() !== account?.toLowerCase()) {
        throw new Error(
          "Your connected wallet changed. Reconnect the original account to continue.",
        );
      }
      state.set({ provider, fromProp, account });
    } catch (error) {
      if (requestRevision !== revision) return;
      state.set({
        provider,
        fromProp,
        error:
          method === "eth_requestAccounts" && isWalletRejection(error) ? undefined : unavailable,
      });
      throw error;
    }
  }

  function bind(provider: HostWallet, fromProp: boolean) {
    if (!provider || typeof provider.request !== "function")
      throw new Error("Connect an EIP-1193 wallet provider to continue.");
    const previous = state.getSnapshot();
    if (previous.provider === provider) {
      if (fromProp && !previous.fromProp) state.set({ ...previous, fromProp: true });
      return;
    }
    if (previous.fromProp && !fromProp)
      throw new Error("The host supplied a different wallet through NexusProvider.");
    disconnect();
    state.set({ provider, fromProp });
    let listening = true;
    const changed = (accounts: unknown) => {
      if (!listening) return;
      ++revision;
      state.set({
        provider,
        fromProp: state.getSnapshot().fromProp,
        account: firstAccount(accounts),
      });
    };
    const disconnected = () => changed([]);
    const connected = () => {
      if (listening) void read("eth_accounts").catch(() => {});
    };
    detach = () => {
      listening = false;
      provider.removeListener?.("accountsChanged", changed);
      provider.removeListener?.("disconnect", disconnected);
      provider.removeListener?.("connect", connected);
    };
    provider.on?.("accountsChanged", changed);
    provider.on?.("disconnect", disconnected);
    provider.on?.("connect", connected);
  }

  async function init(provider: HostWallet, expectedAccount?: string, fromProp = false) {
    bind(provider, fromProp);
    await read("eth_accounts", expectedAccount);
  }

  const connect = () => read("eth_requestAccounts");
  return { state, init, connect, disconnect };
}
