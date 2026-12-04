import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { type BrowserWallet, browserDefault, connectInjected, discoverWallets } from "./injected";
import { Playground, type PlaygroundWallet } from "./Playground";
import "./style.css";

function ReownDemo() {
  const [wallet, setWallet] = useState<PlaygroundWallet>({});
  const [error, setError] = useState("");
  const unsubscribe = useRef<() => void>(undefined);
  const busy = useRef(false);
  useEffect(() => () => unsubscribe.current?.(), []);

  async function connect() {
    if (busy.current) return;
    busy.current = true;
    setError("");
    try {
      const connection = await import("./wallet");
      unsubscribe.current ??= connection.listen(setWallet);
      await connection.open();
    } catch {
      setError(
        "Wallet connection could not open. Check the Reown project ID and allowed domain, then try again.",
      );
    } finally {
      busy.current = false;
    }
  }
  return <Playground {...wallet} onConnect={connect} onManage={connect} connectionError={error} />;
}

function BrowserDemo() {
  const [wallet, setWallet] = useState<PlaygroundWallet>({});
  const [wallets, setWallets] = useState<BrowserWallet[]>([]);
  const [selected, setSelected] = useState("");
  const session = useRef<AbortController>(undefined);
  useEffect(() => {
    const stop = discoverWallets(setWallets);
    return () => {
      stop();
      session.current?.abort();
    };
  }, []);
  const choice =
    wallets.find((item) => item.id === selected) ??
    wallets.find((item) => item.provider === browserDefault()) ??
    wallets[0];
  async function connect() {
    const provider = choice?.provider ?? browserDefault();
    if (!provider) {
      throw new Error(
        "Enable an Ethereum wallet extension for this site or open the demo in your wallet’s browser, then try again.",
      );
    }
    session.current?.abort();
    session.current = new AbortController();
    await connectInjected(provider, setWallet, session.current.signal);
  }
  return (
    <Playground
      {...wallet}
      onConnect={connect}
      walletChoice={
        !wallet.account &&
        wallets.length > 1 && (
          <label>
            Browser wallet
            <select value={choice?.id} onChange={(event) => setSelected(event.currentTarget.value)}>
              {wallets.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )
      }
    />
  );
}

const root = document.getElementById("root");
if (root)
  createRoot(root).render(import.meta.env.VITE_REOWN_PROJECT_ID ? <ReownDemo /> : <BrowserDemo />);
