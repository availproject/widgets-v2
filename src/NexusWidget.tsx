import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { widgetError } from "./api/errors";
import { isLegacyDepositConfig, normalizeDepositConfig } from "./compat/deposit-config";
import { notifyHost } from "./compat/host-events";
import type { DepositDestinationToken, WidgetConfig } from "./config.js";
import type { Address } from "./evm.js";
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

const TokenSelector = lazy(() =>
  import("./ui/TokenSelector").then(({ TokenSelector }) => ({ default: TokenSelector })),
);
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
  const result = useMemo(() => {
    try {
      const documented = isLegacyDepositConfig(config);
      const tokens: readonly DepositDestinationToken[] = documented
        ? config.destination.tokens
        : [];
      const choice =
        selected && tokens.find((token) => token.address.toLowerCase() === selected.toLowerCase());
      const choosing = tokens.length > 1 && !choice;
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
      return { error: widgetError(issue) };
    }
  }, [config, selected, onConnectClick, onConnectWallet]);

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
      {!result.config ? (
        <>
          <ConfigError
            message={result.error ?? "Check the deposit configuration."}
            onError={host.onError}
          />
          {selected && (
            <button type="button" className="nx-secondary" onClick={() => setSelected(undefined)}>
              Choose another deposit token
            </button>
          )}
        </>
      ) : result.choosing ? (
        <Suspense fallback={<p role="status">Opening deposit tokens…</p>}>
          <TokenSelector
            title="Choose deposit token"
            tokens={result.tokens.map((token) => ({
              id: token.address,
              symbol: token.symbol,
              address: token.address,
              logoUrl: token.logo,
            }))}
            onSelect={setSelected}
          />
        </Suspense>
      ) : (
        <WidgetDeposit
          key={result.documented ? "documented" : "current"}
          {...host}
          config={result.config}
          documented={result.documented}
          changeToken={result.tokens.length > 1 ? () => setSelected(undefined) : undefined}
        />
      )}
    </WidgetPresentation>
  );
  return className ? <div className={className}>{content}</div> : content;
}
