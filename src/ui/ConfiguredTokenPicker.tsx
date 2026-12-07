import { useLayoutEffect, useRef } from "react";
import type { DepositDestinationToken } from "../config";
import { TokenSelector } from "./TokenSelector";

export default function ConfiguredTokenPicker({
  tokens,
  onBack,
  onSelect,
}: {
  tokens: readonly DepositDestinationToken[];
  onBack?: () => void;
  onSelect(address: string): void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const enteredFromForm = Boolean(onBack);
  useLayoutEffect(() => {
    const heading = root.current?.querySelector("h2");
    if (enteredFromForm && heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }, [enteredFromForm]);
  return (
    <div ref={root}>
      <TokenSelector
        title="Choose deposit token"
        tokens={tokens.map((token) => ({
          id: token.address,
          symbol: token.symbol,
          address: token.address,
          logoUrl: token.logo,
        }))}
        onBack={onBack}
        onSelect={onSelect}
      />
    </div>
  );
}
