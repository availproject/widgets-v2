import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Playground, type PlaygroundWallet } from "./Playground";
import "./style.css";

const hasProjectId = Boolean(import.meta.env.VITE_REOWN_PROJECT_ID?.trim());
const setupMessage =
  "Set VITE_REOWN_PROJECT_ID in demo/.env.local and restart the playground to connect a wallet.";
const connectionMessage =
  "Could not open Reown. Check the project ID and allowed origin, then try again.";

function ReownDemo() {
  const [wallet, setWallet] = useState<PlaygroundWallet>({});
  const [error, setError] = useState("");
  const lifetime = useRef<AbortController | null>(null);
  const pending = useRef<Promise<void> | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    if (hasProjectId) {
      void import("./wallet")
        .then(({ listen }) => {
          if (controller.signal.aborted) return;
          const stop = listen((next) =>
            setWallet((previous) =>
              previous.account === next.account && previous.provider === next.provider
                ? previous
                : next,
            ),
          );
          controller.signal.addEventListener("abort", stop, { once: true });
        })
        .catch(() => {
          if (!controller.signal.aborted) setError(connectionMessage);
        });
    }
    return () => controller.abort();
  }, []);

  const openWallet = useCallback(() => {
    if (pending.current) return pending.current;
    const signal = lifetime.current?.signal;
    setError("");
    const request = (async () => {
      if (!hasProjectId) throw new Error(setupMessage);
      const { open } = await import("./wallet");
      if (signal && !signal.aborted) await open(signal);
    })()
      .catch((issue: unknown) => {
        if (
          signal?.aborted ||
          (issue && typeof issue === "object" && "code" in issue && issue.code === 4001)
        )
          throw issue;
        const message = hasProjectId ? connectionMessage : setupMessage;
        setError(message);
        throw new Error(message);
      })
      .finally(() => {
        pending.current = null;
      });
    pending.current = request;
    return request;
  }, []);

  return <Playground {...wallet} onConnect={openWallet} connectionError={error} />;
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<ReownDemo />);
