import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Balance, Chain, Token } from "../src/api/client";
import ExactIn from "../src/flows/exact-in/ExactIn";
import type { DepositFlowProps } from "../src/flows/types";
import { useFundingCatalog } from "../src/flows/useFundingCatalog";

vi.mock("../src/flows/useFundingCatalog");

const account = "0x1111111111111111111111111111111111112222";
const dest = {
  chainId: "EVM_8453",
  address: "0x3333333333333333333333333333333333333333",
  symbol: "USDC",
  decimals: 6,
  logo: "https://assets.example/usdc.svg",
} as Token;
const local: Balance = {
  ...dest,
  actualBalance: "6322780",
  usableBalance: "6322780",
  usable: true,
  valueUsd: 6.32,
  providers: [{ id: "relay" }],
};
const optimism = { ...local, chainId: "EVM_10", actualBalance: "36909999", valueUsd: 36.89 };
const chains = [
  { chainId: "EVM_10", name: "Optimism" },
  { chainId: "EVM_8453", name: "Base" },
].map(
  (c) => ({ ...c, logo: `https://assets.example/${c.chainId}.svg`, asSource: ["relay"] }) as Chain,
);
const catalog = { token: dest, chains, balances: [local, optimism], partialBalances: false };
const fallbackMessage = "Only the destination token could be checked in your wallet.";
function screen(data?: typeof catalog, walletOnly = false) {
  vi.mocked(useFundingCatalog).mockReturnValue({
    catalog: data && { ...data, walletOnly },
    error: walletOnly ? "Could not load assets." : undefined,
    balanceStatus: {
      stale: false,
      refreshing: false,
      partial: walletOnly,
      error: walletOnly ? fallbackMessage : undefined,
    },
    loading: !data,
    retry: vi.fn(),
    observeBalances: () => () => {},
    refreshBalances: vi.fn(),
  });
  const props = {
    account,
    onBack: vi.fn(),
    onAction: vi.fn(),
    config: { route: "exactIn" },
  } as unknown as DepositFlowProps;
  return renderToStaticMarkup(<ExactIn {...props} />);
}

describe("exact-input wallet entry", () => {
  it("opens directly on the token picker while assets load", () => {
    const html = screen();
    expect(html).toContain(">Select Token<");
    expect(html).toContain("0x1111…2222");
    expect(html).toContain('aria-label="Close"');
    expect(html).toContain('aria-label="Search token or chain"');
    expect(html).toContain(">All Chains<");
    expect(html).toContain(">Loading tokens…<");
  });

  it("offers all source assets in fiat order even when the destination asset is held", () => {
    const html = screen(catalog);
    expect(html).toContain('src="https://assets.example/usdc.svg"');
    expect(html).toContain(">Optimism<");
    expect(html.indexOf("36.9 USDC")).toBeGreaterThan(0);
    expect(html.indexOf("6.32 USDC")).toBeGreaterThan(html.indexOf("36.9 USDC"));
    expect(html).not.toContain(">Your Spend<");
  });

  it("keeps a wallet-verified source selectable and offers a catalog retry during an outage", () => {
    const html = screen({ ...catalog, balances: [local] }, true);
    expect(html).toContain(fallbackMessage);
    expect(html).toContain(">Try again<");
    expect(html).toContain("6.32 USDC");
  });
});
