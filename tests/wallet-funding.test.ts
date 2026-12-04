import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { encodeAbiParameters, parseAbiParameters } from "viem";
import { describe, expect, it, vi } from "vitest";
import { createIntentClient } from "../src/api/client";
import type { LocalDeposit } from "../src/execution/local-history";
import { checkPendingReceipts } from "../src/execution/pending-receipts";
import { readWalletAsset } from "../src/execution/wallet-asset";
import WalletFundingGate from "../src/flows/WalletFundingGate";

const account = "0x0000000000000000000000000000000000000001";
const token = "0x0000000000000000000000000000000000000002";
const native = "0x0000000000000000000000000000000000000000";
const hash = `0x${"a".repeat(64)}` as const;

describe("wallet-only deposit eligibility", () => {
  it("reads ERC20 units, token funds and fee funds on the connected network using passive RPCs only", async () => {
    const request = vi.fn(
      async ({ method, params }: { method: string; params?: readonly unknown[] }) => {
        if (method === "eth_chainId") return "0x1";
        if (method === "eth_accounts") return [account];
        if (method === "eth_getBalance") return "0x8";
        if (method === "eth_call") {
          const [call] = (params ?? []) as { data: string }[];
          const data = call?.data ?? "";
          if (data.startsWith("0x70a08231")) return "0x0f4240";
          if (data === "0x313ce567") return encodeAbiParameters(parseAbiParameters("uint8"), [6]);
          if (data === "0x95d89b41")
            return encodeAbiParameters(parseAbiParameters("string"), ["USDC"]);
        }
        throw new Error(`Unexpected request ${method}`);
      },
    );
    await expect(
      readWalletAsset({ account, provider: { request } }, { chainId: 1, token }),
    ).resolves.toEqual({ symbol: "USDC", decimals: 6, balance: 1000000n, gasBalance: 8n });
  });
  it("leaves another network alone and labels native base units when no metadata is provided", async () => {
    const request = vi.fn(async ({ method }: { method: string }) => {
      if (method === "eth_chainId") return "0xa";
      if (method === "eth_accounts") return [account];
      if (method === "eth_getBalance") return "0x2a";
      throw new Error(`Unexpected request ${method}`);
    });
    const ctx = { account, provider: { request } } as const;
    await expect(readWalletAsset(ctx, { chainId: 1, token })).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledTimes(1);
    await expect(readWalletAsset(ctx, { chainId: 10, token: native })).resolves.toMatchObject({
      symbol: "native base units",
      decimals: 0,
      balance: 42n,
    });
    await expect(
      readWalletAsset(ctx, {
        chainId: 10,
        token: native,
        nativeCurrency: { symbol: "ETH", decimals: 18 },
      }),
    ).resolves.toMatchObject({ symbol: "ETH", decimals: 18 });
  });
});

it.each([
  ["0x1", "confirmed"],
  ["0x0", "failed"],
])("reconciles receipt %s on the active network without a send", async (status, expected) => {
  const request = vi.fn(
    async ({ method, params }: { method: string; params?: readonly unknown[] }) => {
      if (method === "eth_accounts") return [account];
      if (method === "eth_chainId") return "0x1";
      if (method === "eth_getTransactionReceipt" && params?.[0] === hash)
        return { status, transactionHash: hash };
      throw new Error(`Unexpected request ${method}`);
    },
  );
  const row: LocalDeposit = {
    id: hash,
    hash,
    chainId: "EVM_1",
    timestamp: 1,
    kind: "direct",
    status: "pending",
  };
  const record = vi.fn();
  await checkPendingReceipts(
    { account, provider: { request } },
    [row, { ...row, chainId: "EVM_10" }, { ...row, status: "confirmed" }],
    record,
  );
  expect(record).toHaveBeenCalledExactlyOnceWith({ ...row, status: expected });
  expect(
    request.mock.calls.filter(([args]) => args.method === "eth_getTransactionReceipt"),
  ).toHaveLength(1);
});

it("keeps the routed screen unmounted while discovering wallet-only funding", () => {
  const fail = () => {
    throw new Error("Backend or wallet access during initial render");
  };
  const client = createIntentClient({ clientId: "test", fetch: fail });
  const html = renderToStaticMarkup(
    createElement(
      WalletFundingGate,
      {
        client,
        account,
        provider: { request: fail },
        onBack: fail,
        onAction: fail,
        config: { destination: { chainId: 1, token, recipient: account } },
      },
      createElement(fail),
    ),
  );
  expect(html).toContain("Checking the destination balance in your wallet");
});
