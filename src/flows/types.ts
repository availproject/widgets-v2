import { type ComponentType, type LazyExoticComponent, lazy } from "react";
import type { IntentClient } from "../api/client";
import type { ResolvedWidgetConfig } from "../config";
import type { WidgetAction } from "../diagnostics/actions";
import type { Address } from "../evm";
import type { WalletProvider } from "../execution/wallet";
import type { CashInitial } from "./cash/catalog";

export interface DepositFlowProps {
  onClose?: () => void;
  onChangeDestination?: () => void;
  config: ResolvedWidgetConfig;
  cashInitial?: CashInitial;
  client: IntentClient;
  account: Address;
  provider: WalletProvider;
  onBack(): void;
  onHistory?(): void;
  onError?: (message: string) => void;
  onComplete?: (explorerUrl?: string) => void;
  onAction(action: WidgetAction): void;
}
export type DepositFlow = LazyExoticComponent<ComponentType<DepositFlowProps>> & {
  preload(): void;
};

export function lazyDepositFlow(
  load: () => Promise<{ default: ComponentType<DepositFlowProps> }>,
): DepositFlow {
  return Object.assign(lazy(load), {
    // Dynamic import shares the module with the eventual render. Render handles load errors.
    preload: () => {
      void load().catch(() => {});
    },
  });
}
