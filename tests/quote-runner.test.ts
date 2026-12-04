import type { Address, Hex } from "viem";
import { expect, it, vi } from "vitest";
import { createIntentClient, type Quote } from "../src/api/client";
import { runQuote } from "../src/execution/runner";
import type { WalletProvider } from "../src/execution/wallet";

it("waits for approvals, signs the permit and intent, and submits the confirmed native deposit", async () => {
  const account: Address = "0x1111111111111111111111111111111111111111";
  const token: Address = "0x2222222222222222222222222222222222222222";
  const txHash = `0x${"ab".repeat(32)}` as Hex;
  const signature = `0x${"bb".repeat(65)}` as Hex;
  const flow: string[] = [];
  const provider: WalletProvider = {
    request: vi.fn(async ({ method, params }) => {
      if (method === "eth_accounts") return [account];
      if (method === "eth_chainId") return "0x1";
      if (method === "eth_sendTransaction") {
        flow.push("send");
        return txHash;
      }
      if (method === "eth_getTransactionReceipt") {
        flow.push("receipt");
        return { status: "0x1" };
      }
      if (method === "eth_signTypedData_v4") {
        expect(JSON.parse(String(params?.[1])).types.EIP712Domain).toContainEqual({
          name: "chainId",
          type: "uint256",
        });
        flow.push("permit");
        return signature;
      }
      if (method === "personal_sign") {
        expect(params).toEqual(["0xcafe", account]);
        flow.push("intent");
        return signature;
      }
      throw new Error("Unexpected wallet method");
    }),
  };
  const quote = {
    quoteId: txHash,
    provider: "relay",
    expiry: String(Math.floor(Date.now() / 1000) + 600),
    isExecutable: true,
    executionWarnings: [],
    fees: { protocol: "1" },
    quoteSignature: "0xab",
    rff: { nonce: "1" },
    allowances: [
      {
        chainId: 1,
        owner: account,
        deficit: "1",
        authorizationType: "approve",
        approval: { to: token, value: "0", data: "0x0102" },
      },
      { chainId: 1, owner: account, deficit: "1", authorizationType: "permit" },
    ],
    submitRequirements: {
      requiredSignatures: [
        {
          kind: "intent",
          universe: "EVM",
          signingScheme: "personal_sign",
          data: { message: "0xcafe" },
        },
        {
          kind: "sourceApproval",
          universe: "EVM",
          chainId: 1,
          tokenAddress: token,
          signingScheme: "eip712",
          data: {
            domain: { name: "Token", version: "1", chainId: 1, verifyingContract: token },
            types: { Permit: [{ name: "owner", type: "address" }] },
            primaryType: "Permit",
            message: { owner: account },
          },
        },
      ],
    },
    nativeTransactions: [
      {
        chainId: 1,
        sourceIndex: 2,
        functionName: "deposit",
        to: token,
        value: "3",
        argsTemplate: {},
        abi: [
          {
            type: "function",
            name: "deposit",
            stateMutability: "payable",
            inputs: [
              { name: "request", type: "tuple", components: [{ name: "nonce", type: "uint256" }] },
              { name: "signature", type: "bytes" },
              { name: "sourceIndex", type: "uint256" },
            ],
            outputs: [],
          },
        ],
        vaultRequest: { nonce: "1" },
      },
    ],
  } as unknown as Quote;
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
    const submitted = JSON.parse(String(init?.body));
    expect(submitted.nativeTxReceipts).toEqual([{ sourceIndex: 2, txHash }]);
    expect(submitted.signatures.map((item: { kind: string }) => item.kind)).toEqual([
      "intent",
      "sourceApproval",
    ]);
    expect(submitted.fees).toEqual(quote.fees);
    expect(submitted.rff).toEqual(quote.rff);
    flow.push("submit");
    return Response.json({ quoteId: txHash, status: "created" });
  });
  await runQuote({
    account,
    provider,
    quote,
    client: createIntentClient({ clientId: "test", fetch: fetcher }),
    saveCheckpoint: () => {},
  });
  expect(flow).toEqual(["send", "receipt", "permit", "intent", "send", "receipt", "submit"]);
});
