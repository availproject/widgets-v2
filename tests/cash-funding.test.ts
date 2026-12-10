import {
  type Address,
  encodeEventTopics,
  erc20Abi,
  type Hex,
  numberToHex,
  zeroAddress,
} from "viem";
import { beforeEach, expect, it, vi } from "vitest";
import { executeDirect } from "../src/execution/direct";
import type { Checkpoint } from "../src/execution/recovery";
import type { WalletProvider } from "../src/execution/wallet";
import type { CashAsset, CashSession } from "../src/flows/cash/api";
import { createCashClient } from "../src/flows/cash/api";
import { confirmedFunding } from "../src/flows/cash/funding";
import { paymentActions } from "../src/flows/cash/operations";
import type { Payment } from "../src/flows/cash/storage";

const account: Address = "0x1111111111111111111111111111111111111111";
const token: Address = "0x2222222222222222222222222222222222222222";
const hash = `0x${"ab".repeat(32)}` as Hex;
const asset: CashAsset = {
  chainId: "EVM_1",
  token,
  decimals: 6,
  currencyCode: "USDC",
  name: "USDC",
};
const session: CashSession = {
  sessionId: "one",
  state: "SETTLED",
  provider: "provider",
  widgetUrl: null,
  fallbackWidgetUrl: null,
  transaction: {
    chainId: "1",
    walletAddress: account,
    destinationCurrencyCode: "USDC",
    destinationAmount: "10",
    txHash: hash,
  },
};
let rpc: Record<string, unknown>;
let provider: WalletProvider;
beforeEach(() => {
  rpc = {
    eth_accounts: [account],
    eth_chainId: "0x1",
    eth_getBalance: "0x186a0",
    eth_estimateGas: "0x5208",
    eth_gasPrice: "0x1",
    eth_sendTransaction: hash,
  };
  provider = {
    request: vi.fn(async ({ method }) => {
      if (!(method in rpc)) throw new Error(`Unexpected call ${method}`);
      return rpc[method];
    }),
  };
});
it("limits the deposit to the token actually credited by the funding receipt", async () => {
  const transfer = (address: Address, to: Address, value: bigint) => ({
    address,
    topics: encodeEventTopics({ abi: erc20Abi, eventName: "Transfer", args: { from: token, to } }),
    data: numberToHex(value, { size: 32 }),
  });
  rpc.eth_getTransactionReceipt = {
    status: "0x1",
    transactionHash: hash,
    logs: [
      transfer(token, account, 9_000_000n),
      transfer(account, account, 50_000_000n),
      transfer(token, token, 40_000_000n),
    ],
  };
  expect(await confirmedFunding({ provider, account }, session, asset)).toEqual({
    amount: 9_000_000n,
    hash,
  });
  rpc.eth_getTransactionReceipt = { status: "0x0", transactionHash: hash, logs: [] };
  await expect(confirmedFunding({ provider, account }, session, asset)).rejects.toThrow(
    /did not succeed/,
  );
});
it("requires a new review instead of silently changing the native amount when gas moves", async () => {
  await expect(
    executeDirect({
      account,
      provider,
      chainId: 1,
      token: zeroAddress,
      recipient: token,
      amount: 100000n,
      mode: "reserve-gas",
      reviewedAmount: 80000n,
    }),
  ).rejects.toThrow(/Review the updated amount/);
  expect(
    vi.mocked(provider.request).mock.calls.some(([q]) => q.method === "eth_sendTransaction"),
  ).toBe(false);
});
it("allows an explicit retry of a definitively reverted transfer", async () => {
  let checkpoint: Checkpoint | undefined;
  const options = {
    account,
    provider,
    chainId: 1,
    token: zeroAddress,
    recipient: token,
    amount: 10n,
    saveCheckpoint(value: Checkpoint) {
      checkpoint = value;
    },
  };
  rpc.eth_getTransactionReceipt = {
    status: "0x0",
    transactionHash: hash,
    from: account,
    to: token,
  };
  await expect(executeDirect(options)).rejects.toThrow(/reverted/);
  expect(checkpoint?.transactions.deposit).toBeUndefined();
  rpc.eth_getTransactionReceipt = {
    status: "0x1",
    transactionHash: hash,
    from: account,
    to: token,
  };
  await expect(executeDirect({ ...options, checkpoint })).resolves.toBe(hash);
  expect(
    vi.mocked(provider.request).mock.calls.filter(([q]) => q.method === "eth_sendTransaction"),
  ).toHaveLength(2);
});

it("completes a wallet-destination cash payout from its funding receipt without a second transfer", async () => {
  const payment: Payment = {
    key: "one",
    sessionId: session.sessionId,
    asset,
    body: {
      provider: session.provider,
      returnUrl: "https://app.example/onramp/complete",
      countryCode: "IN",
      paymentMethodType: "CARD",
      sourceAmount: "100",
      sourceCurrencyCode: "INR",
      walletAddress: account,
      destination: { chainId: asset.chainId, token },
    },
  };
  rpc.eth_getTransactionReceipt = {
    status: "0x1",
    transactionHash: hash,
    logs: [
      {
        address: token,
        topics: encodeEventTopics({
          abi: erc20Abi,
          eventName: "Transfer",
          args: { from: token, to: account },
        }),
        data: numberToHex(10_000_000n, { size: 32 }),
      },
    ],
  };
  const persist = vi.fn();
  let completion = Promise.resolve();
  const api = {
    ...createCashClient(),
    status: async () => session,
    options: async () => ({
      countries: [],
      selection: { defaultFiat: "INR", fiatCurrencies: ["INR"], cryptoCurrencies: [asset] },
    }),
  };
  paymentActions({
    api,
    account,
    config: {},
    destination: { chainId: 1, token, recipient: account },
    session,
    payment,
    store: { read: () => payment, save: vi.fn(), clear: vi.fn() },
    persist,
    setPayment: vi.fn(),
    setPreview: vi.fn(),
    onAction: vi.fn(),
    setStep: vi.fn(),
    direct: (amount) => ({ account, provider, amount, chainId: 1, token, recipient: account }),
    perform: (_stage, run) => (completion = run(new AbortController().signal)),
  }).deposit();
  await completion;
  expect(persist.mock.calls.at(-1)?.[0]).toMatchObject({
    confirmed: hash,
    receivedLabel: "10 USDC",
  });
  const methods = vi.mocked(provider.request).mock.calls.map(([q]) => q.method);
  expect(methods).not.toContain("eth_sendTransaction");
  expect(methods).not.toContain("eth_estimateGas");
});

it("rejects an internal native payout despite an unrelated increase in the same block", async () => {
  rpc.eth_getTransactionReceipt = { status: "0x1", transactionHash: hash, blockNumber: "0x10" };
  rpc.eth_getTransactionByHash = {
    hash,
    to: token,
    from: "0x3333333333333333333333333333333333333333",
    value: "0x100",
  };
  const original = provider.request;
  provider.request = vi.fn(async (args) => {
    if (args.method === "eth_getBalance") return args.params?.[1] === "0x10" ? "0x100000" : "0x0";
    return original(args);
  });
  const native = { ...asset, token: zeroAddress };
  await expect(confirmedFunding({ provider, account }, session, native)).rejects.toThrow(
    /internal transfer/,
  );
  expect(
    vi.mocked(provider.request).mock.calls.some(([args]) => args.method === "eth_getBalance"),
  ).toBe(false);
  rpc.eth_getTransactionByHash = { hash, to: account, from: token, value: "0x100" };
  await expect(confirmedFunding({ provider, account }, session, native)).resolves.toEqual({
    amount: 256n,
    hash,
  });
});
