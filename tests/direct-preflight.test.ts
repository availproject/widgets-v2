import { type Hex, numberToHex } from "viem";
import { expect, it } from "vitest";
import { executeDirect, preflightFunding } from "../src/execution/direct";
import type { WalletProvider } from "../src/execution/wallet";

const account = "0x1111111111111111111111111111111111111111";
const token = "0x2222222222222222222222222222222222222222";
const pool = "0x3333333333333333333333333333333333333333";
const approvalHash = `0x${"aa".repeat(32)}` as Hex;
const depositHash = `0x${"bb".repeat(32)}` as Hex;
const amount = 30_371_144n;

function wallet({
  tokenBalance = amount,
  allowance = 0n,
  gasBalance = 1_000_000n,
  revert = false,
} = {}) {
  const actions: string[] = [];
  const provider: WalletProvider = {
    async request({ method, params }) {
      const [arg] = (params ?? []) as [{ to?: string; data?: string }?];
      switch (method) {
        case "eth_accounts":
          return [account];
        case "eth_chainId":
          return "0x2105";
        case "eth_getBalance":
          return numberToHex(gasBalance);
        case "eth_gasPrice":
          return "0x1";
        case "eth_call":
          return numberToHex(arg?.data?.startsWith("0xdd62ed3e") ? allowance : tokenBalance);
        case "eth_estimateGas":
          if (arg?.to === token) {
            actions.push("estimate approval");
            return numberToHex(50_000);
          }
          actions.push("estimate deposit");
          if (allowance < amount || tokenBalance < amount || revert) throw new Error("reverted");
          return numberToHex(200_000);
        case "eth_sendTransaction":
          actions.push(arg?.to === token ? "send approval" : "send deposit");
          return arg?.to === token ? approvalHash : depositHash;
        case "eth_getTransactionReceipt":
          if (params?.[0] === approvalHash) {
            actions.push("approval receipt");
            allowance = amount;
          }
          return { status: "0x1" };
        default:
          throw new Error(`Unexpected RPC ${method}`);
      }
    },
  };
  return {
    actions,
    options: {
      account,
      provider,
      chainId: 8453,
      token,
      recipient: account,
      amount,
      call: () => ({ to: pool, spender: pool }),
    },
  };
}

it("checks the approval and supply gas budget before payment without simulating an unfunded supply", async () => {
  const enough = wallet({ tokenBalance: 0n, gasBalance: 400_000n });
  const low = wallet({ gasBalance: 399_999n });
  await expect(preflightFunding({ ...enough.options, gasLimit: 350_000n })).resolves.toMatchObject({
    requiredGas: 400_000n,
    needsApproval: true,
  });
  await expect(preflightFunding({ ...low.options, gasLimit: 350_000n })).rejects.toThrow(
    /Add native gas/,
  );
  expect(enough.actions).toEqual(["estimate approval"]);
  expect(low.actions).toEqual(["estimate approval"]);
});

it("uses a gas budget for missing tokens even with existing approval", async () => {
  const { options, actions } = wallet({ tokenBalance: 0n, allowance: amount });
  await expect(preflightFunding(options)).rejects.toThrow(/gas budget/);
  await expect(preflightFunding({ ...options, gasLimit: 350_000n })).resolves.toMatchObject({
    requiredGas: 350_000n,
    needsApproval: false,
  });
  expect(actions).toEqual([]);
});

it("estimates the live wallet deposit only after the approval receipt", async () => {
  const { options, actions } = wallet();
  await expect(executeDirect(options)).resolves.toBe(depositHash);
  expect(actions).toEqual([
    "estimate approval",
    "send approval",
    "approval receipt",
    "estimate deposit",
    "send deposit",
  ]);
});

it("surfaces a funded contract revert even with a checkout gas budget", async () => {
  const { options } = wallet({ allowance: amount, revert: true });
  await expect(preflightFunding({ ...options, gasLimit: 350_000n })).rejects.toThrow(
    /could not simulate the deposit/,
  );
});
