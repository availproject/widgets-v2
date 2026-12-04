import type { HostWallet } from "@avail-project/widgets";
import { isAddress } from "viem";
import type { PlaygroundWallet } from "./Playground";

export interface BrowserWallet {
  id: string;
  name: string;
  provider: HostWallet;
}

function isProvider(provider: unknown): provider is HostWallet {
  return !!provider && typeof (provider as HostWallet).request === "function";
}

export function browserDefault() {
  const fallback = (window as Window & { ethereum?: unknown }).ethereum;
  return isProvider(fallback) ? fallback : undefined;
}

export function discoverWallets(update: (wallets: BrowserWallet[]) => void) {
  const wallets: BrowserWallet[] = [];
  const announced = (event: Event) => {
    const { info, provider } = (event as CustomEvent).detail ?? {};
    if (!isProvider(provider) || typeof info?.uuid !== "string" || typeof info.name !== "string")
      return;
    if (wallets.some((wallet) => wallet.id === info.uuid || wallet.provider === provider)) return;
    wallets.push({ id: info.uuid, name: info.name, provider });
    update([...wallets]);
  };
  window.addEventListener("eip6963:announceProvider", announced);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  return () => window.removeEventListener("eip6963:announceProvider", announced);
}

export async function connectInjected(
  provider: HostWallet,
  update: (wallet: PlaygroundWallet) => void,
  signal: AbortSignal,
) {
  let authorized = false;
  let observed = false;
  let account: PlaygroundWallet["account"];
  function changed(accounts: unknown) {
    if (signal.aborted) return;
    observed = true;
    const first = Array.isArray(accounts) ? accounts[0] : undefined;
    account = typeof first === "string" && isAddress(first, { strict: false }) ? first : undefined;
    if (authorized) update(account ? { account, provider } : {});
  }
  const disconnected = () => changed([]);
  function stop() {
    provider.removeListener?.("accountsChanged", changed);
    provider.removeListener?.("disconnect", disconnected);
    signal.removeEventListener("abort", stop);
  }
  provider.on?.("accountsChanged", changed);
  provider.on?.("disconnect", disconnected);
  signal.addEventListener("abort", stop, { once: true });
  try {
    const accounts = await provider.request({ method: "eth_requestAccounts" });
    if (signal.aborted) return;
    if (!observed) changed(accounts);
    if (!account) throw new Error("Unlock your wallet and select an account, then try again.");
    authorized = true;
    update({ account, provider });
  } catch (error) {
    stop();
    if (signal.aborted) return;
    if ((error as { code?: number } | null)?.code === -32002)
      throw new Error("A connection request is pending. Open your wallet to finish connecting.");
    throw error;
  }
}
