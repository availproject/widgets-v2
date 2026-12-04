import { AssetSelector, type SelectorControls } from "./AssetSelector";

export interface TokenOption {
  /** Chain-qualified token identifier from the caller. */
  id: string;
  symbol: string;
  name?: string;
  chainName?: string;
  address?: string;
  logoUrl?: string;
  balanceLabel?: string;
  disabledReason?: string;
}

export interface TokenSelectorProps extends SelectorControls {
  tokens: readonly TokenOption[];
  selected?: readonly string[];
  multiple?: boolean;
  title?: string;
}

export function TokenSelector({
  tokens,
  selected = [],
  title = "Select token",
  ...controls
}: TokenSelectorProps) {
  return (
    <AssetSelector
      {...controls}
      title={title}
      noun="tokens"
      selected={selected}
      options={tokens.map((token) => ({
        id: token.id,
        label: token.symbol,
        description: [token.name, token.chainName].filter(Boolean).join(" · "),
        keywords: token.address,
        logoUrl: token.logoUrl,
        trailing: token.balanceLabel,
        disabledReason: token.disabledReason,
      }))}
    />
  );
}
