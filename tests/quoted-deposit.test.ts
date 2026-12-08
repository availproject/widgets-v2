import { expect, it } from "vitest";
import type { Quote } from "../src/api/types";
import {
  displayDepositAmount,
  hasHighPriceImpact,
  quotedDepositUsd,
} from "../src/flows/quoted-deposit";
import { reviewValues } from "../src/flows/review-values";
import type { FundingCatalog } from "../src/flows/useFundingCatalog";

const quote = {
  tradeType: "exactInput",
  input: [],
  output: { amount: "3970463", amountUsd: "3.969327", chainId: "EVM_8453", tokenAddress: "0xabc" },
  minAmountOut: "3851349",
  minAmountOutUsd: "3.850248",
  fees: { fulfillmentUsd: "0.029946", depositUsd: "0.000449" },
} as unknown as Quote;
const catalog = {
  token: { address: "0xabc", chainId: "EVM_8453", symbol: "USDC", decimals: 6 },
  balances: [],
  chains: [],
} as unknown as FundingCatalog;

it("shows the exact-input guarantee in token units, and preserves its full precision for review", () => {
  const { output } = reviewValues({ quote, catalog });
  expect(output?.amount).toBe("3.851349");
  expect(output && displayDepositAmount(output.amount)).toBe("3.8513");
  expect(quotedDepositUsd(quote)).toBe(3.850248);
  const exactOutput = { ...quote, tradeType: "exactOutput" as const };
  expect(reviewValues({ quote: exactOutput, catalog }).output?.amount).toBe("3.970463");
  expect(quotedDepositUsd(exactOutput)).toBe(3.969327);
});

it("rounds decimal strings without converting token amounts to floating point", () => {
  expect(displayDepositAmount("9007199254740993.45675")).toBe("9007199254740993.4568");
  expect(displayDepositAmount("1.99999")).toBe("2.00");
  expect(displayDepositAmount("0.000001")).toBe("<0.0001");
});

it.each([
  { received: "85", expected: false },
  { received: "81", expected: false },
  { received: "80.999999", expected: true },
  { received: "", expected: false },
])(
  "checks the fee-adjusted 10% boundary with a receive value of $received",
  ({ received, expected }) => {
    const impactQuote = {
      ...quote,
      input: [{ totalRequiredUsd: "55" }, { totalRequiredUsd: "45" }],
      minAmountOutUsd: received,
      fees: { depositUsd: "2", fulfillmentUsd: "8", protocolUsd: "3", solverUsd: "5" },
    } as Quote;
    expect(hasHighPriceImpact(impactQuote)).toBe(expected);
  },
);

it("leaves the warning hidden when fees are unknown or cover the entire spend", () => {
  const impactQuote = {
    ...quote,
    input: [{ totalRequiredUsd: "10" }],
    minAmountOutUsd: "0",
    fees: { depositUsd: "2", fulfillmentUsd: "8" },
  } as Quote;
  expect(hasHighPriceImpact(impactQuote)).toBe(false);
  expect(
    hasHighPriceImpact({ ...impactQuote, fees: { ...impactQuote.fees, fulfillmentUsd: "" } }),
  ).toBe(false);
});
