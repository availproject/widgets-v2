import { isAddress, isHex, maxUint256, zeroAddress } from "viem";
import type {
  DepositExecuteConfig,
  LegacyDepositConfig,
  ResolvedWidgetConfig,
  WidgetConfig,
} from "../config.js";
import { type Address, isNativeToken } from "../evm.js";
import type { DirectCall } from "../execution/direct.js";
import { validateAmountConfig } from "./deposit-amount.js";

export function isLegacyDepositConfig(config: WidgetConfig): config is LegacyDepositConfig {
  return (
    "depositAddress" in config ||
    "executeDeposit" in config ||
    Boolean(config.destination && ("tokens" in config.destination || "chain" in config.destination))
  );
}

function validAddress(value: unknown): value is Address {
  return typeof value === "string" && isAddress(value, { strict: false });
}

function validUint(value: unknown): value is bigint {
  return typeof value === "bigint" && value >= 0n && value <= maxUint256;
}

function checkedCall(
  tx: DepositExecuteConfig,
  target: Address,
  token: Address,
  amount: bigint,
): DirectCall {
  if (!tx || !validAddress(tx.to) || tx.to.toLowerCase() !== target.toLowerCase())
    throw new Error("executeDeposit must target the configured depositAddress.");
  if (!validUint(tx.gas) || tx.gas === 0n)
    throw new Error("executeDeposit must return positive bigint gas.");
  if (
    tx.data !== undefined &&
    (typeof tx.data !== "string" || !isHex(tx.data) || tx.data.length % 2 !== 0)
  )
    throw new Error("executeDeposit returned invalid calldata.");
  if (tx.value !== undefined && !validUint(tx.value))
    throw new Error("executeDeposit returned invalid native value.");
  const native = isNativeToken(token);
  if (native && tx.value !== amount)
    throw new Error("The native value of this deposit must match the reviewed token amount.");
  let approval: DirectCall["approval"] = null;
  const requested = tx.tokenApproval;
  if (requested !== undefined) {
    if (
      !requested ||
      native ||
      !validAddress(requested.toTokenAddress) ||
      requested.toTokenAddress.toLowerCase() !== token.toLowerCase()
    )
      throw new Error("The approval must use the selected ERC-20 deposit token.");
    if (
      !validAddress(requested.spender) ||
      requested.spender === zeroAddress ||
      !validUint(requested.amount) ||
      requested.amount === 0n ||
      requested.amount > amount
    )
      throw new Error(
        "The approval requires a valid spender and a positive amount within the reviewed deposit.",
      );
    approval = { spender: requested.spender, amount: requested.amount };
  }
  return { to: tx.to, data: tx.data, gas: tx.gas, value: tx.value, approval };
}

export function normalizeDepositConfig(
  config: WidgetConfig,
  selectedToken?: string,
): ResolvedWidgetConfig {
  if (
    !config ||
    typeof config !== "object" ||
    (config.mode !== undefined && config.mode !== "deposit")
  )
    throw new Error("This widget supports deposit mode only.");
  if (!isLegacyDepositConfig(config)) {
    if (config.route !== undefined && config.route !== "exactIn" && config.route !== "exactOut")
      throw new Error("Choose exactIn or exactOut for this deposit configuration.");
    return config;
  }
  if (
    config.mode !== "deposit" ||
    !config.destination ||
    !Number.isSafeInteger(config.destination.chain) ||
    config.destination.chain < 1
  )
    throw new Error("Configure a valid destination chain for this deposit.");
  if (
    !validAddress(config.depositAddress) ||
    config.depositAddress === zeroAddress ||
    typeof config.executeDeposit !== "function"
  )
    throw new Error("Configure depositAddress and executeDeposit for this deposit.");
  if (config.route !== undefined && config.route !== "exactInput" && config.route !== "exactOutput")
    throw new Error("Choose exactInput or exactOutput for this deposit configuration.");
  const { chain, tokens } = config.destination;
  if (!Array.isArray(tokens) || !tokens.length)
    throw new Error("Configure at least one destination token.");
  const seen = new Set<string>();
  for (const token of tokens) {
    if (
      !token ||
      !validAddress(token.address) ||
      typeof token.symbol !== "string" ||
      !token.symbol.trim() ||
      !Number.isInteger(token.decimals) ||
      token.decimals < 0 ||
      token.decimals > 255 ||
      (token.logo !== undefined && typeof token.logo !== "string")
    )
      throw new Error("A destination token has an invalid address, symbol or precision.");
    const key = isNativeToken(token.address) ? zeroAddress : token.address.toLowerCase();
    if (seen.has(key)) throw new Error("Each destination token must be configured once.");
    seen.add(key);
  }
  const token =
    selectedToken === undefined
      ? tokens[0]
      : tokens.find((asset) => asset.address.toLowerCase() === selectedToken.toLowerCase());
  if (!token) throw new Error("Choose a token from the configured destination list.");
  const route = config.route === "exactInput" ? "exactIn" : "exactOut";
  validateAmountConfig(
    token.decimals,
    config.validation,
    route === "exactOut" ? config.prefill?.amount : undefined,
  );
  const { appearance } = config;
  return {
    mode: "deposit",
    route,
    destinationToken: token,
    destination: {
      chainId: chain,
      token: token.address,
      recipient: config.depositAddress,
      creditsBeneficiary: config.creditsBeneficiary === true,
      nativeCurrency: isNativeToken(token.address)
        ? { symbol: token.symbol, decimals: token.decimals }
        : undefined,
      call: (amount, account) =>
        checkedCall(
          config.executeDeposit(token.symbol, token.address, amount, chain, account),
          config.depositAddress,
          token.address,
          amount,
        ),
    },
    prefill: route === "exactOut" ? config.prefill : undefined,
    validation: config.validation,
    title: config.title ?? appearance?.heading,
    appearance: {
      ...appearance,
      theme: config.theme ?? appearance?.mode ?? appearance?.theme ?? "light",
    },
    onramp: { ...config.onramp, enabled: config.enableOnRamp ?? config.onramp?.enabled ?? false },
    diagnostics: config.diagnostics,
    telemetry: config.telemetry,
    apiBaseUrl: config.apiBaseUrl,
    clientId: config.clientId,
    onConnect: config.onConnect,
  };
}
