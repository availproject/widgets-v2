import type { Balance, Chain } from "../../api/client";
import { assetId, sourceWarning } from "../funding";
export function fundingWarning(
  ids: string[],
  balances: readonly Balance[],
  chains: readonly Chain[],
  directId: string,
  balancesStale = false,
) {
  if (ids.length > 4)
    return "This deposit uses more than four assets. Each may need a wallet request before the quote expires.";
  for (const id of ids) {
    const asset = balances.find((a) => assetId(a.chainId, a.address) === id);
    if (asset && (ids.length !== 1 || id !== directId)) {
      const warning = sourceWarning(asset, chains, balancesStale);
      if (warning) return warning;
    }
  }
}
