import type { Chain, IntentClient } from "../../api/client";
import { loadFundingMetadata } from "../funding-metadata";
import type { CashRoute, Options } from "./api";
import { createCashClient } from "./api";
import { detectCashCountry, withCashDeadline } from "./country";
import { type Ready, requestState } from "./useRequest";

export interface CashInitial {
  country: string;
  catalog: Ready<Options>;
  options?: Ready<Options>;
  routes?: Ready<{ routes: CashRoute[] }>;
  chain?: Chain;
}

export function cashCurrency(options: Options | undefined, currency = "") {
  const selection = options?.selection;
  if (selection?.fiatCurrencies.includes(currency)) return currency;
  return selection?.defaultFiat ?? selection?.fiatCurrencies[0] ?? "";
}

export function cashAsset(options: Options | undefined, chainId: string, token: string) {
  return options?.selection?.cryptoCurrencies.find(
    (item) => item.chainId === chainId && item.token.toLowerCase() === token.toLowerCase(),
  );
}

export function preloadCashCatalog(
  client: IntentClient,
  chainId: string,
  token: string,
  baseUrl: string | undefined,
  source: string | undefined,
  cancel: AbortSignal,
): Promise<CashInitial> {
  return withCashDeadline(cancel, 6_000, async (signal) => {
    const api = createCashClient(baseUrl, source);
    const chainRequest = loadFundingMetadata(client, chainId, token, signal).then(
      ({ chains }) => chains.find((chain) => chain.chainId === chainId),
      () => undefined,
    );
    const [catalog, detected] = await Promise.all([
      requestState(api.options("", signal)),
      detectCashCountry(signal),
    ]);
    const country = catalog.value?.countries.some((item) => item.countryCode === detected)
      ? detected
      : "";
    const options = country ? await requestState(api.options(country, signal)) : undefined;
    const asset = cashAsset(options?.value, chainId, token);
    const currency = cashCurrency(options?.value);
    const routes =
      asset && currency
        ? await requestState(api.routes(country, currency, asset, signal))
        : undefined;
    return { country, catalog, options, routes, chain: await chainRequest };
  });
}
