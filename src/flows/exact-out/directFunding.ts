import type { Balance } from "../../api/types";
import type { DirectOptions } from "../../execution/direct";
import { prepareDirect } from "../../execution/direct";
import { assetId } from "../funding";
import type { FundingCatalog } from "../useFundingCatalog";

export function hasDirectCandidate(
  catalog: FundingCatalog,
  amount: bigint,
  selected?: readonly Balance[],
) {
  const destId = assetId(catalog.token.chainId, catalog.token.address);
  const matches = (asset: Balance) => assetId(asset.chainId, asset.address) === destId;
  if (selected && !selected.some(matches)) return false;
  const asset = catalog.balances.find(matches);
  return (
    Boolean(asset && (catalog.balancesStale || BigInt(asset.actualBalance) >= amount)) ||
    catalog.partialBalances ||
    Boolean(selected?.length === 1 && selected.some(matches))
  );
}

export async function verifyDirectFunding(options: DirectOptions) {
  const plan = await prepareDirect(options);
  if (!plan.gasEstimateComplete)
    throw new Error(
      "The wallet cannot estimate the final contract call yet. Ask the app for a deposit gas limit before funding.",
    );
}
