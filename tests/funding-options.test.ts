import { describe, expect, it } from "vitest";
import type { Balance, Chain, Token } from "../src/api/client";
import { assetId } from "../src/flows/funding";
import { formatTokenBalance, fundingOptions } from "../src/flows/funding-options";
import type { FundingCatalog } from "../src/flows/useFundingCatalog";

const address = "0x1111111111111111111111111111111111111111";
const mainnet = {
  chainId: "EVM_1",
  address,
  decimals: 6,
  actualBalance: "1000001",
  usableBalance: "875001",
  usable: true,
  symbol: "USDC",
  valueUsd: 1.000001,
  providers: [{ id: "relay" }],
} as Balance;
const base = { ...mainnet, chainId: "EVM_8453", valueUsd: 5 };
const low = { ...mainnet, chainId: "EVM_10", valueUsd: 0.8 };
const unknown = { ...mainnet, chainId: "EVM_100", valueUsd: null };
const ids = [mainnet, base, low, unknown].map((asset) => assetId(asset.chainId, asset.address));
const catalog = {
  token: { chainId: base.chainId, address } as Token,
  balances: [unknown, low, mainnet, base],
  chains: [mainnet, base, low, unknown].map(
    (asset) =>
      ({
        chainId: asset.chainId,
        asSource: ["relay"],
      }) as Chain,
  ),
  partialBalances: false,
} satisfies FundingCatalog;

describe("funding token options", () => {
  it("shows the wallet picker’s stablecoin and native-token precision without rounding up", () => {
    expect(formatTokenBalance("36909999", 6, "USDC")).toBe("36.9");
    expect(formatTokenBalance("29239999", 6, "USD₮0")).toBe("29.23");
    expect(formatTokenBalance("597917039999999999", 18, "LINK")).toBe("0.59791703");
  });

  it("sorts by reported fiat balance and can replace one source without offering duplicates", () => {
    const rows = fundingOptions(catalog, [ids[0], ids[1]], "exact-in", ids[1]);
    expect(rows.map((row) => row.id)).toEqual([ids[1], ids[2], ids[3]]);
    expect(rows[0].balanceLabel).toBe("1 USDC");
    expect(rows[1]).toMatchObject({ disabledReason: undefined });
    expect(rows[2]).toMatchObject({ fiatLabel: undefined });
    expect(catalog.balances[0]).toBe(unknown);
  });

  it("keeps selected manual sources visible and preserves backend availability", () => {
    const unavailable = {
      ...catalog,
      balances: catalog.balances.map((asset) => ({ ...asset, usable: false })),
    };
    const rows = fundingOptions(unavailable, [ids[2]], "exact-out");
    expect(rows.map((row) => row.id)).toEqual([ids[1], ids[0], ids[2], ids[3]]);
    expect(rows[0]).toMatchObject({ disabledReason: undefined, balanceLabel: "0.87 USDC" });
    expect(rows[1].disabledReason).toMatch(/unavailable/);
    expect(rows[2]).toMatchObject({ disabledReason: undefined });
  });
});
