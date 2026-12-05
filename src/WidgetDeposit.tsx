import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createIntentClient } from "./api/client";
import { widgetError } from "./api/errors";
import { notifyHost } from "./compat/host-events";
import type { ResolvedWidgetConfig } from "./config.js";
import type { WidgetAction } from "./diagnostics/actions";
import { createWidgetLogger } from "./diagnostics/logger";
import { createTransport } from "./diagnostics/transport";
import { activityFlow } from "./flows/activity-entry";
import { cashFlow } from "./flows/cash/entry";
import { exactInFlow } from "./flows/exact-in/entry";
import { exactOutFlow } from "./flows/exact-out/entry";
import { FundingHome } from "./flows/FundingHome";
import { IntentRecoveryGate } from "./flows/IntentRecoveryGate";
import { useWallet } from "./NexusProvider";
import type { NexusWidgetProps } from "./NexusWidget";
import { DepositScreenMotion } from "./ui/DepositScreenMotion";
import { Home } from "./ui/Home";
import { ScreenHeader } from "./ui/Screen";
import { WidgetErrorBoundary } from "./ui/WidgetErrorBoundary";

const WalletFundingGate = lazy(() => import("./flows/WalletFundingGate"));
type DepositProps = Pick<
  NexusWidgetProps,
  "connectedAddress" | "onSelectMethod" | "onStart" | "onComplete" | "onError"
> & {
  config: ResolvedWidgetConfig;
  documented: boolean;
  changeToken?: () => void;
};

