import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createIntentClient } from "./api/client";
import { widgetError } from "./api/errors";
import { notifyHost } from "./compat/host-events";
import type { DepositDestinationToken, ResolvedWidgetConfig } from "./config.js";
import type { WidgetAction } from "./diagnostics/actions";
import { createWidgetLogger } from "./diagnostics/logger";
import { createTransport } from "./diagnostics/transport";
import { activityFlow } from "./flows/activity-entry";
import { cashFlow } from "./flows/cash/entry";
import {
  createDepositNavigation,
  type FundingMethod,
  fundingPage,
} from "./flows/deposit-navigation";
import { exactInFlow } from "./flows/exact-in/entry";
import { exactOutFlow } from "./flows/exact-out/entry";
import { FundingHome } from "./flows/FundingHome";
import { IntentRecoveryGate } from "./flows/IntentRecoveryGate";
import { useWallet } from "./NexusProvider";
import type { NexusWidgetProps } from "./NexusWidget";
import { useStore } from "./store";
import { DepositScreenMotion } from "./ui/DepositScreenMotion";
import { Home } from "./ui/Home";
import { ScreenHeader } from "./ui/Screen";
import { WidgetErrorBoundary } from "./ui/WidgetErrorBoundary";

const DestinationPicker = lazy(() => import("./ui/ConfiguredTokenPicker"));
type DepositProps = Pick<
  NexusWidgetProps,
  "connectedAddress" | "onSelectMethod" | "onStart" | "onComplete" | "onError"
> & {
  config: ResolvedWidgetConfig;
  documented: boolean;
  closeWidget?: () => void;
  destinationTokens: readonly DepositDestinationToken[];
  selectDestination: (address: string) => void;
};

export function WidgetDeposit({
  config,
  connectedAddress,
  onSelectMethod,
  onStart,
  onComplete,
  onError,
  documented,
  closeWidget,
  destinationTokens,
  selectDestination,
}: DepositProps) {
  const [navigation] = useState(() =>
    createDepositNavigation(documented && !config.onramp?.enabled ? "wallet" : "home"),
  );
  const { page, method, opening, message } = useStore(navigation.state);
  const [destinationPickerFor, setDestinationPickerFor] = useState<string>();
  const destinationOpener = useRef<HTMLElement | null>(null);
  const wallet = useWallet();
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
  const priorAccount = useRef(account);
  useEffect(() => navigation.invalidate, [navigation]);
  useEffect(() => {
    if (account) navigation.connected();
    else if (priorAccount.current) navigation.navigate();
    priorAccount.current = account;
  }, [navigation, account]);
  useEffect(() => {
    if (method === "cash" && !config.onramp?.enabled) navigation.navigate();
  }, [method, config.onramp?.enabled, navigation]);
  const home = () => {
    navigation.navigate();
  };
  const choose = (choice: FundingMethod) => {
    void navigation.choose(
      choice,
      Boolean(account && wallet.provider),
      config.onConnect ?? (wallet.provider ? wallet.connect : undefined),
      (selected) => {
        onAction(selected === "wallet" ? "wallet.selected" : "cash.selected");
        notifyHost(onSelectMethod, selected);
      },
      (issue) => {
        reportError(issue);
      },
    );
  };
  const visiblePage = fundingPage(
    page,
    Boolean(account && wallet.provider),
    config.onramp?.enabled,
  );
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
  const identity = `${contextKey}/${visiblePage}`;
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
    navigation.navigate("history");
  };
  const choosingDestination = destinationPickerFor === identity;
  const changeToken =
    destinationTokens.length > 1
      ? () => {
          let active = document.activeElement;
          while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
          destinationOpener.current = active instanceof HTMLElement ? active : null;
          setDestinationPickerFor(identity);
        }
      : undefined;
  const closeDestination = () => {
    setDestinationPickerFor(undefined);
    requestAnimationFrame(() => {
      if (destinationOpener.current?.isConnected)
        destinationOpener.current.focus({ preventScroll: true });
    });
  };
  const homeProps = {
    title:
      config.title ??
      (config.appearance?.appName ? `Deposit to ${config.appearance.appName}` : undefined),
    cashEnabled: config.onramp?.enabled,
    selectedMethod: method,
    onMethodChange: (selected: FundingMethod) => navigation.navigate("home", selected),
    opening,
    feedback: wrongAccount
      ? "Switch to the wallet account selected in the host app to continue."
      : (message ?? wallet.error),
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
          onClose: () => {
            home();
            closeWidget?.();
          },
          onChangeDestination: changeToken,
          onAction: onFlowAction,
          onHistory: openHistory,
          onError: reportError,
          onComplete: complete,
        }
      : undefined;
  const screen = (
    <WidgetErrorBoundary
      key={identity}
      onReturn={home}
      onError={() => {
        reportError("The deposit screen could not be displayed.");
      }}
    >
      {visiblePage === "home" ? (
        account && wallet.provider && api.client ? (
          <FundingHome key={identity} {...homeProps} account={account} client={api.client} />
        ) : (
          <Home {...homeProps} balanceLabel={account ? "Unavailable" : undefined} />
        )
      ) : !api.client || !wallet.provider || !account || !flowProps || !Flow ? (
        <section className="nx-panel">
          <ScreenHeader title={page === "history" ? "Deposit history" : "Deposit"} onBack={home} />
          <p className="nx-muted" role="status">
            {api.error ?? "This deposit option is unavailable in this build."}
          </p>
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
            <Flow {...flowProps} />
          </IntentRecoveryGate>
        </Suspense>
      )}
    </WidgetErrorBoundary>
  );
  return (
    <DepositScreenMotion key={contextKey}>
      {destinationTokens.length > 1 ? (
        <>
          <div hidden={choosingDestination}>{screen}</div>
          {choosingDestination && (
            <div className="nx-destination-picker">
              <Suspense fallback={<p role="status">Opening deposit tokens…</p>}>
                <DestinationPicker
                  tokens={destinationTokens}
                  onBack={closeDestination}
                  onSelect={(address) => {
                    selectDestination(address);
                    closeDestination();
                  }}
                />
              </Suspense>
            </div>
          )}
        </>
      ) : (
        screen
      )}
    </DepositScreenMotion>
  );
}
