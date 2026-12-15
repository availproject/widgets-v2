import { balanceCache } from "./balance-cache";
import { parseBalancePayload } from "./balance-payload";
import { ApiError } from "./errors";
import type {
  Chain,
  HistoryPage,
  IntentStatusResult,
  Quote,
  QuoteRequest,
  SubmitRequest,
  SubmitResult,
  Token,
} from "./types";

export type * from "./types";

export const mainnetMiddleware = "https://nexus-v2.mainnet.avail.so/middleware";
export interface ClientConfig {
  baseUrl?: string;
  clientId: string;
  fetch?: typeof fetch;
}
export type HistorySource = "nexus" | "external";
type Query = Record<string, string | number | readonly (string | number)[] | undefined>;

export function createIntentClient(config: ClientConfig) {
  const base = new URL(config.baseUrl ?? mainnetMiddleware);
  base.hash = "";
  base.pathname = base.pathname.replace(/\/+$/, "");
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if (base.protocol !== "https:" && !(loopback && base.protocol === "http:")) {
    throw new Error("Use HTTPS for the middleware URL.");
  }
  if (!config.clientId.trim()) throw new Error("A public Nexus client ID is required.");
  const request = async <T>(
    path: string,
    query?: Query,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> => {
    const url = new URL(base.href);
    url.pathname = `${base.pathname.replace(/\/+$/, "")}/api/v1/intent/${path}`;
    for (const [key, raw] of Object.entries(query ?? {})) {
      if (raw === undefined) continue;
      for (const value of Array.isArray(raw) ? raw : [raw])
        url.searchParams.append(key, String(value));
    }
    const headers: Record<string, string> = {
      "x-nexus-client-id": config.clientId,
      "x-nexus-surface": "nexus-widget",
    };
    if (body !== undefined) headers["content-type"] = "application/json";
    const response = await (config.fetch ?? fetch)(url, {
      method: body === undefined ? "GET" : "POST",
      headers,
      signal,
      credentials: "omit",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new ApiError(
        response.status,
        String(error?.code ?? "REQUEST_FAILED"),
        typeof error?.message === "string"
          ? error.message
          : "The request failed. Review your selection and try again.",
        typeof error?.errorId === "string" ? error.errorId : undefined,
      );
    }
    return response.json() as Promise<T>;
  };
  const balanceScope = (account: string) => ({
    baseUrl: base.href,
    clientId: config.clientId,
    account,
  });
  const requestBalances = (account: string, signal?: AbortSignal, refresh = false) =>
    request<unknown>(
      `balances/${encodeURIComponent(account)}`,
      refresh ? { refresh: "true" } : undefined,
      undefined,
      signal,
    );
  return {
    scopeKey: JSON.stringify([base.href, config.clientId.trim()]),
    peekBalances: (account: string) => balanceCache.peek(balanceScope(account)),
    retainBalances: (account: string) => balanceCache.retain(balanceScope(account)),
    subscribeBalances: (account: string, notify: () => void) =>
      balanceCache.subscribe(balanceScope(account), notify),
    loadBalances: (account: string, options?: { signal?: AbortSignal; force?: boolean }) =>
      balanceCache.load(
        balanceScope(account),
        (signal, refresh) => requestBalances(account, signal, refresh),
        options,
      ),
    invalidateBalances: (account: string) => balanceCache.invalidate(balanceScope(account)),
    getChains: (query?: Query, signal?: AbortSignal) =>
      request<Chain[]>("chains", query, undefined, signal),
    getTokens: (query?: Query, signal?: AbortSignal) =>
      request<{ tokens: Token[]; offset: number; limit: number; total: number }>(
        "tokens",
        query,
        undefined,
        signal,
      ),
    getBalances: async (account: string, signal?: AbortSignal, refresh = false) =>
      parseBalancePayload(await requestBalances(account, signal, refresh)),
    quote: (body: QuoteRequest, signal?: AbortSignal) =>
      request<Quote>("quote", undefined, body, signal),
    submit: (body: SubmitRequest, signal?: AbortSignal) =>
      request<SubmitResult>("submit", undefined, body, signal),
    status: (id: string, signal?: AbortSignal) =>
      request<IntentStatusResult>(`status/${encodeURIComponent(id)}`, undefined, undefined, signal),
    historyPage: (
      source: HistorySource,
      account: string,
      offset: number,
      limit: number,
      signal?: AbortSignal,
    ) =>
      request<HistoryPage>(
        source === "nexus" ? "rffs" : "rffs-external",
        { user: account, offset, limit },
        undefined,
        signal,
      ),
  };
}
export type IntentClient = ReturnType<typeof createIntentClient>;
