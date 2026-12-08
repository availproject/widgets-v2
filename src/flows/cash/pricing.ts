import { useEffect, useMemo } from "react";
import type { CashClient, CashQuote, CashRequest, CashRoute } from "./api";
import { detectCashCountry } from "./country";
import { useRequest } from "./useRequest";

export function defaultCountry(
  selected: string,
  detected: string | undefined,
  countries: readonly { countryCode: string }[] | undefined,
) {
  return (
    selected || (countries?.some((item) => item.countryCode === detected) ? (detected ?? "") : "")
  );
}

export function selectCashOffer(
  quotes: readonly CashQuote[] | undefined,
  partner: string,
  method: string,
) {
  return quotes?.find(
    (quote) => quote.paymentMethodType === method && (!partner || quote.provider === partner),
  );
}

export function selectCashMethod(routes: readonly CashRoute[], partner: string, method: string) {
  const route = routes.find((item) => item.provider === partner);
  const available = routes.flatMap((item) => item.paymentMethods);
  const methods = [...new Map(available.map((item) => [item.method, item])).values()];
  const choices = route?.paymentMethods ?? methods;
  const selected =
    choices.find((item) => item.method === method) ??
    (route ?? routes[0])?.paymentMethods[0] ??
    methods[0];
  return { methods, selected };
}

interface PricingInput {
  api: CashClient;
  account: string;
  chainId: string;
  token: string;
  country: string;
  currency: string;
  amount: string;
  method: string;
  partner: string;
}

const noRoutes: readonly CashRoute[] = [];

export function useCashPricing(input: PricingInput) {
  const { api, account, chainId, token, amount, partner } = input;
  const catalog = useRequest(
    useMemo(() => (signal: AbortSignal) => api.options("", signal), [api]),
  );
  const region = useRequest(input.country ? undefined : detectCashCountry);
  const country = defaultCountry(input.country, region.value, catalog.value?.countries);
  const options = useRequest(
    useMemo(
      () => (country ? (signal: AbortSignal) => api.options(country, signal) : undefined),
      [api, country],
    ),
  );
  const currencies = options.value?.selection?.fiatCurrencies ?? [];
  const currency = currencies.includes(input.currency)
    ? input.currency
    : (options.value?.selection?.defaultFiat ?? currencies[0] ?? "");
  const asset = options.value?.selection?.cryptoCurrencies.find(
    (item) => item.chainId === chainId && item.token.toLowerCase() === token.toLowerCase(),
  );
  const routes = useRequest(
    useMemo(
      () =>
        asset && currency
          ? (signal: AbortSignal) =>
              api.routes(
                {
                  countryCode: country,
                  sourceCurrencyCode: currency,
                  destinationChainId: asset.chainId,
                  destinationToken: asset.token,
                },
                signal,
              )
          : undefined,
      [api, asset, country, currency],
    ),
  );
  const availableRoutes = routes.value?.routes ?? noRoutes;
  const { methods, selected } = selectCashMethod(availableRoutes, partner, input.method);
  const method = selected?.method;
  const valid = /^(?:0|[1-9]\d{0,10})(?:\.\d{1,4})?$/.test(amount) && Number(amount) > 0;
  const request = useMemo<CashRequest | undefined>(() => {
    if (!asset || !method || !country || !currency || !valid) return;
    return {
      countryCode: country,
      sourceAmount: amount,
      sourceCurrencyCode: currency,
      walletAddress: account,
      paymentMethodType: method,
      destination: { chainId: asset.chainId, token: asset.token },
    };
  }, [asset, method, country, currency, valid, amount, account]);
  const estimate = useRequest(
    useMemo(
      () => (request ? (signal: AbortSignal) => api.quotes(request, signal) : undefined),
      [api, request],
    ),
    350,
  );
  const quote = selectCashOffer(estimate.value?.quotes, partner, method ?? "");
  const refreshPrices = estimate.retry;
  useEffect(() => {
    if (!quote) return;
    const refresh = setTimeout(refreshPrices, 60_000);
    return () => clearTimeout(refresh);
  }, [quote, refreshPrices]);
  const activeRoute =
    availableRoutes.find((route) => route.provider === (quote?.provider || partner)) ??
    availableRoutes.find((route) => route.paymentMethods.some((item) => item.method === method));
  const activeMethod = activeRoute?.paymentMethods.find((item) => item.method === method);
  const broken = [catalog, options, routes].find((item) => item.error);
  return {
    country,
    countries: catalog.value?.countries ?? options.value?.countries ?? [],
    currency,
    currencies,
    fiatMetadata: options.value?.selection?.fiatCurrencyMetadata ?? [],
    asset,
    missingAsset: Boolean(options.value?.selection && !asset),
    missingRoutes: Boolean(routes.value && !method),
    methods,
    method: activeMethod,
    route: activeRoute,
    routes: availableRoutes,
    providers: options.value?.providers ?? catalog.value?.providers ?? [],
    loading: catalog.loading || region.loading || options.loading || routes.loading,
    broken,
    request,
    estimate,
    quote,
  };
}
