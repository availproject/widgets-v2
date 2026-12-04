import { useState } from "react";
import { formatUnits } from "viem";
import { ChainSelector } from "../../ui/ChainSelector";
import { TokenSelector } from "../../ui/TokenSelector";
import { assetId, sameToken, sourceWarning } from "../funding";
import type { FundingCatalog } from "../useFundingCatalog";
export function FundingPicker({
  catalog,
  ids,
  onApply,
  onBack,
  onChain,
}: {
  catalog: FundingCatalog;
  ids: string[];
  onApply(ids: string[]): void;
  onBack(): void;
  onChain(): void;
}) {
  const [selected, setSelected] = useState(ids);
  const [network, setNetwork] = useState<string>();
  const [choosing, setChoosing] = useState(false);
  if (choosing)
    return (
      <ChainSelector
        chains={[
          { id: "all", name: "All networks" },
          ...catalog.chains.map((c) => ({ id: c.chainId, name: c.name, logoUrl: c.logo })),
        ]}
        selected={network ?? "all"}
        onBack={() => setChoosing(false)}
        onSelect={(id) => {
          setNetwork(id === "all" ? undefined : id);
          setChoosing(false);
          onChain();
        }}
      />
    );
  return (
    <>
      <button className="nx-secondary" type="button" onClick={() => setChoosing(true)}>
        {catalog.chains.find((c) => c.chainId === network)?.name ?? "All networks"}
      </button>
      <TokenSelector
        title="Choose funding assets"
        multiple
        tokens={catalog.balances
          .filter((a) => !network || a.chainId === network)
          .map((a) => {
            const direct =
              a.chainId === catalog.token.chainId && sameToken(a.address, catalog.token.address);
            return {
              id: assetId(a.chainId, a.address),
              symbol: a.symbol,
              name: a.name,
              chainName: catalog.chains.find((c) => c.chainId === a.chainId)?.name ?? a.chainId,
              logoUrl: a.logo,
              address: a.address,
              balanceLabel: formatUnits(BigInt(a.actualBalance), a.decimals),
              disabledReason:
                direct || selected.includes(assetId(a.chainId, a.address))
                  ? undefined
                  : sourceWarning(a, catalog.chains, catalog.balancesStale),
            };
          })}
        selected={selected}
        onSelect={(id) =>
          setSelected((rows) =>
            rows.includes(id) ? rows.filter((row) => row !== id) : [...rows, id],
          )
        }
        onBack={onBack}
        onDone={() => onApply(selected)}
      />
    </>
  );
}
