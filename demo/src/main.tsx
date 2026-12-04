import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Playground, type PlaygroundWallet } from "./Playground";
import "./style.css";

function Demo() {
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
  return (
    <Playground
      {...wallet}
      onConnect={import.meta.env.VITE_REOWN_PROJECT_ID ? connect : undefined}
      connectionError={error}
    />
  );
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<Demo />);
