import type { WidgetDiagnostics } from "./diagnostics/logger.js";
import type { TelemetryConfig } from "./diagnostics/transport.js";
import type { Address, Hex } from "./evm.js";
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

export interface DepositDestinationToken {
  address: Address;
  symbol: string;
  decimals: number;
  logo?: string;
}

export interface DepositExecuteConfig {
  to: Address;
  gas: bigint;
  data?: Hex;
  value?: bigint;
  tokenApproval?: { toTokenAddress: Address; amount: bigint; spender: Address };
}

export type ExecuteDeposit = (
  tokenSymbol: string,
  tokenAddress: Address,
  amount: bigint,
  chainId: number,
  user: Address,
) => DepositExecuteConfig;

export interface DepositAppearance extends Appearance {
  heading?: string;
  appName?: string;
  appLogoURL?: string;
  mode?: Appearance["theme"];
}

interface CommonDepositConfig {
  title?: string;
  mode?: "deposit";
  appearance?: DepositAppearance;
  diagnostics?: WidgetDiagnostics;
  telemetry?: TelemetryConfig;
  apiBaseUrl?: string;
  clientId?: string;
  onramp?: { enabled: boolean; clientSource?: string; returnUrl?: string };
  prefill?: { amount?: string };
  validation?: { minAmount?: string; maxAmount?: string };
  /** Open the host's wallet connector, even before a provider exists. Supply the connected
   * EIP-1193 provider to NexusProvider when ready. Async handlers are awaited. */
  onConnect?: () => void;
}

export interface ResolvedWidgetConfig extends CommonDepositConfig {
  route?: "exactIn" | "exactOut";
  destination?: Destination;
  destinationToken?: DepositDestinationToken;
}

export interface LegacyDepositConfig extends CommonDepositConfig {
  mode: "deposit";
  route?: "exactInput" | "exactOutput";
  destination: { chain: number; tokens: readonly DepositDestinationToken[] };
  depositAddress: Address;
  executeDeposit: ExecuteDeposit;
  enableOnRamp?: boolean;
  theme?: Appearance["theme"];
  /** Set only if the contract credits the callback's user even when a relayer executes it. */
  creditsBeneficiary?: boolean;
}

export type WidgetConfig = ResolvedWidgetConfig | LegacyDepositConfig;
