import { useEffect, useMemo, useState } from "react";
import type { Quote } from "../../api/client";
import { widgetError } from "../../api/errors";
import { assetId } from "../funding";
import type { DepositFlowProps } from "../types";
import type { FundingCatalog } from "../useFundingCatalog";
import { type Amounts, inputSources } from "./amounts";
import { quoteExactIn } from "./quote";

export interface Preview {
  request: (signal: AbortSignal) => Promise<Quote>;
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
  const { account, client, config, onAction } = props;
  const { chainId, address, decimals } = catalog.token;
  const sourceKey = useMemo(() => {
    if (!config.destination) return;
    const ids = Object.keys(amounts);
    if (ids.length === 1 && ids[0] === assetId(chainId, address)) return;
    try {
      return JSON.stringify(
        inputSources(amounts, catalog.balances, config.destination, catalog.balancesStale),
      );
    } catch {
      return;
    }
  }, [amounts, catalog.balances, catalog.balancesStale, config.destination, chainId, address]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: sourceKey contains every validated spend leg. A portfolio refresh with identical quote inputs must keep the current request and its expiry.
  const request = useMemo(
    () =>
      sourceKey
        ? (signal: AbortSignal) => quoteExactIn(props, catalog, amounts, signal)
        : undefined,
    [sourceKey, account, client, config, chainId, address, decimals],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: expiry renews the same quote inputs.
  useEffect(() => {
    if (!enabled || !request) return;
    const controller = new AbortController();
    let expiry: ReturnType<typeof setTimeout> | undefined;
    setPreview({ request });
    const timer = setTimeout(async () => {
      try {
        onAction("quote.requested");
        const quote = await request(controller.signal);
        if (controller.signal.aborted) return;
        const remaining = Number(quote.expiry) * 1000 - Date.now();
        if (!(remaining > 0)) throw new Error("The quote expired. Request a new quote.");
        setPreview({ request, quote });
        onAction("quote.ready");
        expiry = setTimeout(
          () => {
            onAction("quote.expired");
            refresh((n) => n + 1);
          },
          Math.min(remaining, 2147483647),
        );
      } catch (issue) {
        if (!controller.signal.aborted) setPreview({ request, error: widgetError(issue) });
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      clearTimeout(expiry);
      controller.abort();
    };
  }, [enabled, request, onAction, revision]);
  return enabled && request && preview?.request === request ? preview : undefined;
}
