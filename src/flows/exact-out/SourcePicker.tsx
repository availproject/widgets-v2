import { useState } from "react";
import type { WidgetAction } from "../../diagnostics/actions";
import { TokenSelector } from "../../ui/TokenSelector";
import { fundingOptions } from "../funding-options";
import type { FundingCatalog } from "../useFundingCatalog";

export function SourcePicker({
  catalog,
  selected,
  onApply,
  onAction,
  onBack,
}: {
  catalog: FundingCatalog;
  selected: readonly string[];
  onAction: (action: WidgetAction) => void;
  onApply: (selected: string[]) => void;
  onBack: () => void;
}) {
  const [ids, setIds] = useState([...selected]);
  return (
    <TokenSelector
      title="Funding assets"
      sheet
      tokens={fundingOptions(catalog, ids, "exact-out")}
      selected={ids}
      multiple
      emptyLabel="No tokens in this wallet"
      onBack={onBack}
      onChain={() => onAction("chain.selected")}
      onSelect={(id) => {
        onAction("token.selected");
        setIds((current) =>
          current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
        );
      }}
      onDone={() => onApply(ids)}
    />
  );
}
