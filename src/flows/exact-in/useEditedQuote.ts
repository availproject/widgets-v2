import { useEffect, useRef } from "react";
import type { Quote } from "../../api/client";
import { assetId } from "../funding";
import type { DepositFlowProps } from "../types";
import type { FundingCatalog } from "../useFundingCatalog";
import { type Amounts, inputSources } from "./amounts";
import { quoteExactIn } from "./quote";

/** Reprice completed edits without interrupting typing or prompting a wallet network switch. */
export function useEditedQuote(
  props: DepositFlowProps,
  catalog: FundingCatalog,
  amounts: Amounts,
  enabled: boolean,
) {
  const last = useRef<{ amounts: Amounts; quote: Quote } | undefined>(undefined);
  useEffect(() => {
    last.current = undefined;
    const destination = props.config.destination;
    if (!enabled || !destination) return;
    const ids = Object.keys(amounts);
    if (ids.length === 1 && ids[0] === assetId(catalog.token.chainId, catalog.token.address))
      return;
    try {
      inputSources(amounts, catalog.balances, destination, catalog.balancesStale);
    } catch {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      props.onAction("quote.requested");
      quoteExactIn(props, catalog, amounts, controller.signal)
        .then((quote) => {
          if (!controller.signal.aborted) {
            last.current = { amounts, quote };
            props.onAction("quote.ready");
          }
        })
        .catch(() => {
          /* Review retries a failed background request and shows the service error. */
        });
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [props, catalog, amounts, enabled]);
  return () =>
    last.current?.amounts === amounts && Number(last.current.quote.expiry) * 1000 > Date.now()
      ? last.current.quote
      : undefined;
}
