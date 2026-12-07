import { describe, expect, it } from "vitest";
import type { Balance, Token } from "../src/api/types";
import { portfolioPortionUsd } from "../src/flows/exact-out/amount-shortcut";
import { hasDirectCandidate } from "../src/flows/exact-out/directFunding";
import {
  assertSelectedFunding,
  buildExactOutputRequest,
  resolveSources,
} from "../src/flows/exact-out/fundingRequest";
import { inSourcePool, sourceGroups, unifiedAmount } from "../src/flows/exact-out/source-pool";
import { assetId, parseTokenAmount } from "../src/flows/funding";
import { fundingOptions } from "../src/flows/funding-options";

const token: Token = {
  name: "USD Coin",
  symbol: "USDC",
  address: "0x0000000000000000000000000000000000000001",
  chainId: "EVM_1",
  decimals: 6,
  verified: true,
  isNative: false,
  asSource: [],
  asDestination: [],
};
const usdc: Balance = {
  ...token,
  actualBalance: "1000001",
  usableBalance: "1000001",
  usable: true,
  valueUsd: null,
  providers: [],
};
const alternative: Balance = { ...usdc, chainId: "EVM_10" };
const catalog = { token, balances: [usdc, alternative], chains: [], partialBalances: false };
const account = "0x0000000000000000000000000000000000000002";
const recipient = "0x0000000000000000000000000000000000000003";

describe("exact output funding", () => {
  it("preserves the exact requested output and leaves automatic source selection to the API", () => {
    const request = buildExactOutputRequest(
      account,
      recipient,
      token,
      parseTokenAmount("1.000001", token.decimals),
    );
    expect(request.output.amount).toBe("1000001");
    expect(request).not.toHaveProperty("sources");
    expect(request).not.toHaveProperty("input");
    expect(() => parseTokenAmount("1.0000011", token.decimals)).toThrow("decimal places");
  });
  it("sends explicit sources in the selected order and rejects empty manual selection", () => {
    const ids = [alternative, usdc].map((asset) => assetId(asset.chainId, asset.address));
    const sources = resolveSources(ids, catalog.balances);
    expect(buildExactOutputRequest(account, recipient, token, 1n, sources).sources).toEqual([
      { chainId: alternative.chainId, tokens: [token.address] },
      { chainId: usdc.chainId, tokens: [token.address] },
    ]);
    expect(() => buildExactOutputRequest(account, recipient, token, 1n, [])).toThrow(
      "at least one",
    );
  });
  it("rejects a quote that spends outside the user's manual selection", () => {
    expect(() =>
      assertSelectedFunding([alternative], [{ chainId: usdc.chainId, tokenAddress: usdc.address }]),
    ).toThrow("did not select");
  });
  it("does not override manual cross-chain funding with an available local balance", () => {
    expect(hasDirectCandidate(catalog, 1000001n)).toBe(true);
    expect(hasDirectCandidate(catalog, 1000002n)).toBe(false);
    const stale = { ...catalog, balancesStale: true };
    expect(hasDirectCandidate(stale, 1000002n)).toBe(true);
    expect(hasDirectCandidate(stale, 1000002n, [alternative])).toBe(false);
    expect(hasDirectCandidate(catalog, 5n, [alternative])).toBe(false);
  });
});

it("sets exact-output shortcuts from the total portfolio value with no implicit cap", () => {
  expect(portfolioPortionUsd(99.45, 25, false)).toBe("24.8625");
  expect(portfolioPortionUsd(99.45, 50, true)).toBe("49.72");
  expect(portfolioPortionUsd(99.45, 75, false)).toBe("74.5875");
  expect(portfolioPortionUsd(99.45, 100, false)).toBe("99.45");
  expect(portfolioPortionUsd(undefined, 100, false)).toBeUndefined();
  expect(portfolioPortionUsd(0, 100, false)).toBeUndefined();
});

it("groups verified multichain holdings without losing the chain or token precision, including dust", () => {
  const mainnet = { ...usdc, usableBalance: "22222", valueUsd: 0.02 };
  const base = { ...alternative, decimals: 8, usableBalance: "999999", valueUsd: 0.01 };
  const unverified = { ...mainnet, chainId: "EVM_56", verified: false, valueUsd: 2 };
  const ether = { ...base, symbol: "ETH", chainId: "EVM_8453", isNative: true };
  const items = [mainnet, base, unverified, ether];
  const assets = new Map(items.map((asset) => [assetId(asset.chainId, asset.address), asset]));
  const rows = fundingOptions({ ...catalog, balances: items }, [], "exact-out");
  const groups = sourceGroups(rows, assets);
  const usd = groups.find((group) => group.key === "USDC");
  expect(usd?.rows.map((row) => row.chainId)).toEqual([mainnet.chainId, base.chainId]);
  expect(unifiedAmount(usd?.rows ?? [], assets, "USDC")).toBe("0.03 USDC");
  expect(groups[0].key).toBe(assetId(unverified.chainId, unverified.address));
  expect(inSourcePool(ether, "Native")).toBe(true);
  expect(inSourcePool(base, "Native")).toBe(false);
  expect(inSourcePool({ ...base, symbol: "USD₮0" }, "Stables")).toBe(true);
});
