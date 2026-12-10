import type { Address, Hex } from "viem";
import { expect, it, vi } from "vitest";
import { confirmedGasLabel } from "../src/execution/receipt-fees";
import { type Checkpoint, journal, sendConfirmed } from "../src/execution/recovery";

const address = `0x${"1".repeat(40)}` as Address;
const one = `0x${"a1".repeat(32)}` as Hex;
const two = `0x${"b2".repeat(32)}` as Hex;
const currency = { symbol: "ETH", decimals: 18 };

it("sums mined approval and deposit execution gas once per hash across checkpoint recovery", async () => {
  let checkpoint: Checkpoint | undefined;
  let hash = one;
  const read = vi.fn(async ({ method }: { method: string }) => {
    if (method === "eth_accounts") return [address];
    if (method === "eth_chainId") return "0x1";
    if (method === "eth_sendTransaction") return hash;
    if (method === "eth_getTransactionReceipt")
      return {
        transactionHash: hash,
        from: address,
        to: address,
        status: "0x1",
        gasUsed: "0x5208",
        effectiveGasPrice: "0x3b9aca00",
      };
    throw new Error("Extra wallet request");
  });
  const send = (kind: "approval" | "deposit") =>
    sendConfirmed(
      { provider: { request: read }, account: address },
      1,
      { to: address },
      { kind, label: kind },
      kind,
      journal("direct", {
        checkpoint,
        collectReceiptGas: true,
        saveCheckpoint(next) {
          checkpoint = next;
        },
      }),
    );
  await send("approval");
  expect(confirmedGasLabel(checkpoint, currency)).toBeUndefined();
  hash = two;
  await send("deposit");
  await send("deposit");
  expect(read.mock.calls.filter(([x]) => x.method === "eth_sendTransaction")).toHaveLength(2);
  expect(confirmedGasLabel(checkpoint, currency)).toBe("0.000042 ETH");
  expect(confirmedGasLabel(checkpoint)).toBe("42000000000000 native base units");
});

it("keeps old or incomplete receipts unavailable instead of publishing a partial total", () => {
  const checkpoint: Checkpoint = {
    operation: "direct",
    transactions: {
      approval: { state: "confirmed", hash: one },
      deposit: { state: "confirmed", hash: two },
    },
  };
  expect(confirmedGasLabel(checkpoint, currency)).toBeUndefined();
  expect(
    confirmedGasLabel({ ...checkpoint, receiptGas: { [two]: "32" } }, currency),
  ).toBeUndefined();
  expect(
    confirmedGasLabel({ ...checkpoint, receiptGas: { [one]: "1", [two]: null } }, currency),
  ).toBeUndefined();
  expect(
    confirmedGasLabel({ ...checkpoint, receiptGas: { [one]: "0", [two]: "0" } }, currency),
  ).toBe("0 ETH");
});

it("keeps the gas for a reverted attempt after its transaction becomes retryable", () => {
  let checkpoint: Checkpoint | undefined;
  const ledger = journal("direct", {
    collectReceiptGas: true,
    saveCheckpoint(next) {
      checkpoint = next;
    },
  });
  const mined = (hash: Hex, effectiveGasPrice?: string) => ({
    hash,
    receipt: { transactionHash: hash, gasUsed: "0x5208", effectiveGasPrice },
  });
  ledger.set("deposit", undefined, mined(one, "0x1"));
  ledger.set("deposit", { state: "confirmed", hash: two }, mined(two, "0x2"));
  expect(confirmedGasLabel(checkpoint)).toBe("63000 native base units");
  ledger.set("deposit", { state: "confirmed", hash: two }, mined(two));
  expect(confirmedGasLabel(checkpoint)).toBeUndefined();
});
