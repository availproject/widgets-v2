import { decodeFunctionData, erc20Abi, zeroAddress } from "viem";
import { expect, it, vi } from "vitest";
import type { IntentClient, Quote, QuoteRequest } from "../src/api/client";
import { assertDepositAmount } from "../src/compat/deposit-amount";
import { normalizeDepositConfig } from "../src/compat/deposit-config";
import type { DepositExecuteConfig, LegacyDepositConfig, WidgetConfig } from "../src/config";
import { prepareDirect } from "../src/execution/direct";
import { requestDepositQuote } from "../src/flows/quote";

const user = "0x1111111111111111111111111111111111111111";
const target = "0x2222222222222222222222222222222222222222";
const spender = "0x3333333333333333333333333333333333333333";
const token = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const ethUSDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const legacy: LegacyDepositConfig = {
  mode: "deposit",
  destination: { chain: 8453, tokens: [{ address: token, symbol: "USDC", decimals: 6 }] },
  depositAddress: target,
  executeDeposit: () => ({ to: target, gas: 40_000n, data: "0x1234" }),
};

it("retains v3 config and maps documented defaults, selection, units, funding and appearance", () => {
  const v3 = { route: "exactIn" as const };
  expect(normalizeDepositConfig(v3)).toBe(v3);
  for (const mode of ["send", "swap"]) {
    expect(() => normalizeDepositConfig({ mode } as unknown as WidgetConfig)).toThrow(
      /deposit mode only/,
    );
  }
  const executeDeposit = vi.fn(legacy.executeDeposit);
  const other = { address: ethUSDC, symbol: "OTHER", decimals: 18 } as const;
  const input = {
    ...legacy,
    executeDeposit,
    prefill: { amount: "1" },
    theme: "dark" as const,
    appearance: { mode: "light" as const, heading: "Fund vault", appName: "Vault" },
    enableOnRamp: true,
    destination: { ...legacy.destination, tokens: [...legacy.destination.tokens, other] },
  };
  const resolved = normalizeDepositConfig(input, ethUSDC.toLowerCase());
  expect(resolved).toMatchObject({
    route: "exactOut",
    title: "Fund vault",
    prefill: { amount: "1" },
    onramp: { enabled: true },
    appearance: { theme: "dark", appName: "Vault" },
    destinationToken: other,
    destination: { chainId: 8453, token: ethUSDC, recipient: target, creditsBeneficiary: false },
  });
  expect(resolved.destination?.call?.(42n, user)).toMatchObject({ gas: 40_000n, approval: null });
  expect(executeDeposit).toHaveBeenCalledExactlyOnceWith("OTHER", ethUSDC, 42n, 8453, user);
  expect(() => normalizeDepositConfig(input, user)).toThrow(/configured destination list/);
  expect(normalizeDepositConfig({ ...input, route: "exactInput" }).prefill).toBeUndefined();
});

it("validates token units, approval scope and bounded human-unit limits", () => {
  const build = (change: Partial<DepositExecuteConfig>) =>
    normalizeDepositConfig({
      ...legacy,
      executeDeposit: () => ({ ...legacy.executeDeposit("", token, 10n, 8453, user), ...change }),
    }).destination?.call?.(10n, user);
  expect(() => build({ gas: 0n })).toThrow(/positive bigint gas/);
  expect(() => build({ value: -1n })).toThrow(/native value/);
  expect(() => build({ data: "0x1" })).toThrow(/calldata/);
  expect(() => build({ to: user })).toThrow(/depositAddress/);
  expect(() => build({ tokenApproval: { toTokenAddress: ethUSDC, amount: 10n, spender } })).toThrow(
    /selected ERC-20/,
  );
  expect(() => build({ tokenApproval: { toTokenAddress: token, amount: 11n, spender } })).toThrow(
    /within the reviewed/,
  );
  expect(() =>
    build({ tokenApproval: { toTokenAddress: token, amount: 5n, spender: zeroAddress } }),
  ).toThrow(/valid spender/);
  expect(
    build({ tokenApproval: { toTokenAddress: token, amount: 5n, spender } })?.approval,
  ).toEqual({ spender, amount: 5n });
  expect(() => assertDepositAmount(999_999n, 6, { minAmount: "1" })).toThrow(/at least/);
  expect(() => assertDepositAmount(1_000_001n, 6, { maxAmount: "1" })).toThrow(/at most/);
  expect(() =>
    assertDepositAmount(1_000_000n, 6, { minAmount: "1.0000000", maxAmount: "1" }),
  ).not.toThrow();
  expect(() => assertDepositAmount(1n, 6, { minAmount: ".0000001" })).toThrow(/precision/);
  expect(() => normalizeDepositConfig({ ...legacy, validation: { maxAmount: "0" } })).toThrow(
    /maxAmount/,
  );
});

