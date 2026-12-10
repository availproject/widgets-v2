import type { Balance, Token } from "../api/types";
import type { Destination } from "../config";
import { isNativeToken } from "../execution/direct";
import type { WalletAsset } from "../execution/wallet-asset";
import { sameToken } from "./funding";
import type { FundingCatalog } from "./useFundingCatalog";

/** Wallet RPC establishes identity, units and funds for one direct deposit. It supplies no route or price. */
export function walletFundingCatalog(
  destination: Destination,
  asset: WalletAsset,
  metadata?: Pick<FundingCatalog, "token" | "chains">,
  configuredLogo?: string,
): FundingCatalog {
  const token: Token = metadata?.token ?? {
    chainId: `EVM_${destination.chainId}`,
    address: destination.token,
    name: asset.symbol,
    symbol: asset.symbol,
    decimals: asset.decimals,
    isNative: isNativeToken(destination.token),
    verified: false,
    logo: configuredLogo,
    asSource: [],
    asDestination: [],
  };
  if (token.decimals !== asset.decimals) {
    throw new Error(
      "The wallet and catalog disagree about token decimals. Check the configured deposit token.",
    );
  }
  const balance: Balance = {
    ...token,
    actualBalance: asset.balance.toString(),
    usableBalance: asset.balance.toString(),
    usable: asset.balance > 0n,
    providers: [],
    valueUsd: null,
  };
  return {
    token,
    chains: metadata?.chains ?? [],
    balances: [balance],
    partialBalances: true,
    walletOnly: true,
  };
}
export function hasDestinationBalance(balances: Balance[], chainId: string, token: string) {
  return balances.some((asset) => asset.chainId === chainId && sameToken(asset.address, token));
}

// The legacy opportunity logo is the last fallback for the destination token only.
export function withDestinationLogo(
  catalog: FundingCatalog,
  tokenLogo?: string,
  appLogo?: string,
): FundingCatalog {
  if (catalog.token.logo?.trim()) return catalog;
  const holding = catalog.balances.find(
    (asset) =>
      asset.chainId === catalog.token.chainId && sameToken(asset.address, catalog.token.address),
  );
  const logo = holding?.logo?.trim() || tokenLogo?.trim() || appLogo?.trim();
  return logo ? { ...catalog, token: { ...catalog.token, logo } } : catalog;
}
