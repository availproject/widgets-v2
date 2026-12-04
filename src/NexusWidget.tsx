import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { createIntentClient } from "./api/client";
import { widgetError } from "./api/errors";
import type { WidgetConfig } from "./config.js";
import type { WidgetAction } from "./diagnostics/actions";
import { createWidgetLogger } from "./diagnostics/logger";
import { createTransport } from "./diagnostics/transport";
import { activityFlow } from "./flows/activity-entry";
import { cashFlow } from "./flows/cash/entry";
import { exactInFlow } from "./flows/exact-in/entry";
import { exactOutFlow } from "./flows/exact-out/entry";
import { IntentRecoveryGate } from "./flows/IntentRecoveryGate";
import { useWallet } from "./NexusProvider";
import { Home } from "./ui/Home";
import { ScreenHeader } from "./ui/Screen";
import { WidgetErrorBoundary } from "./ui/WidgetErrorBoundary";
import { WidgetPresentation } from "./ui/WidgetPresentation";

export type { WidgetConfig } from "./config.js";

const initialConfig: WidgetConfig = {};
const WalletFundingGate = lazy(() => import("./flows/WalletFundingGate"));
export function NexusWidget({
  config = initialConfig,
  onSelectMethod,
  className,
  ...presentation
}: {
  config?: WidgetConfig;
  className?: string;
  embed?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  onSelectMethod?: (method: "wallet" | "cash") => void;
}) {
  const [page, setPage] = useState<"home" | "wallet" | "cash" | "history">("home");
  const wallet = useWallet();
  const [error, setError] = useState("");
  const [connecting, setConnecting] = useState(false);
  const api = useMemo(() => {
    try {
      return {
        client: createIntentClient({
          baseUrl: config.apiBaseUrl,
          clientId: config.clientId ?? "widgets-v3",
        }),
      };
    } catch (e) {
      return { error: widgetError(e) };
    }
  }, [config.apiBaseUrl, config.clientId]);
  const onAction = useMemo(() => createTransport(config.telemetry), [config.telemetry]);
  const log = useMemo(() => createWidgetLogger(config.diagnostics), [config.diagnostics]);
  useEffect(() => {
    onAction("widget.opened");
    log("info", "widget.opened");
  }, [log, onAction]);
  const home = () => {
    setError("");
    setPage("home");
  };
  const choose = (method: "wallet" | "cash") => {
    onAction(method === "wallet" ? "wallet.selected" : "cash.selected");
    onSelectMethod?.(method);
    setPage(method);
  };
  const connect = async () => {
    if (connecting) return;
    setConnecting(true);
    setError("");
    try {
      if (config.onConnect) await config.onConnect();
      else await wallet.connect();
    } catch (e) {
      setError(widgetError(e));
    } finally {
      setConnecting(false);
    }
  };
  const Flow =
    page === "history"
      ? activityFlow
      : page === "cash"
        ? cashFlow
        : config.route === "exactOut"
          ? exactOutFlow
          : exactInFlow;
  const dest = config.destination;
  const identity = [
    wallet.account,
    page,
    config.route,
    dest?.chainId,
    dest?.token,
    dest?.recipient,
    config.clientId,
    config.apiBaseUrl,
  ].join("/");
  const account = wallet.account;
  const onFlowAction = useCallback(
    (action: WidgetAction) => {
      if (
        account &&
        (action === "native.sent" ||
          action === "intent.submitted" ||
          action === "deposit.confirmed" ||
          action === "onramp.funded")
      ) {
        api.client?.invalidateBalances(account);
      }
      onAction(action);
    },
    [account, api.client, onAction],
  );
  const flowProps =
    api.client && wallet.account && wallet.provider
      ? {
          config,
          client: api.client,
          provider: wallet.provider,
          account: wallet.account,
          onBack: home,
          onAction: onFlowAction,
        }
      : undefined;
  const routedScreen =
    Flow !== undefined && flowProps ? (
      <Flow {...flowProps} />
    ) : (
      <section className="nx-panel">
        <ScreenHeader title="Deposit" onBack={home} />
        <p role="status">Routed funding is unavailable in this build.</p>
      </section>
    );
  const content = (
    <WidgetPresentation
      {...presentation}
      appearance={config.appearance}
      launcherLabel={config.title}
    >
      <WidgetErrorBoundary key={identity} onReturn={home}>
        {page === "home" ? (
          <Home
            title={config.title ?? config.appearance?.heading}
            cashEnabled={config.onramp?.enabled}
            onWallet={() => choose("wallet")}
            onCash={() => choose("cash")}
            onHistory={() => {
              onAction("history.opened");
              setPage("history");
            }}
          />
        ) : !api.client ||
          !wallet.provider ||
          !wallet.account ||
          !flowProps ||
          (!Flow && page !== "wallet") ? (
          <section className="nx-panel">
            <ScreenHeader
              title={page === "history" ? "Deposit history" : "Deposit"}
              onBack={home}
            />
            <p role="status">
              {api.error ??
                (wallet.account && !Flow
                  ? "This deposit option is unavailable in this build."
                  : "Connect your wallet to continue.")}
            </p>
            {(error || wallet.error) && <p role="alert">{error || wallet.error}</p>}
            {!wallet.account && (
              <button className="nx-primary" type="button" onClick={connect} disabled={connecting}>
                {connecting ? "Connecting…" : "Connect wallet"}
              </button>
            )}
          </section>
        ) : (
          <Suspense fallback={<p role="status">Opening deposit…</p>}>
            <IntentRecoveryGate
              key={identity}
              enabled={page === "wallet"}
              config={config}
              account={wallet.account}
              client={api.client}
              onBack={home}
            >
              {page === "wallet" ? (
                <WalletFundingGate {...flowProps}>{routedScreen}</WalletFundingGate>
              ) : (
                routedScreen
              )}
            </IntentRecoveryGate>
          </Suspense>
        )}
      </WidgetErrorBoundary>
    </WidgetPresentation>
  );
  return className ? <div className={className}>{content}</div> : content;
}
