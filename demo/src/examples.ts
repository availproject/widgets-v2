import type { Destination } from "@avail-project/widgets";
import { type Address, encodeFunctionData, parseAbi } from "viem";

// Circle's native USDC deployments and Aave's published Base v3 address book.
const baseUsdc = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const arbitrumUsdc = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831";
const pool = "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5";
const supplyAbi = parseAbi([
  "function supply(address asset, uint256 amount, address onBehalfOf, uint16 referralCode)",
]);
// Checkout budget only. The wallet estimates the funded transaction after any approval.
const aaveSupplyGasBudget = 350_000n;

export const examples = {
  base: "USDC to my wallet on Base",
  arbitrum: "USDC to my wallet on Arbitrum",
  aave: "Supply USDC to Aave on Base",
};

export function destination(example: keyof typeof examples, account: Address): Destination {
  switch (example) {
    case "base":
      return { chainId: 8453, token: baseUsdc, recipient: account };
    case "arbitrum":
      return { chainId: 42161, token: arbitrumUsdc, recipient: account };
    case "aave": {
      const measured = import.meta.env.VITE_AAVE_SUPPLY_GAS_LIMIT;
      return {
        gasLimit:
          typeof measured === "string" && /^[1-9]\d*$/.test(measured)
            ? BigInt(measured)
            : aaveSupplyGasBudget,
        chainId: 8453,
        token: baseUsdc,
        recipient: account,
        creditsBeneficiary: true,
        call: (amount, beneficiary) => ({
          to: pool,
          spender: pool,
          data: encodeFunctionData({
            abi: supplyAbi,
            functionName: "supply",
            args: [baseUsdc, amount, beneficiary, 0],
          }),
        }),
      };
    }
  }
}
