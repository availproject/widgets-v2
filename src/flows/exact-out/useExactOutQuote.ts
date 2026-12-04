import { useCallback, useEffect, useRef, useState } from "react";
import { widgetError } from "../../api/errors";
import type { Quote } from "../../api/types";
import { parseTokenAmount } from "../funding";
import { requestDepositQuote } from "../quote";
import type { DepositFlowProps } from "../types";
import type { FundingCatalog } from "../useFundingCatalog";
import { assertSelectedFunding, buildExactOutputRequest, resolveSources } from "./fundingRequest";

export function useExactOutQuote(
  props: DepositFlowProps,
  catalog: FundingCatalog,
  text: string,
  sources?: readonly string[],
) {
  const { config, account, client, onAction } = props;
  const [quote, setQuote] = useState<Quote>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const reset = useCallback(() => {
    controller.current?.abort();
    setBusy(false);
    setQuote(undefined);
    setError(undefined);
  }, []);
  useEffect(() => () => controller.current?.abort(), []);
  const request = useCallback(async () => {
    reset();
    const pending = new AbortController();
    controller.current = pending;
    const { signal } = pending;
    setBusy(true);
    try {
      const destination = config.destination;
      if (!destination) throw new Error("The app must configure a destination for this deposit.");
      const amount = parseTokenAmount(text, catalog.token.decimals);
      const selected = resolveSources(sources, catalog.balances);
      const body = buildExactOutputRequest(
        account,
        destination.recipient,
        catalog.token,
        amount,
        selected,
      );
      onAction("quote.requested");
      const next = await requestDepositQuote(client, body, config, account, signal);
      signal.throwIfAborted();
      assertSelectedFunding(selected, next.input);
      setQuote(next);
      onAction("quote.ready");
    } catch (issue) {
      if (!signal.aborted) setError(widgetError(issue));
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }, [reset, config, text, catalog, sources, account, client, onAction]);
  return { quote, busy, error, request, reset };
}
