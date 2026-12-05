import {
  type HostWallet,
  NexusProvider,
  NexusWidget,
  type WidgetConfig,
} from "@avail-project/widgets";
import { type ReactNode, useMemo, useState, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { destination, examples } from "./examples";

type Theme = "light" | "dark" | "system";
type Example = keyof typeof examples;

const darkPreference = window.matchMedia("(prefers-color-scheme: dark)");
function subscribeToTheme(update: () => void) {
  darkPreference.addEventListener("change", update);
  return () => darkPreference.removeEventListener("change", update);
}
function prefersDark() {
  return darkPreference.matches;
}
export interface PlaygroundWallet {
  account?: Address;
  provider?: HostWallet;
}
interface PlaygroundProps extends PlaygroundWallet {
  onConnect: () => Promise<void>;
  onManage?: () => void;
  walletChoice?: ReactNode;
  connectionError?: string;
}

export function Playground({
  account,
  provider,
  onConnect,
  onManage,
  walletChoice,
  connectionError,
}: PlaygroundProps) {
  const [example, setExample] = useState<Example>("aave");
  const [route, setRoute] = useState<"exactIn" | "exactOut">("exactIn");
  const [theme, setTheme] = useState<Theme>("light");
  const [customTitle, setTitle] = useState<string>();
  const title = customTitle ?? (example === "aave" ? "Deposit to Aave" : "Deposit to your wallet");
  const [color, setColor] = useState<string>();
  const deviceIsDark = useSyncExternalStore(subscribeToTheme, prefersDark);
  const defaultColor =
    theme === "dark" || (theme === "system" && deviceIsDark) ? "#2f86ff" : "#0a6beb";
  const [cash, enableCash] = useState(true);
  const config = useMemo<WidgetConfig>(
    () => ({
      title: title.trim() || undefined,
      route,
      appearance: { theme, primaryColor: color },
      apiBaseUrl: import.meta.env.VITE_NEXUS_API_BASE_URL || undefined,
      destination: account && provider ? destination(example, account) : undefined,
      onConnect,
      onramp: {
        enabled: cash,
        clientSource: import.meta.env.VITE_ONRAMP_CLIENT_SOURCE || undefined,
        returnUrl: new URL("/onramp/complete", location.origin).href,
      },
    }),
    [account, provider, cash, color, example, onConnect, route, theme, title],
  );

  return (
    <>
      <header className="topbar">
        <div className="wordmark">
          <img src="/nexus.svg" alt="" width="28" height="28" /> Nexus Widgets
        </div>
        {account &&
          provider &&
          (onManage ? (
            <button
              type="button"
              onClick={onManage}
              className="connect"
              aria-label={`Manage wallet ${account}`}
            >
              {account.slice(0, 6)}…{account.slice(-4)}
            </button>
          ) : (
            <span className="connect" title={account}>
              {account.slice(0, 6)}…{account.slice(-4)}
            </span>
          ))}
      </header>
      {connectionError && (
        <p role="alert" className="connection-error">
          {connectionError}
        </p>
      )}
      <main className="playground">
        <section className="settings" aria-label="Configure widget">
          <h1>Deposit playground</h1>
          {walletChoice}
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
              <input
                type="color"
                value={color ?? defaultColor}
                onChange={(e) => setColor(e.currentTarget.value)}
              />
            </label>
          </div>
        </section>
        <section className="preview" aria-label="Live widget preview" data-theme={theme}>
          <NexusProvider
            provider={account ? provider : undefined}
            config={{
              network: "mainnet",
              identity: { clientId: import.meta.env.VITE_NEXUS_CLIENT_ID || undefined },
            }}
          >
            <NexusWidget connectedAddress={account} config={config} />
          </NexusProvider>
          <p>Mainnet demo. Confirmed wallet transactions use real funds.</p>
        </section>
      </main>
    </>
  );
}
