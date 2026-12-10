import { mainnetMiddleware } from "../../api/client";
import { ApiError } from "../../api/errors";

export interface CashAsset {
  chainId: string;
  token: string;
  currencyCode: string;
  name: string;
  decimals: number;
  chainCode?: string;
  symbolUrl?: string | null;
}
export interface PaymentLogo {
  light?: string | null;
  dark?: string | null;
  lightShort?: string | null;
  darkShort?: string | null;
}
export interface Options {
  countries: { countryCode: string; name: string; flagUrl?: string | null }[];
  providers?: { provider: string; name: string; logo?: PaymentLogo | null }[];
  selection: {
    defaultFiat: string | null;
    fiatCurrencies: string[];
    fiatCurrencyMetadata?: { currencyCode: string; name: string; symbolUrl?: string | null }[];
    cryptoCurrencies: CashAsset[];
  } | null;
}
export interface PaymentMethod {
  method: string;
  name: string;
  logo?: PaymentLogo | null;
  limits: { min: string; max: string; currencyCode: string };
}
export interface CashRoute {
  provider: string;
  paymentMethods: PaymentMethod[];
}
export interface CashRequest {
  countryCode: string;
  sourceAmount: string;
  sourceCurrencyCode: string;
  paymentMethodType: string;
  walletAddress: string;
  destination: { token: string; chainId: string };
}
export interface CashQuote {
  provider: string;
  sourceAmount: string;
  sourceCurrencyCode: string;
  destinationAmount: string;
  destinationCurrencyCode: string;
  paymentMethodType: string;
  destination: CashRequest["destination"];
  fees: { total: string; network?: string; provider?: string; partner?: string };
}
export type Selection = { request: CashRequest; asset: CashAsset };
export type SessionBody = CashRequest & { provider: string; returnUrl: string };
export interface CashSession {
  sessionId: string;
  provider: string;
  meldStatus?: string | null;
  widgetUrl: string | null;
  fallbackWidgetUrl: string | null;
  state:
    | "AWAITING_USER"
    | "ACTION_REQUIRED"
    | "PROCESSING"
    | "SETTLING"
    | "SETTLED"
    | "FAILED"
    | "CANCELLED"
    | "REFUNDED";
  transaction: {
    destinationAmount: string | null;
    destinationCurrencyCode: string | null;
    walletAddress: string | null;
    chainId: string | null;
    txHash: string | null;
  } | null;
}
export function createCashClient(baseUrl = mainnetMiddleware, clientSource = "nexus-widgets") {
  const base = new URL(baseUrl);
  if (
    base.protocol !== "https:" &&
    !(base.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname))
  )
    throw new Error("Use HTTPS for the payment service.");
  const request = async <T>(
    path: string,
    signal: AbortSignal,
    body?: unknown,
    key?: string,
    query?: Record<string, string>,
  ) => {
    const url = new URL(base.href);
    url.pathname = `${base.pathname.replace(/\/+$/, "")}/api/v1/onramp/${path}`;
    url.search = new URLSearchParams(query).toString();
    const response = await fetch(url, {
      method: body ? "POST" : "GET",
      credentials: "omit",
      signal,
      headers: {
        "x-nexus-client": clientSource,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new ApiError(
        response.status,
        data?.subcode ?? data?.code ?? "ONRAMP_ERROR",
        typeof data?.message === "string"
          ? data.message
          : "The payment service could not complete this request.",
        data?.errorId,
      );
    }
    return response.json() as Promise<T>;
  };
  return {
    options: (country: string, signal: AbortSignal) =>
      request<Options>(
        "options",
        signal,
        undefined,
        undefined,
        country ? { countryCode: country } : {},
      ),
    routes: (
      countryCode: string,
      sourceCurrencyCode: string,
      asset: CashAsset,
      signal: AbortSignal,
    ) =>
      request<{ routes: CashRoute[] }>("routes", signal, undefined, undefined, {
        countryCode,
        sourceCurrencyCode,
        destinationChainId: asset.chainId,
        destinationToken: asset.token,
      }),
    quotes: (body: CashRequest, signal: AbortSignal) =>
      request<{ quotes: CashQuote[] }>("quote", signal, body),
    create: (body: SessionBody, key: string, signal: AbortSignal) =>
      request<CashSession>("sessions", signal, body, key),
    status: (id: string, signal: AbortSignal) =>
      request<CashSession>(`sessions/${encodeURIComponent(id)}`, signal),
  };
}
export type CashClient = ReturnType<typeof createCashClient>;
