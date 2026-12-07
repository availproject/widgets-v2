import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { widgetError } from "./api/errors";
import { isLegacyDepositConfig, normalizeDepositConfig } from "./compat/deposit-config";
import { notifyHost } from "./compat/host-events";
import type { DepositDestinationToken, WidgetConfig } from "./config.js";
import type { Address } from "./evm.js";
import { useWidgetFundingPreload } from "./flows/useWidgetFundingPreload";
import { WidgetPresentation } from "./ui/WidgetPresentation";
import { WidgetDeposit } from "./WidgetDeposit";

export type { WidgetConfig } from "./config.js";

export interface NexusWidgetProps {
  config?: WidgetConfig;
  className?: string;
  connectedAddress?: Address;
  embed?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  onStart?: () => void;
  onComplete?: (explorerUrl?: string) => void;
  onError?: (message: string) => void;
  onConnectClick?: () => void | Promise<void>;
  onConnectWallet?: () => void | Promise<void>;
  onSelectMethod?: (method: "wallet" | "cash") => void;
}

const DestinationPicker = lazy(() => import("./ui/ConfiguredTokenPicker"));
const defaults: WidgetConfig = {};
function ConfigError({
  message,
  onError,
}: {
  message: string;
  onError?: (message: string) => void;
}) {
  const lastReported = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!onError || lastReported.current === message) return;
    lastReported.current = message;
    notifyHost(onError, message);
  }, [message, onError]);
  return (
    <p className="nx-feedback" role="alert">
      {message}
    </p>
  );
}

export function NexusWidget({
  config = defaults,
  className,
  onConnectClick,
  onConnectWallet,
  embed,
  open,
  defaultOpen,
  onOpenChange,
  onClose,
  ...host
}: NexusWidgetProps) {
  const [selected, setSelected] = useState<string>();
  const [pickDestination, setPickDestination] = useState(false);
  const selectDestination = (address: string) => {
    setSelected(address);
    setPickDestination(false);
  };
  const result = useMemo(() => {
    let canChoose = false;
    try {
      const documented = isLegacyDepositConfig(config);
      const tokens: readonly DepositDestinationToken[] = documented
        ? config.destination.tokens
        : [];
      canChoose = Array.isArray(tokens) && tokens.length > 1;
      const choice =
        selected && tokens.find((token) => token.address.toLowerCase() === selected.toLowerCase());
      const choosing =
        documented &&
        tokens.length > 1 &&
        (pickDestination || (config.route === "exactInput" && !choice));
      // Limits use the chosen token's precision. They don't apply to the token picker itself.
      const resolved = normalizeDepositConfig(
        choosing ? { ...config, validation: undefined, prefill: undefined } : config,
        choice ? choice.address : undefined,
      );
      return {
        config: { ...resolved, onConnect: onConnectClick ?? onConnectWallet ?? resolved.onConnect },
        documented,
        tokens,
        choosing,
      };
    } catch (issue) {
      return { error: widgetError(issue), canChoose };
    }
  }, [config, selected, pickDestination, onConnectClick, onConnectWallet]);

  const scope = useWidgetFundingPreload(
    result.config,
    !!result.documented,
    !!result.choosing,
    host.connectedAddress,
  );
  const content = (
    <WidgetPresentation
      appearance={result.config?.appearance}
      embed={embed}
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      onClose={onClose}
      launcherLabel={result.config?.title}
    >
      {(closeWidget) =>
        !result.config ? (
          <>
            <ConfigError
              message={result.error ?? "Check the deposit configuration."}
              onError={host.onError}
            />
            {result.canChoose && (
              <button
                type="button"
                className="nx-secondary"
                onClick={() => setPickDestination(true)}
              >
                Choose another deposit token
              </button>
            )}
          </>
        ) : result.choosing ? (
          <Suspense fallback={<p role="status">Opening deposit tokens…</p>}>
            <DestinationPicker tokens={result.tokens} onSelect={selectDestination} />
          </Suspense>
        ) : (
          <WidgetDeposit
            key={result.documented ? "documented" : "current"}
            {...host}
            config={result.config}
            baseUrl={scope.baseUrl}
            clientId={scope.clientId}
            documented={result.documented}
            closeWidget={closeWidget}
            destinationTokens={result.tokens}
            selectDestination={selectDestination}
          />
        )
      }
    </WidgetPresentation>
  );
  return className ? <div className={className}>{content}</div> : content;
}
