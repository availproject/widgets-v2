import type { ComponentType, LazyExoticComponent } from "react";
import type { IntentClient } from "../api/client";
import type { WidgetConfig } from "../config";
import type { WidgetAction } from "../diagnostics/actions";
import type { Address } from "../evm";
import type { WalletProvider } from "../execution/wallet";

export interface DepositFlowProps {
  config: WidgetConfig;
  client: IntentClient;
  account: Address;
  provider: WalletProvider;
  onBack(): void;
  onAction(action: WidgetAction): void;
}
export type DepositFlow = LazyExoticComponent<ComponentType<DepositFlowProps>>;
