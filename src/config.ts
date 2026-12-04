import type { WidgetDiagnostics } from "./diagnostics/logger.js";
import type { TelemetryConfig } from "./diagnostics/transport.js";
import type { Address } from "./evm.js";
import type { DirectOptions } from "./execution/direct.js";
import type { Appearance } from "./ui/WidgetFrame.js";

export interface Destination {
  chainId: number;
  token: Address;
  recipient: Address;
  /** Build a call with the exact reviewed asset amount and the connected beneficiary. */
  call?: DirectOptions["call"];
  /** Set only for a contract whose ABI explicitly credits the supplied beneficiary. */
  creditsBeneficiary?: boolean;
  gasLimit?: bigint;
  /** HTTPS base URL of the destination block explorer, including for wallet-only receipts. */
  explorerUrl?: string;
  /** Display unit for a native deposit without a catalog lookup. Defaults to base units. */
  nativeCurrency?: { symbol: string; decimals: number };
}

export interface WidgetConfig {
  title?: string;
  mode?: "deposit";
  route?: "exactIn" | "exactOut";
  appearance?: Appearance;
  diagnostics?: WidgetDiagnostics;
  telemetry?: TelemetryConfig;
  apiBaseUrl?: string;
  clientId?: string;
  destination?: Destination;
  onramp?: { enabled: boolean; clientSource?: string; returnUrl?: string };
  onConnect?: () => void;
}
