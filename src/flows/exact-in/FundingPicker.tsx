import { TokenSelector } from "../../ui/TokenSelector";
import { fundingOptions } from "../funding-options";
import type { FundingCatalog } from "../useFundingCatalog";

export function FundingPicker({
  catalog,
  ids,
  editing,
  screen,
  description,
  onSelect,
  onBack,
  onHistory,
  onChain,
}: {
  catalog: FundingCatalog;
  ids: string[];
  editing?: string;
  screen?: boolean;
  description?: string;
  onSelect(id: string): void;
  onBack(): void;
  onHistory?(): void;
  onChain(): void;
}) {
  return (
    <TokenSelector
      title={screen ? "Select Token" : editing ? "Change token" : "Add another token"}
      description={description}
      sheet={!screen}
      tokens={fundingOptions(catalog, ids, "exact-in", editing)}
      selected={editing ? [editing] : []}
      emptyLabel={ids.length ? "No more tokens available" : "No tokens in this wallet"}
      onSelect={onSelect}
      onBack={onBack}
      onHistory={onHistory}
      onChain={onChain}
    />
  );
}
