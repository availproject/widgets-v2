import {
  type HostWallet,
  NexusProvider,
  NexusWidget,
  type WidgetConfig,
} from "@avail-project/widgets";
import { useMemo, useState } from "react";
import type { Address } from "viem";
import { destination, examples, previewRecipient } from "./examples";

type Theme = "light" | "dark" | "system";
type Example = keyof typeof examples;
export interface PlaygroundWallet {
  account?: Address;
  provider?: HostWallet;
}
interface PlaygroundProps extends PlaygroundWallet {
  onConnect?: () => void;
  connectionError?: string;
}

export function Playground({ account, provider, onConnect, connectionError }: PlaygroundProps) {
  const [example, setExample] = useState<Example>("base");
  const [route, setRoute] = useState<"exactIn" | "exactOut">("exactIn");
  const [theme, setTheme] = useState<Theme>("light");
  const [title, setTitle] = useState("Deposit");
  const [color, setColor] = useState("#135ad7");
  const [cash, enableCash] = useState(false);
  const config = useMemo<WidgetConfig>(
    () => ({
      title: title.trim() || undefined,
      route,
      appearance: { theme, primaryColor: color },
      apiBaseUrl: import.meta.env.VITE_NEXUS_API_BASE_URL || undefined,
      clientId: import.meta.env.VITE_NEXUS_CLIENT_ID || undefined,
      destination: destination(example, account ?? previewRecipient),
      onConnect,
      onramp: {
        enabled: cash,
        clientSource: import.meta.env.VITE_ONRAMP_CLIENT_SOURCE || undefined,
        returnUrl: new URL("/onramp/complete", location.origin).href,
      },
    }),
    [account, cash, color, example, onConnect, route, theme, title],
  );

  return (
    <>
      <header className="topbar">
        <div className="wordmark">
          <img src="/nexus.svg" alt="" width="28" height="28" /> Nexus Widgets
        </div>
        {onConnect && (
          <button type="button" onClick={onConnect} className="connect">
            {account ? `${account.slice(0, 6)}…${account.slice(-4)}` : "Connect wallet"}
          </button>
        )}
      </header>
      {connectionError && (
        <p role="alert" className="connection-error">
          {connectionError}
        </p>
      )}
      <main className="playground">
        <section className="settings" aria-label="Configure widget">
          <h1>Deposit playground</h1>
          <label>
            Deposit example
            <select value={example} onChange={(e) => setExample(e.currentTarget.value as Example)}>
              {Object.entries(examples).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend>Amount to specify</legend>
            <div className="segment">
              <label>
                <input
                  type="radio"
                  name="route"
                  checked={route === "exactIn"}
                  onChange={() => setRoute("exactIn")}
                />
                <span>Pay exact input</span>
              </label>
              <label>
                <input
                  type="radio"
                  name="route"
                  checked={route === "exactOut"}
                  onChange={() => setRoute("exactOut")}
                />
                <span>Receive exact output</span>
              </label>
            </div>
          </fieldset>
          <label className="toggle">
            <input
              type="checkbox"
              checked={cash}
              onChange={(e) => enableCash(e.currentTarget.checked)}
            />{" "}
            Enable cash deposits
          </label>
          <hr />
          <label>
            Widget title
            <input value={title} maxLength={64} onChange={(e) => setTitle(e.currentTarget.value)} />
          </label>
          <div className="appearance">
            <label>
              Theme
              <select value={theme} onChange={(e) => setTheme(e.currentTarget.value as Theme)}>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="system">Device</option>
              </select>
            </label>
            <label>
              Accent
              <input type="color" value={color} onChange={(e) => setColor(e.currentTarget.value)} />
            </label>
          </div>
        </section>
        <section className="preview" aria-label="Live widget preview" data-theme={theme}>
          <NexusProvider provider={account ? provider : undefined}>
            <NexusWidget config={config} />
          </NexusProvider>
          {!account && (
            <p>
              Preview recipient <code>{previewRecipient}</code>
            </p>
          )}
          <p>
            {onConnect
              ? "Mainnet demo. Confirmed wallet transactions use real funds."
              : "Preview mode. Set VITE_REOWN_PROJECT_ID to connect a wallet."}
          </p>
        </section>
      </main>
    </>
  );
}
