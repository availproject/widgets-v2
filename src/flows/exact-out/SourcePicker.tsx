import { useState } from "react";
import { formatUnits } from "viem";
import type { WidgetAction } from "../../diagnostics/actions";
import { ChainSelector } from "../../ui/ChainSelector";
import { TokenSelector } from "../../ui/TokenSelector";
import { assetId, sourceWarning } from "../funding";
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
  const [chainId, setChainId] = useState<string>();
  const [choosingChain, setChoosingChain] = useState(false);
  if (choosingChain) {
    return (
      <ChainSelector
        selected={chainId ?? "all"}
        chains={[
          { id: "all", name: "All networks" },
          ...catalog.chains
            .filter((chain) => catalog.balances.some((asset) => asset.chainId === chain.chainId))
            .map((chain) => ({
              id: chain.chainId,
              name: chain.name,
              logoUrl: chain.logo,
            })),
        ]}
        onBack={() => setChoosingChain(false)}
        onSelect={(id) => {
          onAction("chain.selected");
          setChainId(id === "all" ? undefined : id);
          setChoosingChain(false);
        }}
      />
    );
  }
  const tokens = catalog.balances
    .filter((asset) => !chainId || asset.chainId === chainId)
    .map((asset) => {
      const id = assetId(asset.chainId, asset.address);
      const local = id === assetId(catalog.token.chainId, catalog.token.address);
      return {
        id,
        symbol: asset.symbol,
        name: asset.name,
        address: asset.address,
        logoUrl: asset.logo,
        chainName:
          catalog.chains.find((chain) => chain.chainId === asset.chainId)?.name ?? asset.chainId,
        balanceLabel: formatUnits(BigInt(asset.usableBalance), asset.decimals),
        disabledReason:
          ids.includes(id) || local
            ? undefined
            : sourceWarning(asset, catalog.chains, catalog.balancesStale),
      };
    });
  return (
    <>
      <TokenSelector
        title="Funding assets"
        tokens={tokens}
        selected={ids}
        multiple
        onBack={onBack}
        onSelect={(id) => {
          onAction("token.selected");
          setIds((current) =>
            current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
          );
        }}
        onDone={() => onApply(ids)}
      />
      <button className="nx-secondary" type="button" onClick={() => setChoosingChain(true)}>
        Network: {catalog.chains.find((chain) => chain.chainId === chainId)?.name ?? "All networks"}
      </button>
    </>
  );
}
