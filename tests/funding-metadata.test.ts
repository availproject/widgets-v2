import { afterEach, expect, it, vi } from "vitest";
import { createIntentClient } from "../src/api/client";
import { loadFundingMetadata, peekFundingMetadata } from "../src/flows/funding-metadata";

const baseUrl = "https://catalog.example/middleware";
const chain = "EVM_8453";
const address = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const signal = () => new AbortController().signal;

function fixture(clientId: string, gate?: Promise<void>) {
  const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
    await gate;
    const url = new URL(String(input));
    if (url.pathname.endsWith("/chains"))
      return Response.json([{ chainId: url.searchParams.get("destinationChain") }]);
    return Response.json({
      tokens: [
        { chainId: url.searchParams.get("chainId"), address: url.searchParams.get("contract") },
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
