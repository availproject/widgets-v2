import { type Address, type Hex, zeroAddress } from "viem";
import { expect, it, vi } from "vitest";
import { createIntentClient } from "../src/api/client";
import { executeDirect, prepareDirect } from "../src/execution/direct";
import { type Checkpoint, journal, sendConfirmed } from "../src/execution/recovery";
import { type WalletProvider, withWalletLock } from "../src/execution/wallet";

const account: Address = "0x1111111111111111111111111111111111111111";
const recipient: Address = "0x2222222222222222222222222222222222222222";
const hash = `0x${"ab".repeat(32)}` as Hex;
function wallet(overrides: Record<string, unknown> = {}): WalletProvider {
  const values = {
    eth_accounts: [account],
    eth_chainId: "0x1",
    eth_getBalance: "0x186a0",
    eth_gasPrice: "0x1",
    eth_estimateGas: "0x5208",
    eth_sendTransaction: hash,
    eth_getTransactionReceipt: { status: "0x1" },
    ...overrides,
  };
  return {
    request: vi.fn(async ({ method }) => {
      if (!(method in values)) throw new Error(`Unexpected wallet method: ${method}`);
      return values[method as keyof typeof values];
    }),
  };
}
it("reserves the estimated gas from a native onramp and keeps exact deposits exact", async () => {
  const common = {
    provider: wallet(),
    account,
    recipient,
    amount: 100_000n,
    chainId: 1,
    token: zeroAddress,
  };
  const plan = await prepareDirect({ ...common, mode: "reserve-gas" });
  expect(plan.amount).toBe(79_000n);
  expect(plan.deposit.value).toBe(plan.amount);
  await expect(prepareDirect(common)).rejects.toThrow(/gas/);
});
it("resumes a broadcast direct transfer without sending funds twice", async () => {
  const provider = wallet();
  const common = { provider, account, recipient, amount: 10n, chainId: 1, token: zeroAddress };
  let checkpoint: Checkpoint | undefined;
  await executeDirect({
    ...common,
    saveCheckpoint(value) {
      checkpoint = value;
    },
  });
  await executeDirect({ ...common, checkpoint });
  const calls = vi.mocked(provider.request).mock.calls.map(([args]) => args.method);
  expect(calls.filter((method) => method === "eth_sendTransaction")).toHaveLength(1);
});
it("retains ambiguous broadcasts and clears a declined wallet prompt", async () => {
  const provider = wallet();
  const original = provider.request;
  const rejected = { code: 4001 };
  provider.request = (args) =>
    args.method === "eth_sendTransaction" ? Promise.reject(rejected) : original(args);
  const ledger = journal("quote", {});
  const step = { kind: "native", label: "Send" } as const;
  await expect(
    sendConfirmed({ provider, account }, 1, { to: recipient }, step, "native-0", ledger),
  ).rejects.toBe(rejected);
  expect(ledger.get("native-0")).toBeUndefined();
  ledger.set("native-0", { state: "prompt" });
  await expect(
    sendConfirmed({ provider, account }, 1, { to: recipient }, step, "native-0", ledger),
  ).rejects.toThrow(/already have broadcast/);
});
it("keeps the middleware base path and pairs route constraints as repeated parameters", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json([]));
  const client = createIntentClient({
    baseUrl: "https://service.example/middleware",
    clientId: "demo",
    fetch: fetcher,
  });
  await client.getChains({ sourceChain: ["EVM_1", "EVM_10"], sourceToken: [zeroAddress, account] });
  const [input, init] = fetcher.mock.calls[0];
  expect((input as URL).pathname).toBe("/middleware/api/v1/intent/chains");
  expect((input as URL).searchParams.getAll("sourceChain")).toEqual(["EVM_1", "EVM_10"]);
  expect(new Headers(init?.headers).get("x-nexus-surface")).toBe("nexus-widget");
});

it("rejects a second tab's confirmation without queuing it or opening a wallet popup", async () => {
  const run = vi.fn(async () => "confirmed");
  let heldElsewhere = true;
  const request = vi.fn(
    async (_name: string, _options: unknown, invoke: (lock: object | null) => unknown) =>
      invoke(heldElsewhere ? null : {}),
  );
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", { locks: { request } });
  try {
    const context = { provider: wallet(), account };
    await expect(withWalletLock(context, run)).rejects.toThrow(/open wallet request/);
    expect(run).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledWith(
      expect.any(String),
      { ifAvailable: true },
      expect.any(Function),
    );
    heldElsewhere = false;
    await expect(withWalletLock(context, run)).resolves.toBe("confirmed");
    expect(run).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
