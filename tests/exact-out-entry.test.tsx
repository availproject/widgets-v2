import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createIntentClient } from "../src/api/client";
import type { Balance, Quote } from "../src/api/types";
import ExactOut from "../src/flows/exact-out/ExactOut";
import { QuoteFunding } from "../src/flows/exact-out/QuoteFunding";
import type { DepositFlowProps } from "../src/flows/types";

const account = "0x1111111111111111111111111111111111111111";
const token = "0x2222222222222222222222222222222222222222";

function entry(config: DepositFlowProps["config"]) {
  return renderToStaticMarkup(
    <ExactOut
      account={account}
      config={config}
      client={createIntentClient({ clientId: "exact-out-entry" })}
      provider={{ request: vi.fn() }}
      onBack={vi.fn()}
      onAction={vi.fn()}
    />,
  );
}

it("shows the configured amount editor and pending funding panel on the first render", () => {
  const html = entry({
    route: "exactOut",
    title: "Deposit on Arbitrum",
    destination: { chainId: 42161, token, recipient: account },
    destinationToken: { address: token, symbol: "USDT0", decimals: 6 },
    prefill: { amount: "12.34" },
  });
  expect(html).toContain("Deposit on Arbitrum");
  expect(html).toContain('aria-label="Amount to deposit"');
  expect(html).toContain('value="12.34"');
  expect(html).toContain("USDT0");
  expect(html).toContain('aria-label="Funding assets"');
  expect(html).toContain('role="status">Loading funding assets…');
  expect(html).not.toContain("0 USDT0");
  expect(html).not.toContain("$0.00");
});

it("keeps the empty editor visible with a retry when funding metadata is unavailable", () => {
  const html = entry({ route: "exactOut" });
  expect(html).toContain('aria-label="Amount to deposit"');
  expect(html).toContain('placeholder="0"');
  expect(html).toContain("Enter amount");
  expect(html).toContain("Try again");
  expect(html).toContain('role="alert"');
  expect(html).not.toContain("0 Token");
});

it("shows required source amounts with their chain, verification and quote value in display order", () => {
  const balance = (symbol: string, verified: boolean, chainId: string) => ({
    symbol,
    verified,
    chainId,
    decimals: 6,
    address: token,
    logo: "https://example.com/token.png",
    actualBalance: "200000000",
    usableBalance: "200000000",
    valueUsd: 200,
    usable: true,
    providers: [],
    isNative: false,
    name: symbol,
  });
  const a = balance("USDC", true, "EVM_1");
  const b = balance("DUST", false, "EVM_10");
  const c = balance("ETH", true, "EVM_8453");
  const leg = (asset: Balance, usd: string) => ({
    chainId: asset.chainId,
    tokenSymbol: asset.symbol,
    tokenAddress: asset.address,
    totalRequired: "1234567",
    totalRequiredUsd: usd,
    amount: "1000000",
    amountUsd: "1",
    depositFee: "234567",
    depositFeeUsd: "0.01",
  });
  const catalog = {
    token: { ...a, asSource: [], asDestination: [] },
    balances: [a, b, c],
    partialBalances: false,
    chains: [a, b, c].map((asset) => ({
      chainId: asset.chainId,
      name: asset.chainId,
      asSource: [],
      asDestination: [],
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      logo: "https://example.com/chain.png",
    })),
  };
  const html = renderToStaticMarkup(
    <QuoteFunding
      catalog={catalog}
      quote={
        {
          input: [leg(b, "200"), leg(a, "0.008"), leg(c, "20")],
          isExecutable: true,
          sourceVerdicts: [],
          executionWarnings: [],
        } as unknown as Quote
      }
    />,
  );
  expect(html.indexOf("on EVM_8453")).toBeLessThan(html.indexOf("on EVM_1<"));
  expect(html.indexOf("on EVM_1<")).toBeLessThan(html.indexOf("on EVM_10"));
  expect(html).toContain("1.23 USDC");
  expect(html).toContain("1.234567 USDC");
  expect(html).toContain("&lt;$0.01");
  expect(html).toContain("Unverified");
  expect(html).toContain("https://example.com/chain.png");
});