export function WidgetDeposit({
  config,
  connectedAddress,
  onSelectMethod,
  onStart,
  onComplete,
  onError,
  documented,
  changeToken,
}: DepositProps) {
  const [page, setPage] = useState<"home" | "wallet" | "cash" | "history">(
    documented && !config.onramp?.enabled ? "wallet" : "home",
  );
  const wallet = useWallet();
  const [error, setError] = useState("");
  const [connecting, setConnecting] = useState(false);
  const connectionPending = useRef(false);
  const canConnect = Boolean(config.onConnect || wallet.provider);
  const identifiedHost = Boolean(config.clientId?.trim()) || wallet.explicitIdentity;
  const requireIdentity = documented || wallet.providerConfigured;
  const disabled = wallet.config.observability.disableLogging;
  const telemetry = disabled || (requireIdentity && !identifiedHost) ? undefined : config.telemetry;
  const onAction = useMemo(() => createTransport(telemetry), [telemetry]);
  const log = useMemo(() => createWidgetLogger(config.diagnostics), [config.diagnostics]);
  const clientId =
    config.clientId ??
    (documented || wallet.providerConfigured ? wallet.config.identity.clientId : "widgets-v3");
  const flowConfig = useMemo(() => ({ ...config, clientId }), [config, clientId]);
  const wrongAccount = Boolean(
    connectedAddress &&
      wallet.account &&
      wallet.account.toLowerCase() !== connectedAddress.toLowerCase(),
  );
  const account = wrongAccount ? undefined : wallet.account;
  const reportError = useCallback((message: string) => notifyHost(onError, message), [onError]);
  const complete = useCallback((url?: string) => notifyHost(onComplete, url), [onComplete]);
  const api = useMemo(() => {
    try {
      return {
        client: createIntentClient({
          baseUrl: config.apiBaseUrl,
          clientId,
        }),
      };
    } catch (e) {
      return { error: widgetError(e) };
    }
  }, [config.apiBaseUrl, clientId]);
  useEffect(() => {
    onAction("widget.opened");
    if (!disabled) log("info", "widget.opened");
  }, [disabled, log, onAction]);
  useEffect(() => {
    if (account) onAction("wallet.connected");
  }, [onAction, account]);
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
    if (connectionPending.current || !canConnect) return;
    connectionPending.current = true;
    setConnecting(true);
    setError("");
    try {
      if (config.onConnect) await config.onConnect();
      else await wallet.connect();
    } catch (e) {
      const message = widgetError(e);
      setError(message);
      reportError(message);
    } finally {
      connectionPending.current = false;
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
  const contextKey = [
    account,
    config.route,
    dest?.chainId,
    dest?.token,
    dest?.recipient,
    dest?.creditsBeneficiary,
    config.validation?.minAmount,
    config.validation?.maxAmount,
    clientId,
    config.apiBaseUrl,
  ].join("/");
  const identity = `${contextKey}/${page}`;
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
      if (action === (page === "cash" ? "onramp.started" : "deposit.started")) notifyHost(onStart);
      onAction(action);
    },
    [account, api.client, onAction, page, onStart],
  );
  const openHistory = () => {
    onAction("history.opened");
    setPage("history");
  };
  const homeProps = {
    title:
      config.title ??
      (config.appearance?.appName ? `Deposit to ${config.appearance.appName}` : undefined),
    cashEnabled: config.onramp?.enabled,
    onWallet: () => choose("wallet"),
    onCash: () => choose("cash"),
    onChangeToken: changeToken,
  };
  const flowProps =
    api.client && account && wallet.provider
      ? {
          config: flowConfig,
          client: api.client,
          provider: wallet.provider,
          account,
          onBack: home,
          onAction: onFlowAction,
          onHistory: openHistory,
          onError: reportError,
          onComplete: complete,
        }
      : undefined;
  const routedScreen = (
    initialFunding?: import("./flows/types").DepositFlowProps["initialFunding"],
  ) =>
    Flow !== undefined && flowProps ? (
      <Flow {...flowProps} initialFunding={initialFunding} />
    ) : (
      <section className="nx-panel">
        <ScreenHeader title="Deposit" onBack={home} />
        <p role="status">Routed funding is unavailable in this build.</p>
      </section>
    );
  const screen = (
    <WidgetErrorBoundary
      key={identity}
      onReturn={home}
      onError={() => {
        reportError("The deposit screen could not be displayed.");
      }}
    >
      {page === "home" ? (
        account && wallet.provider && api.client ? (
          <FundingHome
            key={identity}
            {...homeProps}
            account={account}
            provider={wallet.provider}
            client={api.client}
            destinationChain={dest?.chainId}
          />
        ) : (
          <Home {...homeProps} />
        )
      ) : !api.client ||
        !wallet.provider ||
        !account ||
        !flowProps ||
        (!Flow && page !== "wallet") ? (
        <section className="nx-panel">
          <ScreenHeader title={page === "history" ? "Deposit history" : "Deposit"} onBack={home} />
          <p className="nx-muted" role="status">
            {api.error ??
              (wrongAccount
                ? "Switch to the wallet account selected in the host app to continue."
                : account && !Flow
                  ? "This deposit option is unavailable in this build."
                  : canConnect
                    ? "Connect your wallet to continue."
                    : "Connect a wallet in the host app to continue.")}
          </p>
          {(error || wallet.error) && (
            <p className="nx-feedback" role="alert">
              {error || wallet.error}
            </p>
          )}
          {!api.error && !account && canConnect && (
            <div className="nx-actions">
              <button className="nx-primary" type="button" onClick={connect} disabled={connecting}>
                {connecting ? "Connecting…" : "Connect wallet"}
              </button>
            </div>
          )}
        </section>
      ) : (
        <Suspense fallback={<p role="status">Opening deposit…</p>}>
          <IntentRecoveryGate
            key={identity}
            enabled={page === "wallet"}
            config={flowConfig}
            account={account}
            client={api.client}
            onBack={home}
          >
            {page === "wallet" ? (
              <WalletFundingGate {...flowProps}>{routedScreen}</WalletFundingGate>
            ) : (
              routedScreen()
            )}
          </IntentRecoveryGate>
        </Suspense>
      )}
    </WidgetErrorBoundary>
  );
  return <DepositScreenMotion key={contextKey}>{screen}</DepositScreenMotion>;
}
