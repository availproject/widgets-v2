import { useState } from "react";
import { ScreenHeader } from "../../ui/Screen";
import type { DepositFlowProps } from "../types";
import { useFundingCatalog } from "../useFundingCatalog";
import { AmountInput } from "./AmountInput";
import styles from "./exact-out.css?inline";

export default function ExactOut(props: DepositFlowProps) {
  const [text, setText] = useState("");
  const { catalog, error } = useFundingCatalog(
    props.client,
    props.account,
    props.config.destination,
  );
  return (
    <section className="nx-panel">
      <style>{styles}</style>
      <ScreenHeader title="Deposit an exact amount" onBack={props.onBack} />
      {catalog ? (
        <AmountInput symbol={catalog.token.symbol} value={text} onChange={setText} />
      ) : (
        <p role="status">{error ?? "Loading your deposit asset…"}</p>
      )}
    </section>
  );
}
