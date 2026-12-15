import type { Balance } from "../../api/types";
import type { TokenOption } from "../../ui/TokenSelector";
import { formatTokenBalance } from "../funding-options";

export const poolTabs = ["All", "Native", "Stables", "Manual"] as const;
export type PoolTab = (typeof poolTabs)[number];

export interface SourceSelection {
  tab: PoolTab;
  chain?: string;
  ids?: string[];
}

const stableSymbols = new Set(
  "AUSD BDO BRZ BTCUSD BUSD BNBUSD CRVUSD CUSD DAI DAIE DEURO DUSD EURA EURC EURCV EURE EURS EURT EUSD FRXUSD GHO GUSD JUST JEUR JUSD LUSD RUSD RLUSD SUSD SVJUSD TUSD USDC USDCE USDS USDT USDT0 USDTE CTUSD PYUSD USDE XDAI USD0 USDM".split(
    " ",
  ),
);
const symbolKey = (symbol: string) =>
  symbol
    .toUpperCase()
    .replaceAll("₮", "T")
    .replace(/[^A-Z0-9]/g, "");

export function inSourcePool(asset: Balance, tab: PoolTab) {
  if (tab === "Native") return asset.isNative;
  if (tab === "Stables") return stableSymbols.has(symbolKey(asset.symbol));
  return true;
}

function groupKey(asset: Balance) {
  if (!asset.verified) return;
  const symbol = symbolKey(asset.symbol);
  if (["USDC", "USDCE"].includes(symbol)) return "USDC";
  if (["USDT", "USDT0", "USDTE"].includes(symbol)) return "USDT";
  return symbol === "ETH" && asset.isNative ? "ETH" : undefined;
}

export function sourceGroups(options: TokenOption[], assets: Map<string, Balance>) {
  const groups = new Map<string, { key: string; rows: TokenOption[]; usd: number }>();
  for (const option of options) {
    const asset = assets.get(option.id);
    if (!asset) continue;
    const key = groupKey(asset) ?? option.id;
    const group = groups.get(key) ?? { key, rows: [], usd: 0 };
    group.rows.push(option);
    group.usd += asset.valueUsd ?? 0;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.usd - a.usd);
}

export function unifiedAmount(
  rows: readonly TokenOption[],
  assets: Map<string, Balance>,
  symbol: string,
) {
  const holdings = rows.flatMap((row) => assets.get(row.id) ?? []);
  const decimals = holdings.reduce((precision, asset) => Math.max(precision, asset.decimals), 0);
  const units = holdings.reduce(
    (sum, asset) => sum + BigInt(asset.usableBalance) * 10n ** BigInt(decimals - asset.decimals),
    0n,
  );
  return `${formatTokenBalance(units.toString(), decimals, symbol)} ${symbol}`;
}
