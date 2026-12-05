import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { type Balance, createIntentClient } from "../src/api/client";
import { FundingHome } from "../src/flows/FundingHome";
import { useFundingBalances } from "../src/flows/useFundingBalances";

vi.mock("../src/flows/useFundingBalances");

const account = "0x1111111111111111111111111111111111111111";
const usdc: Balance = {
  chainId: "EVM_8453",
  address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  symbol: "USDC",
  name: "USD Coin",
  decimals: 6,
  isNative: false,
  verified: true,
  actualBalance: "93250000",
  usableBalance: "93250000",
  usable: true,
  valueUsd: 93.25,
  providers: [{ id: "relay" }],
};
const unpriced = { ...usdc, chainId: "EVM_1", valueUsd: null, usable: false };

function mountHome(clientId: string) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const client = createIntentClient({ clientId, fetch });
  // Server rendering has no effects. Feed the component the same account-scoped
  // snapshot the browser hook subscribes to, using the real client and decoder.
  vi.mocked(useFundingBalances).mockImplementation((client, account) => {
    const { data, error, ...status } = client.peekBalances(account);
    return {
      balanceData: data,
      balanceStatus: { ...status, error: error instanceof Error ? error.message : undefined },
      observeBalances: () => () => {},
      refreshBalances: () => {},
    };
  });
  const render = (address = account) =>
    renderToStaticMarkup(
      <FundingHome account={address} client={client} onCash={vi.fn()} onWallet={vi.fn()} />,
    );
  return { client, fetch, render };
}

it("requests portfolio data immediately for a connected account without needing the wallet network", () => {
  const { client, render } = mountHome("funding-home-cold");
  expect(render()).toContain(">Loading<");
  expect(useFundingBalances).toHaveBeenLastCalledWith(client, account, true);
});

it.each([
  { name: "complete", balances: [usdc], errored: false, label: "$93.25" },
  { name: "empty", balances: [], errored: false, label: "$0.00" },
  { name: "partial chains", balances: [usdc], errored: true, label: "$93.25 (partial)" },
  {
    name: "unpriced holding",
    balances: [usdc, unpriced],
    errored: false,
    label: "$93.25 (partial)",
  },
  { name: "all unpriced", balances: [unpriced], errored: false, label: "Unavailable" },
  { name: "empty partial", balances: [], errored: true, label: "Unavailable" },
])(
  "shows the appropriate balance for a $name portfolio",
  async ({ name, balances, errored, label }) => {
    const { client, fetch, render } = mountHome(name);
    fetch.mockResolvedValueOnce(Response.json({ balances, errored }));
    await client.loadBalances(account);
    expect(render()).toContain(`Wallet balance: ${label}</small>`);
  },
);

it("retains the last known total after a refresh fails, and keeps it isolated from another account", async () => {
  const { client, fetch, render } = mountHome("funding-home-error");
  fetch.mockResolvedValueOnce(Response.json({ balances: [usdc], errored: false }));
  await client.loadBalances(account);
  fetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await client.loadBalances(account, { force: true });
  expect(render()).toContain("Wallet balance: $93.25 (last known)</small>");
  const other = "0x2222222222222222222222222222222222222222";
  fetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await client.loadBalances(other);
  expect(render(other)).toContain("Wallet balance: Unavailable</small>");
});
