import { expect, it } from "vitest";
import {
  type HistoryEntry as ApiEntry,
  type Chain,
  createIntentClient,
  type Token,
} from "../src/api/client";
import type { LocalDeposit } from "../src/execution/local-history";
import {
  activityEntries,
  createHistoryFeed,
  historyAssetRefs,
} from "../src/flows/activity-history";

it("keeps successful history pages and local deposits while retrying only the failed source and offset", async () => {
  let externalReady = false;
  const calls: string[] = [];
  const client = createIntentClient({
    clientId: "test",
    fetch: async (input) => {
      const url = new URL(String(input));
      const source = url.pathname.split("/").at(-1);
      const offset = Number(url.searchParams.get("offset"));
      calls.push(`${source}/${offset}`);
      if (source === "rffs-external" && offset === 1 && !externalReady) {
        return Response.json({}, { status: 503 });
      }
      const hashes = source === "rffs" ? ["0xAA", "0xbb"] : ["0xaa", "0xcc"];
      return Response.json({
        rffs: [{ request_hash: hashes[offset], status: "fulfilled", created_at: 10 + offset }],
        total: 2,
      });
    },
  });
  const local: LocalDeposit[] = [
    { id: "local", kind: "direct", status: "confirmed", chainId: "1", timestamp: 20000 },
  ];
  const nexus = createHistoryFeed(client, "account", "nexus");
  const external = createHistoryFeed(client, "account", "external");
  const entries = () =>
    activityEntries(
      [...nexus.state.getSnapshot().rows, ...external.state.getSnapshot().rows],
      local,
    );

  await Promise.all([nexus.load(), external.load()]);
  expect(entries().map((entry) => entry.id.toLowerCase())).toEqual(["local", "0xaa"]);
  await Promise.all([nexus.load(), external.load()]);
  expect(nexus.state.getSnapshot()).toMatchObject({ nextOffset: null });
  expect(external.state.getSnapshot()).toMatchObject({ nextOffset: 1, error: expect.any(String) });
  expect(entries().map((entry) => entry.id.toLowerCase())).toEqual(["local", "0xbb", "0xaa"]);

  externalReady = true;
  await Promise.all([external.load(), external.load()]);
  expect(external.state.getSnapshot()).toMatchObject({ nextOffset: null, loading: false });
  expect(external.state.getSnapshot().error).toBeUndefined();
  expect(entries().map((entry) => entry.id.toLowerCase())).toEqual([
    "local",
    "0xbb",
    "0xcc",
    "0xaa",
  ]);
  expect(calls).toEqual([
    "rffs/0",
    "rffs-external/0",
    "rffs/1",
    "rffs-external/1",
    "rffs-external/1",
  ]);
});

it("formats the signed destination amount and links each record to its own explorer", () => {
  const intentHash = "0x88be27bb8d739598dbab028d0fd26c660e6c2e995f13a60318c2b4e71bf6c8f9";
  const directHash = `0x${"ab".repeat(32)}` as const;
  const cashHash = `0x${"cd".repeat(32)}` as const;
  const output = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
  const input = "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9";
  const padded = (address: string) => `0x${address.slice(2).padStart(64, "0")}`;
  const remote = {
    request_hash: intentHash,
    status: "fulfilled",
    created_at: 10,
    request: {
      destination_chain_id: "0x2105",
      destinations: [{ contract_address: padded(output), value: "3851349" }],
      sources: [{ chain_id: "0xa4b1", contract_address: padded(input) }],
    },
  } as ApiEntry;
  const chain = (chainId: string, name: string, explorerUrl: string) =>
    ({
      chainId,
      name,
      explorerUrl,
      asSource: [],
      asDestination: [],
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    }) satisfies Chain;
  const token = (chainId: string, address: string, symbol: string) =>
    ({
      chainId,
      address,
      symbol,
      name: symbol,
      decimals: 6,
      isNative: false,
      verified: true,
      asSource: [],
      asDestination: [],
    }) satisfies Token;
  const catalog = {
    chains: [
      chain("EVM_8453", "Base", "https://basescan.org/"),
      chain("EVM_42161", "Arbitrum", "https://arbiscan.io/"),
    ],
    tokens: new Map([
      [`EVM_8453:${output}`, token("EVM_8453", output, "USDC")],
      [`EVM_42161:${input}`, token("EVM_42161", input, "USDT")],
    ]),
  };
  const local: LocalDeposit[] = [
    {
      id: directHash,
      kind: "direct",
      status: "confirmed",
      chainId: "8453",
      timestamp: 3000,
      hash: directHash,
    },
    {
      id: "session",
      kind: "cash",
      status: "confirmed",
      chainId: "EVM_42161",
      timestamp: 4000,
      hash: cashHash,
      token: input,
      amountLabel: "1.25 USDT",
    },
    {
      id: "pending",
      kind: "cash",
      status: "pending",
      chainId: "EVM_8453",
      timestamp: 5000,
      token: output,
      tokenLogo: "https://logos.example/usdc.png",
      estimateLabel: "30.371144 USDC",
    },
  ];
  expect(historyAssetRefs([remote], local)).toContainEqual({ chainId: "EVM_8453", token: output });
  expect(activityEntries([remote], local, catalog)).toMatchObject([
    {
      id: intentHash,
      amount: "3.851349",
      minimum: true,
      asset: { symbol: "USDC", chain: "Base" },
      sources: [{ symbol: "USDT", chain: "Arbitrum" }],
      href: `https://nexus-v2.mainnet.avail.so/rff/${intentHash}`,
    },
    {
      id: "pending",
      amount: "30.371144",
      estimated: true,
      asset: { symbol: "USDC", logo: "https://logos.example/usdc.png" },
      href: undefined,
    },
    {
      id: "session",
      method: "cash",
      amount: "1.25",
      asset: { symbol: "USDT" },
      href: `https://arbiscan.io/tx/${cashHash}`,
    },
    { id: directHash, href: `https://basescan.org/tx/${directHash}` },
  ]);
  const invalid = {
    ...remote,
    request_hash: "https://untrusted.test/",
    request: {
      ...remote.request,
      destinations: [{ contract_address: padded(output), value: "-12" }],
    },
  };
  expect(activityEntries([invalid], [], catalog)[0]).toMatchObject({
    amount: undefined,
    minimum: false,
    href: undefined,
  });
  expect(
    activityEntries([], [local[0]], undefined, {
      chainId: 8453,
      explorerUrl: "https://basescan.org/",
    })[0]?.href,
  ).toBe(`https://basescan.org/tx/${directHash}`);
  const pending = local[2];
  expect(
    activityEntries([], [{ ...pending, amountLabel: "30.1234 USDC", status: "confirmed" }])[0],
  ).toMatchObject({ amount: "30.1234", estimated: false, asset: { symbol: "USDC" } });
  expect(
    activityEntries([], [{ ...pending, token: undefined, estimateLabel: undefined }])[0]?.amount,
  ).toBeUndefined();
});
