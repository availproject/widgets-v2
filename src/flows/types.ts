import type { ComponentType, LazyExoticComponent } from "react";
import type { IntentClient } from "../api/client";
import type { ResolvedWidgetConfig } from "../config";
import type { WidgetAction } from "../diagnostics/actions";
import type { Address } from "../evm";
import type { WalletProvider } from "../execution/wallet";

export interface DepositFlowProps {
  initialFunding?: { id: string; amount: string; select: "add" | "change" };
  config: ResolvedWidgetConfig;
  client: IntentClient;
  account: Address;
  provider: WalletProvider;
  onBack(): void;
  onHistory?(): void;
  onError?: (message: string) => void;
  onComplete?: (explorerUrl?: string) => void;
  onAction(action: WidgetAction): void;
}
export type DepositFlow = LazyExoticComponent<ComponentType<DepositFlowProps>>;
