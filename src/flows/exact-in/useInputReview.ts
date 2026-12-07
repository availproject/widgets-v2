import { useEffect, useRef, useState } from "react";
import type { Quote } from "../../api/client";
import { widgetError } from "../../api/errors";
import { DirectError, type DirectOptions } from "../../execution/direct";
import type { DepositFlowProps } from "../types";
import type { FundingCatalog } from "../useFundingCatalog";
import type { Amounts } from "./amounts";
import { directExactIn } from "./direct";
import { quoteExactIn } from "./quote";
import { useEditedQuote } from "./useEditedQuote";

export function useInputReview(
  props: DepositFlowProps,
  catalog: FundingCatalog,
  amounts: Amounts,
  picking: boolean,
) {
  const [quote, setQuote] = useState<Quote>();
  const [direct, setDirect] = useState<DirectOptions>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offerRoute, setOfferRoute] = useState(false);

  const editedQuote = useEditedQuote(
    props,
    catalog,
    amounts,
    !catalog.walletOnly && !picking && !busy && !error && !quote && !direct,
  );
  const controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => controller.current?.abort(), []);
  const edit = () => {
    controller.current?.abort();
    setQuote(undefined);
    setDirect(undefined);
    setError("");
    setBusy(false);
    setOfferRoute(false);
  };
  const load = async (routed = false) => {
    const cached = editedQuote?.quote;
    if (cached && !routed && Number(cached.expiry) * 1000 > Date.now()) {
      setQuote(cached);
      return;
    }
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    setQuote(undefined);
    setDirect(undefined);
    setError("");
    setOfferRoute(false);
    try {
      const plan = routed
        ? undefined
        : await directExactIn(props, catalog, amounts, current.signal);
      if (current.signal.aborted) return;
      if (plan) {
        setDirect(plan);
        return;
      }
      if (catalog.walletOnly) throw new Error("Refresh funding assets to check a routed deposit.");
      props.onAction("quote.requested");
      const result = await quoteExactIn(props, catalog, amounts, current.signal);
      if (!current.signal.aborted) {
        setQuote(result);
        props.onAction("quote.ready");
      }
    } catch (e) {
      if (!current.signal.aborted) {
        const message = widgetError(e);
        setError(message);
        props.onError?.(message);
        setOfferRoute(
          !catalog.walletOnly &&
            e instanceof DirectError &&
            e.reason === "gas" &&
            !props.config.destination?.call,
        );
      }
    } finally {
      if (!current.signal.aborted) setBusy(false);
    }
  };
  return { quote, direct, busy, error, offerRoute, editedQuote, load, edit };
}
