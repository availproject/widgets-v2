import { useCallback, useEffect, useRef, useState } from "react";
import { isWalletRejection, widgetError } from "../../api/errors";
import type { Quote } from "../../api/types";
import { assertDepositAmount } from "../../compat/deposit-amount";
import { assertDepositDecimals } from "../../compat/deposit-units";
import { DirectError, type DirectOptions } from "../../execution/direct";
import { assetId, parseTokenAmount } from "../funding";
import { requestDepositQuote } from "../quote";
import type { DepositFlowProps } from "../types";
import type { FundingCatalog } from "../useFundingCatalog";
import { hasDirectCandidate, verifyDirectFunding } from "./directFunding";
import { assertSelectedFunding, buildExactOutputRequest, resolveSources } from "./fundingRequest";

export function useExactOutQuote(
  props: DepositFlowProps,
  catalog: FundingCatalog | undefined,
  text: string,
  sources?: readonly string[],
) {
  const { config, account, provider, client, onAction, onError } = props;
  const [quote, setQuote] = useState<Quote>();
  const [direct, setDirect] = useState<DirectOptions>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [offerRoute, setOfferRoute] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const reset = useCallback(() => {
    controller.current?.abort();
    setBusy(false);
    setQuote(undefined);
    setDirect(undefined);
    setError(undefined);
    setOfferRoute(false);
  }, []);
  useEffect(() => () => controller.current?.abort(), []);
  const request = useCallback(
    async (routeOnly = false) => {
      if (!catalog) return;
      reset();
      const pending = new AbortController();
      controller.current = pending;
      const { signal } = pending;
      setBusy(true);
      try {
        const destination = config.destination;
        if (!destination) throw new Error("The app must configure a destination for this deposit.");
        assertDepositDecimals(catalog.token.decimals, config.destinationToken?.decimals);
        const amount = parseTokenAmount(text, catalog.token.decimals);
        assertDepositAmount(amount, catalog.token.decimals, config.validation);
        const selected = resolveSources(sources, catalog.balances);
        if (!routeOnly && hasDirectCandidate(catalog, amount, selected)) {
          const options = { ...destination, account, provider, amount };
          try {
            await verifyDirectFunding({ ...options, signal });
            signal.throwIfAborted();
            setDirect(options);
            return;
          } catch (issue) {
            signal.throwIfAborted();
            if (isWalletRejection(issue)) onAction("wallet.rejected");
            const target = assetId(catalog.token.chainId, catalog.token.address);
            const otherFundingAllowed =
              !selected ||
              selected.some((asset) => assetId(asset.chainId, asset.address) !== target);
            // A stale destination holding can suggest direct funding that the live wallet cannot cover.
            // Keep the caller's permitted sources and ask the API for an executable route.
            if (
              !(
                !catalog.walletOnly &&
                catalog.balancesStale &&
                issue instanceof DirectError &&
                issue.reason === "token" &&
                otherFundingAllowed
              )
            ) {
              setOfferRoute(!catalog.walletOnly && !destination.call);
              throw issue;
            }
          }
        }
        if (catalog.walletOnly)
          throw new Error(
            "Routed funding is unavailable. Use an amount covered by your destination wallet balance or refresh funding data.",
          );
        const body = buildExactOutputRequest(
          account,
          destination.recipient,
          catalog.token,
          amount,
          selected,
        );
        onAction("quote.requested");
        const next = await requestDepositQuote(
          client,
          body,
          config,
          account,
          signal,
          catalog.token.decimals,
        );
        signal.throwIfAborted();
        assertSelectedFunding(selected, next.input);
        if (!(Number(next.expiry) * 1000 > Date.now()))
          throw new Error("The quote expired. Request a new quote.");
        setQuote(next);
        onAction("quote.ready");
      } catch (issue) {
        if (!signal.aborted) {
          const message = widgetError(issue);
          setError(message);
          onError?.(message);
        }
      } finally {
        if (!signal.aborted) setBusy(false);
      }
    },
    [reset, config, text, catalog, sources, account, provider, client, onAction, onError],
  );
  return { quote, direct, busy, error, offerRoute, request, reset };
}
