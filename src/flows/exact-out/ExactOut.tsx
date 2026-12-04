import { useState } from "react";
import { ScreenHeader } from "../../ui/Screen";
import { parseTokenAmount } from "../funding";
import type { DepositFlowProps } from "../types";
import { useFundingCatalog } from "../useFundingCatalog";
import { AmountInput } from "./AmountInput";
import styles from "./exact-out.css?inline";

export default function ExactOut(props: DepositFlowProps) {
  const [text, setText] = useState("");
  const { catalog, error, retry } = useFundingCatalog(
    props.client,
    props.account,
    props.config.destination,
  );
  let validation: string | undefined;
  if (text && catalog) {
    try {
      parseTokenAmount(text, catalog.token.decimals);
    } catch (issue) {
      validation = issue instanceof Error ? issue.message : "Check your amount.";
    }
  }
  return (
    <section className="nx-panel">
      <style>{styles}</style>
      <ScreenHeader title="Deposit an exact amount" onBack={props.onBack} />
      {catalog ? (
        <AmountInput symbol={catalog.token.symbol} value={text} onChange={setText} />
      ) : (
        <p role="status">{error ?? "Loading your deposit asset…"}</p>
      )}
      {validation && (
        <p className="nx-feedback" role="alert">
          {validation}
        </p>
      )}
      {error && (
        <button type="button" className="nx-secondary" onClick={retry}>
          Try again
        </button>
      )}
      {catalog?.partialBalances && (
        <p role="status">Some wallet balances are unavailable. Refresh to retry.</p>
      )}
    </section>
  );
}
