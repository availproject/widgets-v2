import type { WidgetDiagnostics } from "./diagnostics/logger";
import type { TelemetryConfig } from "./diagnostics/transport";
import type { Address } from "./evm";
import type { DirectOptions } from "./execution/direct";
import type { Appearance } from "./ui/WidgetFrame";

export interface Destination {
  chainId: number;
  token: Address;
  recipient: Address;
  /** Build a call with the exact reviewed asset amount and the connected beneficiary. */
  call?: DirectOptions["call"];
  /** Set only for a contract whose ABI explicitly credits the supplied beneficiary. */
  creditsBeneficiary?: boolean;
  gasLimit?: bigint;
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
