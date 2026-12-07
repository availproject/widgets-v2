import { expect, it } from "vitest";
import type { Balance, Chain } from "../src/api/client";
import { inputSources } from "../src/flows/exact-in/amounts";
import { quoteExactIn } from "../src/flows/exact-in/quote";
import { fundingWarning } from "../src/flows/exact-in/warning";
import { assetId, sourceWarning } from "../src/flows/funding";
import { dollarEstimate, tokenFromDollars } from "../src/flows/spend-value";
import type { DepositFlowProps } from "../src/flows/types";
import type { FundingCatalog } from "../src/flows/useFundingCatalog";

const token = "0x1111111111111111111111111111111111111111";
const dest = { chainId: 1, token, recipient: token } as const;
const balance = {
  chainId: "EVM_1",
  address: token,
  decimals: 6,
  actualBalance: "2000000",
  usableBalance: "1000000",
  symbol: "USDC",
} as Balance;
const key = assetId(balance.chainId, token);
it("preserves base-unit precision and allows direct spending of reserved routing funds", () => {
  expect(inputSources({ [key]: "1.000001" }, [balance], dest)[0].amount).toBe("1000001");
  expect(() => inputSources({ [key]: "1.0000001" }, [balance], dest)).toThrow(/decimal places/);
  expect(() => inputSources({ [key]: "2.000001" }, [balance], dest)).toThrow(/Lower/);
});
it("warns for five sources without imposing a cap", () => {
  expect(fundingWarning(["a", "b", "c", "d", "e"], [], [], key)).toMatch(/more than four/);
});

it("lets a live quote or wallet check a stale lower balance while preserving route restrictions", () => {
  const stale = { ...balance, usable: false, providers: [{ id: "relay" as const }] };
  const supported = { chainId: stale.chainId, asSource: ["relay"] } as Chain;
  const unsupported = { ...supported, asSource: [] };
  expect(inputSources({ [key]: "3" }, [stale], dest, true)[0].amount).toBe("3000000");
  expect(sourceWarning(stale, [supported], true)).toBeUndefined();
  expect(sourceWarning(stale, [unsupported], true)).toMatch(/No provider/);
  expect(sourceWarning(stale, [supported])).toMatch(/unavailable/);
});
it("converts typed USD using the priced usable holding and rounds down to token base units", () => {
  const asset = { ...balance, valueUsd: 3 };
  expect(tokenFromDollars("0.01", asset)).toBe("0.003333");
  expect(tokenFromDollars("0.999999", asset)).toBe("0.333333");
  expect(dollarEstimate("0.5", asset)).toBe(1.5);
  expect(tokenFromDollars("1", { ...asset, valueUsd: null })).toBe("");
});

it("matches the entered gross spend to the route amount plus the source deposit fee", async () => {
  const account = dest.recipient;
  const quoted = {
    tradeType: "exactInput",
    minAmountOut: "3851349",
    input: [
      {
        chainId: "EVM_1",
        tokenAddress: token,
        amount: "4000418",
        depositFee: "449",
        totalRequired: "4000867",
      },
    ],
    output: { chainId: "EVM_1", tokenAddress: token },
    rff: {
      recipient_address: `0x${account.slice(2).padStart(64, "0")}`,
      destination_chain_id: "0x01",
      parties: [{ universe: "EVM", address: `0x${account.slice(2).padStart(64, "0")}` }],
    },
  };
  const props = {
    account,
    config: { destination: dest },
    client: { quote: async () => quoted },
  } as unknown as DepositFlowProps;
  const catalog = {
    token: { chainId: "EVM_1", address: token, decimals: 6 },
    balances: [{ ...balance, actualBalance: "5000000" }],
  } as FundingCatalog;
  const request = () =>
    quoteExactIn(props, catalog, { [key]: "4.000867" }, new AbortController().signal);
  await expect(request()).resolves.toBe(quoted);
  quoted.input[0].totalRequired = "4000868";
  await expect(request()).rejects.toThrow(/source amount/);
  quoted.input[0].totalRequired = "4000867";
  quoted.input[0].depositFee = "100";
  await expect(request()).rejects.toThrow(/source amount/);
});
