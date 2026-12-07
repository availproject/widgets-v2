import { type Address, encodeFunctionData, erc20Abi, type Hex, stringToHex, toHex } from "viem";
import { expect, it, vi } from "vitest";
import { createIntentClient, type Quote } from "../src/api/client";
import { runQuote } from "../src/execution/runner";
import type { ExecutionStep, WalletProvider } from "../src/execution/wallet";

const prefix = "Sign this intent to proceed \n";
const spender = "0x3333333333333333333333333333333333333333";
function fixture() {
  const account: Address = "0x1111111111111111111111111111111111111111";
  const token: Address = "0x2222222222222222222222222222222222222222";
  const other: Address = "0x4444444444444444444444444444444444444444";
  const nativeToken: Address = "0x0000000000000000000000000000000000000000";
  const txHash = `0x${"ab".repeat(32)}` as Hex;
  const signature = `0x${"bb".repeat(65)}` as Hex;
  const message = stringToHex(prefix + txHash);
  const flow: string[] = [];
  const steps: string[] = [];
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
        const typed = JSON.parse(String(params?.[1]));
        expect(params?.[0]).toBe(account);
        const salted = typed.primaryType === "MetaTransaction";
        expect(typed.types.EIP712Domain).toEqual([
          { name: "name", type: "string" },
          { name: "version", type: "string" },
          ...(salted ? [] : [{ name: "chainId", type: "uint256" }]),
          { name: "verifyingContract", type: "address" },
          ...(salted ? [{ name: "salt", type: "bytes32" }] : []),
        ]);
        flow.push("permit");
        return signature;
      }
      if (method === "personal_sign") {
        expect(params).toEqual([message, account]);
        flow.push("intent");
        return signature;
      }
      throw new Error("Unexpected wallet method");
    }),
  };
  const input = [
    {
      chainId: "EVM_1",
      tokenAddress: other,
      tokenSymbol: "OTHER",
      amount: "1",
      depositFee: "0",
      totalRequired: "1",
    },
    {
      chainId: "EVM_1",
      tokenAddress: token,
      tokenSymbol: "USDC",
      amount: "4000418",
      depositFee: "449",
      totalRequired: "4000867",
    },
    {
      chainId: "EVM_1",
      tokenAddress: nativeToken,
      tokenSymbol: "ETH",
      amount: "3",
      depositFee: "0",
      totalRequired: "3",
    },
  ];
  const quote = {
    quoteId: txHash,
    rffHash: txHash,
    input,
    provider: "relay",
    expiry: String(Math.floor(Date.now() / 1000) + 600),
    isExecutable: true,
    executionWarnings: [],
    fees: { protocol: "1" },
    quoteSignature: "0xab",
    rff: {
      nonce: "1",
      parties: [{ universe: "EVM", address: account }],
      sources: input.map((s) => ({
        universe: "EVM",
        chain_id: "0x01",
        contract_address: `0x${s.tokenAddress.slice(2).padStart(64, "0")}`,
        value: s.amount,
        fee: s.depositFee,
      })),
    },
    allowances: [
      {
        chainId: 1,
        owner: account,
        deficit: "1",
        authorizationType: "approve",
        universe: "EVM",
        tokenAddress: other,
        spender,
        current: "0",
        required: "1",
        approval: {
          type: "erc20_approve",
          to: other,
          value: "0",
          data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, 1n] }),
        },
      },
      {
        chainId: 1,
        owner: account,
        spender,
        tokenAddress: token,
        current: "0",
        universe: "EVM",
        required: "4000867",
        deficit: "4000867",
        authorizationType: "permit",
      },
    ],
    submitRequirements: {
      requiredSignatures: [
        {
          kind: "intent",
          universe: "EVM",
          signingScheme: "personal_sign",
          data: { message, messagePrefix: prefix, hash: txHash },
        },
        {
          kind: "sourceApproval",
          universe: "EVM",
          chainId: 1,
          tokenAddress: token,
          signingScheme: "eip712",
          data: {
            domain: { name: "Token", version: "1", chainId: 1, verifyingContract: token },
            types: {
              Permit: [
                { name: "owner", type: "address" },
                { name: "spender", type: "address" },
                { name: "value", type: "uint256" },
                { name: "nonce", type: "uint256" },
                { name: "deadline", type: "uint256" },
              ],
            },
            primaryType: "Permit",
            message: {
              owner: account,
              spender,
              value: "4000867",
              nonce: "35",
              deadline: String(2n ** 256n - 1n),
            },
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
  const options = {
    onStep: (s: ExecutionStep) => steps.push(`${s.id ?? s.kind}/${s.state}`),
    account,
    provider,
    quote,
    client: createIntentClient({ clientId: "test", fetch: fetcher }),
    signed: new WeakMap<object, Hex>(),
    saveCheckpoint: () => {},
  };
  return { options, flow, steps, fetcher };
}

it.each(["exactInput", "exactOutput"] as const)(
  "follows %s quote signature order in the wallet, progress and submit",
  async (tradeType) => {
    const { options, flow, steps } = fixture();
    options.quote.tradeType = tradeType;
    await runQuote(options);
    expect(flow).toEqual(["send", "receipt", "intent", "permit", "send", "receipt", "submit"]);
    expect(
      steps.filter((step) => step.startsWith("intent/") || step.startsWith("permit-1/")),
    ).toEqual(["intent/waiting", "intent/complete", "permit-1/waiting", "permit-1/complete"]);
  },
);

it("reuses a completed intent signature on retry after the permit prompt was declined", async () => {
  const { options, flow } = fixture();
  const wallet = options.provider.request;
  let declined = false;
  options.provider.request = async (args) => {
    if (args.method === "eth_signTypedData_v4" && !declined) {
      declined = true;
      throw Object.assign(new Error("Declined"), { code: 4001 });
    }
    return wallet(args);
  };
  options.quote.allowances[0].deficit = "0";
  options.quote.allowances[0].current = options.quote.allowances[0].required;
  await expect(runQuote(options)).rejects.toMatchObject({ code: 4001 });
  await runQuote(options);
  expect(flow).toEqual(["intent", "permit", "send", "receipt", "submit"]);
});

it.each(["account", "domain", "amount", "hash", "bytes", "missing", "duplicate"] as const)(
  "rejects a mismatched %s before issuing any wallet prompts",
  async (mismatch) => {
    const { options, flow, fetcher } = fixture();
    const list = options.quote.submitRequirements.requiredSignatures;
    const [intent, permit] = list;
    if (intent.kind !== "intent" || permit.kind !== "sourceApproval")
      throw new Error("Invalid fixture");
    if (mismatch === "account") permit.data.message.owner = spender;
    if (mismatch === "domain") permit.data.domain.chainId = 10;
    if (mismatch === "amount") permit.data.message.value = "4000868";
    if (mismatch === "hash") intent.data.hash = spender;
    if (mismatch === "bytes") intent.data.message = "0xcafe";
    if (mismatch === "missing") list.pop();
    if (mismatch === "duplicate") list.push(permit);
    await expect(runQuote(options)).rejects.toThrow(/permission|signature/);
    expect(flow).toEqual([]);
    expect(options.provider.request).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  },
);

it("signs a salt-bound token meta-transaction using its quoted nonce, owner and approval bytes", async () => {
  const { options, flow } = fixture();
  const permit = options.quote.submitRequirements.requiredSignatures[1];
  if (permit.kind !== "sourceApproval") throw new Error("Invalid fixture");
  delete permit.data.domain.chainId;
  permit.data.domain.salt = toHex(1n, { size: 32 });
  permit.data.primaryType = "MetaTransaction";
  permit.data.types = {
    MetaTransaction: [
      { name: "nonce", type: "uint256" },
      { name: "from", type: "address" },
      { name: "functionSignature", type: "bytes" },
    ],
  };
  permit.data.message = {
    nonce: "35",
    from: options.account,
    functionSignature: encodeFunctionData({
      abi: erc20Abi,
      functionName: "approve",
      args: [spender, 4000867n],
    }),
  };
  await runQuote(options);
  expect(flow).toEqual(["send", "receipt", "intent", "permit", "send", "receipt", "submit"]);
});

it("stops before any further prompt or submit if the reviewed quote expires inside the wallet", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const { options, flow, fetcher } = fixture();
    const wallet = options.provider.request;
    options.provider.request = async (args) => {
      const result = await wallet(args);
      if (args.method === "personal_sign") vi.setSystemTime(Number(options.quote.expiry) * 1000);
      return result;
    };
    await expect(runQuote(options)).rejects.toThrow(/expired/);
    expect(flow).toEqual(["send", "receipt", "intent"]);
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it.each([
  "coordinated-overage",
  "unrelated-token",
  "foreign-chain",
  "foreign-signer",
  "rff-value",
  "wrong-prefix",
  "wrong-type",
  "field-reordered",
  "missing-field",
  "extra-type",
  "extra-domain",
  "fake-salt",
  "unbound-nonce",
  "approve-target",
  "approve-value",
  "approve-calldata",
  "native-source",
  "native-value",
] as const)("rejects %s before any wallet method", async (change) => {
  const { options, fetcher } = fixture();
  const quote = options.quote;
  const [intent, permit] = quote.submitRequirements.requiredSignatures;
  if (intent.kind !== "intent" || permit.kind !== "sourceApproval")
    throw new Error("Invalid fixture");
  const allowance = quote.allowances[1];
  const approval = quote.allowances[0].approval;
  if (!approval) throw new Error("Invalid fixture");
  switch (change) {
    case "coordinated-overage":
      allowance.required = allowance.deficit = permit.data.message.value = "9000000";
      break;
    case "unrelated-token":
      allowance.tokenAddress = permit.tokenAddress = permit.data.domain.verifyingContract = spender;
      break;
    case "foreign-chain":
      allowance.chainId = permit.chainId = permit.data.domain.chainId = 10;
      break;
    case "foreign-signer":
      quote.rff.parties[0].address = spender;
      break;
    case "rff-value":
      quote.rff.sources[1].value = "4000000";
      break;
    case "wrong-prefix":
      intent.data.messagePrefix = "Sign an unrelated message";
      intent.data.message = stringToHex(intent.data.messagePrefix + quote.quoteId);
      break;
    case "wrong-type":
      permit.data.types.Permit[2].type = "bytes32";
      break;
    case "field-reordered":
      permit.data.types.Permit.reverse();
      break;
    case "missing-field":
      permit.data.types.Permit.pop();
      break;
    case "extra-type":
      permit.data.types.EIP712Domain = [];
      break;
    case "extra-domain":
      Object.assign(permit.data.domain, { extensions: [1] });
      break;
    case "fake-salt":
      delete permit.data.domain.chainId;
      permit.data.domain.salt = toHex(1n, { size: 32 });
      break;
    case "unbound-nonce":
      permit.data.message.nonce = "-1";
      break;
    case "approve-target":
      approval.to = spender;
      break;
    case "approve-value":
      Object.assign(approval, { value: "1" });
      break;
    case "approve-calldata":
      approval.data = encodeFunctionData({
        abi: erc20Abi,
        functionName: "approve",
        args: [spender, 2n],
      });
      break;
    case "native-source":
      quote.nativeTransactions[0].sourceIndex = 0;
      break;
    case "native-value":
      quote.nativeTransactions[0].value = "4";
      break;
  }
  await expect(runQuote(options)).rejects.toThrow(/permission|signature/);
  expect(options.provider.request).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});
