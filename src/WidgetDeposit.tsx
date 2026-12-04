import {
  lazy,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createIntentClient } from "./api/client";
import { widgetError } from "./api/errors";
import { notifyHost } from "./compat/host-events";
import type { DepositDestinationToken, ResolvedWidgetConfig } from "./config.js";
import type { WidgetAction } from "./diagnostics/actions";
import { createWidgetLogger } from "./diagnostics/logger";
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
import { observeFetch } from "./observability/requests";
import { useTransport } from "./observability/useTransport";
import { Home } from "./ui/Home";
import { ScreenHeader } from "./ui/Screen";
import { WidgetErrorBoundary } from "./ui/WidgetErrorBoundary";

const DestinationPicker = lazy(() => import("./ui/ConfiguredTokenPicker"));
type DepositProps = Pick<
  NexusWidgetProps,
  "connectedAddress" | "onSelectMethod" | "onStart" | "onComplete" | "onError"
> & {
  config: ResolvedWidgetConfig;
  baseUrl?: string;
  clientId: string;
  documented: boolean;
  closeWidget?: () => void;
  destinationTokens: readonly DepositDestinationToken[];
  selectDestination: (address: string) => void;
};

export function WidgetDeposit({
  config,
  baseUrl,
  clientId,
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
  const [error, setError] = useState("");
  const [connecting, setConnecting] = useState(false);
  const onAction = useTransport(config.telemetry);
  const api = useMemo(() => {
    try {
      return {
        client: createIntentClient({
          baseUrl: config.apiBaseUrl,
          fetch: onAction.request ? observeFetch(onAction.request) : undefined,
          clientId: config.clientId ?? "widgets-v3",
        }),
      };
    } catch (e) {
      return { error: widgetError(e) };
    }
  }, [config.apiBaseUrl, config.clientId, onAction]);
  const log = useMemo(() => createWidgetLogger(config.diagnostics), [config.diagnostics]);
  useEffect(() => {
    onAction("widget.opened");
    log("info", "widget.opened");
  }, [log, onAction]);
  useEffect(() => {
    if (wallet.account) onAction("wallet.connected");
  }, [onAction, wallet.account]);
  const home = () => {
    onAction("navigation.back");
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
      onAction("wallet.connection.failed");
      setError(widgetError(e));
    } finally {
      connectionPending.current = false;
      setConnecting(false);
    }
  };
  const targetPage = fundingPage(page, Boolean(account && wallet.provider), config.onramp?.enabled);
  // A cold flow can suspend on its module. Commit the next screen when it is ready;
  // return to the picker immediately if the wallet disconnects or cash becomes unavailable.
  const deferredPage = useDeferredValue(targetPage);
  const visiblePage = targetPage === "home" ? "home" : deferredPage;
  const walletFlow = config.route === "exactOut" ? exactOutFlow : exactInFlow;
  const Flow =
    visiblePage === "history" ? activityFlow : visiblePage === "cash" ? cashFlow : walletFlow;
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
    baseUrl,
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
    if (page === "history") return;
    onAction("history.opened");
    navigation.navigate("history", page === "home" ? method : undefined);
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
    onMethodChange: (selected: FundingMethod) => {
      (selected === "cash" ? cashFlow : walletFlow)?.preload();
      navigation.navigate("home", selected);
    },
    opening: opening || targetPage !== "home",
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
  return (
    <WidgetFrame appearance={config.appearance}>
      <WidgetErrorBoundary
        key={identity}
        onReturn={home}
        onError={() => onAction("widget.render.failed")}
      >
        {page === "home" ? (
          <Home
            title={config.title}
            cashEnabled={config.onramp?.enabled}
            onWallet={() => choose("wallet")}
            onCash={() => choose("cash")}
            onHistory={() => {
              onAction("history.opened");
              setPage("history");
            }}
          />
        </>
      ) : !api.client ||
        !wallet.provider ||
        !account ||
        !flowProps ||
        (!Flow && page !== "wallet") ? (
        <section className="nx-panel">
          <ScreenHeader title={page === "history" ? "Deposit history" : "Deposit"} onBack={home} />
          <p className="nx-muted" role="status">
            {api.error ?? "This deposit option is unavailable in this build."}
          </p>
        </section>
      ) : (
        <Suspense fallback={<p role="status">Opening deposit…</p>}>
          <IntentRecoveryGate
            enabled={visiblePage === "wallet"}
            config={flowConfig}
            account={account}
            client={api.client}
            onBack={home}
          >
            <Flow {...flowProps} />
          </IntentRecoveryGate>
        )}
      </WidgetErrorBoundary>
    </Suspense>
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
