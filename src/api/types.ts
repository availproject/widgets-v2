import type { paths } from "./schema";

type QuoteOperation = paths["/api/v1/intent/quote"]["post"];
export type QuoteRequest = QuoteOperation["requestBody"]["content"]["application/json"];
export type Quote = QuoteOperation["responses"][200]["content"]["application/json"];
export type SubmitRequest =
  paths["/api/v1/intent/submit"]["post"]["requestBody"]["content"]["application/json"];

// The supplied OpenAPI describes only the quote response. These projections follow
// the middleware's catalog, balances, history and lifecycle response types.
export type ProviderId = Quote["provider"];
export type IntentState = "created" | "deposited" | "fulfilled" | "expired";
export interface SubmitResult {
  quoteId: string;
  status: IntentState;
}
export interface IntentStatusResult extends SubmitResult {
  provider: ProviderId;
  substatus: string;
  progress: { kind: string; failures?: { sourceIndex: number | "unknown"; error: string }[] };
}
export interface Chain {
  chainId: string;
  name: string;
  logo?: string;
  explorerUrl?: string;
  asSource: ProviderId[];
  asDestination: ProviderId[];
  nativeCurrency: { name: string; symbol: string; decimals: number };
}
export interface Asset {
  chainId: string;
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  isNative: boolean;
  verified: boolean;
  logo?: string;
}
export interface Token extends Asset {
  asSource: { id: ProviderId }[];
  asDestination: { id: ProviderId }[];
}
export interface Balance extends Asset {
  actualBalance: string;
  usableBalance: string;
  usable: boolean;
  valueUsd: number | null;
  providers: { id: ProviderId }[];
}
export interface HistoryEntry {
  request_hash: string;
  status: IntentState;
  created_at?: number;
  updated_at?: number;
  request: Quote["rff"];
}
export interface HistoryPage {
  rffs: HistoryEntry[];
  total: number;
}
