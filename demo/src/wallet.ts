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
    name: "Nexus Widgets",
    description: "Deposit playground",
    url: location.origin,
    icons: [new URL("/nexus.svg", location.origin).href],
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

export async function open() {
  await wallet.open({ view: current().account ? "Account" : "Connect" });
}
