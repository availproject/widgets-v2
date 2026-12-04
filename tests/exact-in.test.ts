import { expect, it } from "vitest";
import type { Balance } from "../src/api/client";
import { inputSources } from "../src/flows/exact-in/amounts";
import { fundingWarning } from "../src/flows/exact-in/warning";
import { assetId } from "../src/flows/funding";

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
