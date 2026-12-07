import { useEffect, useState } from "react";
import type { Quote } from "../../api/client";
import { widgetError } from "../../api/errors";
import { assetId } from "../funding";
import type { DepositFlowProps } from "../types";
import type { FundingCatalog } from "../useFundingCatalog";
import { type Amounts, inputSources } from "./amounts";
import { quoteExactIn } from "./quote";

export interface Preview {
  props: DepositFlowProps;
  catalog: FundingCatalog;
  amounts: Amounts;
  quote?: Quote;
  error?: string;
}
export function useEditedQuote(
  props: DepositFlowProps,
  catalog: FundingCatalog,
  amounts: Amounts,
  enabled: boolean,
) {
  const [preview, setPreview] = useState<Preview>();
  const [revision, refresh] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: expiry refreshes the same inputs.
  useEffect(() => {
    if (!enabled || !props.config.destination) return;
    const ids = Object.keys(amounts);
    if (ids.length === 1 && ids[0] === assetId(catalog.token.chainId, catalog.token.address))
      return;
    try {
      inputSources(amounts, catalog.balances, props.config.destination, catalog.balancesStale);
    } catch {
      return;
    }
    const controller = new AbortController();
    const key = { props, catalog, amounts };
    let expiry: ReturnType<typeof setTimeout> | undefined;
    setPreview(key);
    const timer = setTimeout(async () => {
      try {
        props.onAction("quote.requested");
        const quote = await quoteExactIn(props, catalog, amounts, controller.signal);
        if (controller.signal.aborted) return;
        const remaining = Number(quote.expiry) * 1000 - Date.now();
        if (!(remaining > 0)) throw new Error("The quote expired. Request a new quote.");
        setPreview({ ...key, quote });
        props.onAction("quote.ready");
        expiry = setTimeout(
          () => {
            props.onAction("quote.expired");
            refresh((n) => n + 1);
          },
          Math.min(remaining, 2147483647),
        );
      } catch (issue) {
        if (!controller.signal.aborted) setPreview({ ...key, error: widgetError(issue) });
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      clearTimeout(expiry);
      controller.abort();
    };
  }, [enabled, props, catalog, amounts, revision]);
  return enabled &&
    preview?.props === props &&
    preview.catalog === catalog &&
    preview.amounts === amounts
    ? preview
    : undefined;
}
