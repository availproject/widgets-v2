import { useEffect } from "react";
import { TokenSelector } from "../../ui/TokenSelector";
import { fundingOptions } from "../funding-options";
import type { FundingCatalog } from "../useFundingCatalog";

export function FundingPicker({
  catalog,
  ids,
  editing,
  screen,
  account,
  loading,
  error,
  onRetry,
  onObserve,
  onSelect,
  onBack,
  onClose,
  onChain,
}: {
  catalog?: FundingCatalog;
  ids: string[];
  editing?: string;
  screen?: boolean;
  account?: string;
  loading?: boolean;
  error?: string;
  onRetry?(): void;
  onObserve?: () => () => void;
  onSelect(id: string): void;
  onBack(): void;
  onClose?(): void;
  onChain(): void;
}) {
  useEffect(() => onObserve?.(), [onObserve]);
  return (
    <TokenSelector
      title={screen ? "Select Token" : editing ? "Change token" : "Add another token"}
      description={
        account && (
          <>
            From{" "}
            <b>
              {account.slice(0, 6)}…{account.slice(-4)}
            </b>
          </>
        )
      }
      loading={loading}
      error={error}
      onRetry={onRetry}
      sheet={!screen}
      tokens={catalog ? fundingOptions(catalog, ids, "exact-in", editing) : []}
      selected={editing ? [editing] : []}
      emptyLabel={ids.length ? "No more tokens available" : "No tokens in this wallet"}
      onSelect={onSelect}
      onBack={onBack}
      onClose={onClose}
      onChain={onChain}
    />
  );
}
