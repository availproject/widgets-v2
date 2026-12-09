import { useEffect, useMemo } from "react";
import type { Chain, IntentClient, Token } from "../api/client";
import { chainNumber } from "../execution/wallet";
import { createStore, useStore } from "../store";
import { assetId, canonicalToken } from "./funding";

export interface HistoryAsset {
  chainId: string;
  token: string;
}

export function historyChain(value: unknown) {
  if (typeof value !== "string" || value.length > 70) return;
  try {
    return `EVM_${chainNumber(value)}`;
  } catch {
    return;
  }
}

export function historyAsset(chain: unknown, address: unknown): HistoryAsset | undefined {
  const chainId = historyChain(chain);
  const token = typeof address === "string" && /^0x(?:0{24})?([0-9a-f]{40})$/i.exec(address);
  if (chainId && token) return { chainId, token: canonicalToken(`0x${token[1]}`) };
}

export interface HistoryCatalog {
  chains: readonly Chain[];
  tokens: ReadonlyMap<string, Token>;
}

function historyCatalog(client: IntentClient) {
  const state = createStore<HistoryCatalog>({ chains: [], tokens: new Map() });
  const requested = new Set<string>();
  const queue: HistoryAsset[] = [];
  let controller: AbortController | undefined;
  let workers = 0;

  async function load(signal: AbortSignal) {
    while (queue.length && !signal.aborted) {
      const ref = queue.shift();
      if (!ref) return;
      try {
        const { tokens } = await client.getTokens(
          { chainId: ref.chainId, contract: ref.token, unverified: "true" },
          signal,
        );
        const key = assetId(ref.chainId, ref.token);
        const token = tokens.find(
          (item) =>
            item?.chainId === ref.chainId &&
            typeof item.address === "string" &&
            assetId(item.chainId, item.address) === key &&
            typeof item.symbol === "string" &&
            (item.logo === undefined || typeof item.logo === "string") &&
            Number.isInteger(item.decimals) &&
            item.decimals >= 0 &&
            item.decimals <= 255,
        );
        if (!signal.aborted && token) {
          const current = state.getSnapshot();
          state.set({ ...current, tokens: new Map(current.tokens).set(key, token) });
        }
      } catch {
        // The row still has its status and explorer link if catalog metadata is missing.
      }
    }
  }

  return {
    state,
    start() {
      const run = new AbortController();
      controller = run;
      void client
        .getChains(undefined, run.signal)
        .then((chains) => {
          if (!run.signal.aborted && Array.isArray(chains))
            state.set({ ...state.getSnapshot(), chains: chains.filter((chain) => chain?.chainId) });
        })
        .catch(() => {});
      return () => {
        run.abort();
        queue.length = 0;
        requested.clear();
        workers = 0;
      };
    },
    add(assets: readonly HistoryAsset[]) {
      if (!controller) return;
      const { signal } = controller;
      for (const asset of assets) {
        const key = assetId(asset.chainId, asset.token);
        if (requested.has(key)) continue;
        requested.add(key);
        queue.push(asset);
      }
      while (queue.length && workers < 4) {
        workers++;
        void load(signal).finally(() => {
          if (!signal.aborted) workers--;
        });
      }
    },
  };
}

export function useHistoryCatalog(client: IntentClient, assets: readonly HistoryAsset[]) {
  const catalog = useMemo(() => historyCatalog(client), [client]);
  useEffect(() => catalog.start(), [catalog]);
  useEffect(() => catalog.add(assets), [catalog, assets]);
  return useStore(catalog.state);
}
