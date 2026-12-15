import { afterEach, expect, it, vi } from "vitest";
import { type Chain, createIntentClient, type Token } from "../src/api/client";
import { loadFundingMetadata, peekFundingMetadata } from "../src/flows/funding-metadata";

const baseUrl = "https://catalog.example/middleware";
const chain = "EVM_8453";
const address = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const signal = () => new AbortController().signal;

const catalogChain = {
  chainId: chain,
  name: "Base",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  asSource: ["relay"],
  asDestination: [],
} satisfies Chain;
const token = {
  chainId: chain,
  address: address.toLowerCase(),
  name: "USD Coin",
  symbol: "USDC",
  decimals: 6,
  isNative: false,
  verified: true,
  asSource: [],
  asDestination: [{ id: "relay" }],
} satisfies Token;

function fixture(clientId: string, gate?: Promise<void>) {
  const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
    await gate;
    const url = new URL(String(input));
    if (url.pathname.endsWith("/chains")) return Response.json([catalogChain]);
    return Response.json({
      tokens: [
        {
          ...token,
          chainId: url.searchParams.get("chainId"),
          address: url.searchParams.get("contract"),
        },
      ],
    });
  });
  return { fetch, client: createIntentClient({ baseUrl, clientId, fetch }) };
}
afterEach(() => vi.useRealTimers());

it("shares a pending destination lookup between a warm client and an editor, and survives either subscriber leaving", async () => {
  const gate = Promise.withResolvers<void>();
  const warm = fixture("catalog-shared", gate.promise);
  const editor = createIntentClient({
    baseUrl: `${baseUrl}/#ignored`,
    clientId: "catalog-shared",
    fetch: vi.fn(),
  });
  const owner = new AbortController();
  const first = loadFundingMetadata(warm.client, chain, address, owner.signal);
  const next = loadFundingMetadata(editor, chain, address.toLowerCase(), signal());
  owner.abort();
  await expect(first).rejects.toMatchObject({ name: "AbortError" });
  expect(warm.fetch).toHaveBeenCalledTimes(2);
  expect(warm.fetch.mock.calls[0][1]?.signal?.aborted).toBe(false);
  gate.resolve();
  const data = await next;
  expect(data.token.address).toBe(address.toLowerCase());
  expect(peekFundingMetadata(editor, chain, address)).toBe(data);
  expect(await loadFundingMetadata(editor, chain, address, signal())).toBe(data);
});

it.each([
  ["chain collection", { tokens: [token] }, {}],
  ["null chain", { tokens: [token] }, [null]],
  ["chain label", { tokens: [token] }, [{ ...catalogChain, name: {} }]],
  ["chain currency", { tokens: [token] }, [{ ...catalogChain, nativeCurrency: null }]],
  ["chain routes", { tokens: [token] }, [{ ...catalogChain, asSource: [null] }]],
  ["token page", null, []],
  ["token collection", { tokens: {} }, []],
  ["null token", { tokens: [null] }, []],
  ["token label", { tokens: [{ ...token, symbol: [] }] }, []],
  ["token precision", { tokens: [{ ...token, decimals: 256 }] }, []],
  ["non-integer precision", { tokens: [{ ...token, decimals: 1.5 }] }, []],
  ["token logo", { tokens: [{ ...token, logo: 42 }] }, []],
  ["token routes", { tokens: [{ ...token, asDestination: [{ id: {} }] }] }, []],
])("rejects an invalid %s response and retries immediately", async (name, page, chains) => {
  const { client, fetch } = fixture(`invalid-${name}`);
  fetch.mockResolvedValueOnce(Response.json(page)).mockResolvedValueOnce(Response.json(chains));
  await expect(loadFundingMetadata(client, chain, address, signal())).rejects.toThrow(
    /invalid deposit assets/,
  );
  expect(peekFundingMetadata(client, chain, address)).toBeUndefined();
  await expect(loadFundingMetadata(client, chain, address, signal())).resolves.toEqual({
    token,
    chains: [catalogChain],
  });
  expect(fetch).toHaveBeenCalledTimes(4);
});

it("separates the endpoint, client, chain and token, and checks capabilities again after five minutes", async () => {
  vi.useFakeTimers();
  const { client, fetch } = fixture("catalog-expiry");
  await loadFundingMetadata(client, chain, address, signal());
  expect(peekFundingMetadata(fixture("another-client").client, chain, address)).toBeUndefined();
  const other = createIntentClient({
    baseUrl: `${baseUrl}-test`,
    clientId: "catalog-expiry",
    fetch,
  });
  expect(peekFundingMetadata(other, chain, address)).toBeUndefined();
  expect(peekFundingMetadata(client, "EVM_1", address)).toBeUndefined();
  expect(peekFundingMetadata(client, chain, "0x1234")).toBeUndefined();
  vi.advanceTimersByTime(5 * 60_000);
  expect(peekFundingMetadata(client, chain, address)).toBeUndefined();
  await loadFundingMetadata(client, chain, address, signal());
  expect(fetch).toHaveBeenCalledTimes(4);
});

it("aborts abandoned requests and allows an editor to retry an unsuccessful warmup", async () => {
  const gate = Promise.withResolvers<void>();
  const { client, fetch } = fixture("catalog-abort", gate.promise);
  const owner = new AbortController();
  const first = loadFundingMetadata(client, chain, address, owner.signal);
  owner.abort();
  await expect(first).rejects.toMatchObject({ name: "AbortError" });
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
  gate.resolve();
  fetch.mockResolvedValueOnce(Response.json({ tokens: [] }));
  await expect(loadFundingMetadata(client, chain, address, signal())).rejects.toThrow(
    /unavailable/,
  );
  expect(peekFundingMetadata(client, chain, address)).toBeUndefined();
  await expect(loadFundingMetadata(client, chain, address, signal())).resolves.toMatchObject({
    token: { chainId: chain },
  });
  expect(fetch).toHaveBeenCalledTimes(6);
});