it("skips unrequested approval and accounts for the gas limit and payable amount on the wallet path", async () => {
  const provider = {
    request: vi.fn(async ({ method, params }: { method: string; params?: readonly unknown[] }) => {
      if (method === "eth_accounts") return [user];
      if (method === "eth_chainId") return "0x2105";
      if (method === "eth_gasPrice") return "0x1";
      if (method === "eth_getBalance") return "0x9c43";
      if (method === "eth_estimateGas") return "0x5208";
      if (method === "eth_call") {
        const [payload] = params as [{ data: string }];
        if (payload.data.startsWith("0x70a08231")) return "0x64";
      }
      throw new Error(`Unexpected ${method}`);
    }),
  };
  const dest = normalizeDepositConfig({
    ...legacy,
    executeDeposit: () => ({ to: target, data: "0x1234", value: 3n, gas: 40_000n }),
  }).destination;
  if (!dest) throw new Error("Expected a normalized destination");
  const plan = await prepareDirect({ ...dest, provider, account: user, amount: 10n });
  expect(plan).toMatchObject({
    needsApproval: false,
    requiredGas: 40_000n,
    deposit: { value: 3n, gas: 40_000n },
  });
  expect(provider.request.mock.calls.filter(([{ method }]) => method === "eth_call")).toHaveLength(
    1,
  );
});

it("routes only attested contracts, preserves exact optional approval and rejects unverified payable routes", async () => {
  const body: QuoteRequest = {
    sender: user,
    recipient: target,
    tradeType: "exactOutput",
    output: { chainId: "EVM_8453", token, amount: "1000000" },
  };
  const reply = {
    provider: "relay",
    tradeType: "exactOutput",
    supportsDestinationCalls: true,
    input: [{ chainId: "EVM_1", tokenAddress: ethUSDC }],
    output: { chainId: "EVM_8453", tokenAddress: token, amount: "1000000" },
    minAmountOut: "1000000",
    rff: {
      destinations: [
        { contract_address: `0x${token.slice(2).padStart(64, "0")}`, value: "1000000" },
      ],
      destination_chain_id: "0x2105",
      recipient_address: `0x${target.slice(2).padStart(64, "0")}`,
      parties: [{ universe: "EVM", address: `0x${user.slice(2).padStart(64, "0")}` }],
    },
  } as Quote;
  const quote = vi.fn(async (_req: QuoteRequest) => reply);
  const client = { quote } as unknown as IntentClient;
  const run = (config: LegacyDepositConfig) =>
    requestDepositQuote(client, body, normalizeDepositConfig(config), user);
  await expect(run(legacy)).rejects.toThrow(/explicitly credit/);
  const approved = { ...legacy, creditsBeneficiary: true };
  await run(approved);
  expect(quote.mock.calls[0][0].destinationCalls).toEqual([
    { to: target, data: "0x1234", value: "0" },
  ]);
  await run({
    ...approved,
    executeDeposit: () => ({
      to: target,
      data: "0x1234",
      gas: 40_000n,
      tokenApproval: { toTokenAddress: token, spender, amount: 77n },
    }),
  });
  const calls = quote.mock.calls[1][0].destinationCalls ?? [];
  expect(calls).toHaveLength(2);
  expect(decodeFunctionData({ abi: erc20Abi, data: calls[0].data as `0x${string}` })).toEqual({
    functionName: "approve",
    args: [spender, 77n],
  });
  await expect(
    run({
      ...approved,
      executeDeposit: () => ({ to: target, data: "0x1234", gas: 40_000n, value: 1n }),
    }),
  ).rejects.toThrow(/native token payment/);
  expect(quote).toHaveBeenCalledTimes(2);
});

it("keeps a positive prefill editable when it is outside the host's deposit limits", () => {
  const config = normalizeDepositConfig({
    ...legacy,
    prefill: { amount: "2" },
    validation: { minAmount: "5" },
  });
  expect(config.prefill?.amount).toBe("2");
  expect(() => assertDepositAmount(2_000_000n, 6, config.validation)).toThrow(/at least/);
});
