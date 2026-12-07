import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createIntentClient } from "../src/api/client";
import ExactOut from "../src/flows/exact-out/ExactOut";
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
