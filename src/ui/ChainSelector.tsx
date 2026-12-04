import { AssetSelector, type SelectorControls } from "./AssetSelector";

export interface ChainOption {
  id: string;
  name: string;
  logoUrl?: string;
  description?: string;
  disabledReason?: string;
}

export interface ChainSelectorProps extends SelectorControls {
  chains: readonly ChainOption[];
  selected?: string;
  title?: string;
}

export function ChainSelector({
  chains,
  selected,
  title = "Select network",
  ...controls
}: ChainSelectorProps) {
  return (
    <AssetSelector
      {...controls}
      title={title}
      noun="chains"
      selected={selected ? [selected] : []}
      options={chains.map((chain) => ({ ...chain, label: chain.name }))}
    />
  );
}
