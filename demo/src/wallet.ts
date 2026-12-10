import type { HostWallet } from "@avail-project/widgets";
import { arbitrum, base, mainnet, optimism } from "@reown/appkit/networks";
import { createAppKit } from "@reown/appkit/react";
import { EthersAdapter } from "@reown/appkit-adapter-ethers";
import { isAddress } from "viem";
import type { PlaygroundWallet } from "./Playground";

const projectId = import.meta.env.VITE_REOWN_PROJECT_ID;
const wallet = createAppKit({
  projectId,
  networks: [base, arbitrum, mainnet, optimism],
  adapters: [new EthersAdapter()],
  metadata: {
    name: "Avail Nexus Widgets",
    description: "Deposit playground",
    url: location.origin,
    // Wallets on a second device must be able to load the icon even when this demo is on localhost.
    icons: ["https://www.availproject.org/assets/favicon/apple-touch-icon.png"],
  },
  features: { analytics: false, email: false, socials: false, swaps: false, onramp: false },
});

function current(): PlaygroundWallet {
  const address = wallet.getAccount("eip155")?.address;
  const provider = wallet.getWalletProvider();
  return {
    account: address && isAddress(address) ? address : undefined,
    provider:
      provider && typeof (provider as HostWallet).request === "function"
        ? (provider as HostWallet)
        : undefined,
  };
}

export function listen(listener: (wallet: PlaygroundWallet) => void) {
  const changed = () => listener(current());
  const stopProvider = wallet.subscribeProviders(changed);
  const stopAccount = wallet.subscribeAccount(changed, "eip155");
  changed();
  return () => {
    stopAccount();
    stopProvider();
  };
}

/** AppKit opens immediately; keep this request pending until the user finishes or dismisses it. */
export async function open(signal: AbortSignal) {
  const { account, provider } = current();
  const view = account && provider ? "Account" : "Connect";
  await wallet.open({ view, namespace: "eip155" });
  if (view === "Account" || signal.aborted) return;

  await new Promise<void>((resolve, reject) => {
    const close = () => {
      if (wallet.getState().open && !signal.aborted) return;
      stop();
      signal.removeEventListener("abort", close);
      if (signal.aborted || wallet.getAccount("eip155")?.isConnected) resolve();
      else reject(Object.assign(new Error("Wallet connection cancelled."), { code: 4001 }));
    };
    const stop = wallet.subscribeState(close);
    signal.addEventListener("abort", close, { once: true });
    close();
  });
}
