import { formatUnits } from "viem";
import type { HistoryEntry as ApiEntry, HistorySource, IntentClient } from "../api/client";
import { widgetError } from "../api/errors";
import type { LocalDeposit } from "../execution/local-history";
import { receiptUrl } from "../execution/receipt-url";
import { createStore } from "../store";
import type { HistoryEntry, HistoryToken } from "../ui/History";
import { assetId } from "./funding";
import {
  type HistoryAsset,
  type HistoryCatalog,
  historyAsset,
  historyChain,
} from "./history-assets";

interface Feed {
  rows: ApiEntry[];
  nextOffset: number | null;
  loading: boolean;
  error?: string;
}

export function createHistoryFeed(client: IntentClient, account: string, source: HistorySource) {
  const state = createStore<Feed>({ rows: [], nextOffset: 0, loading: true });
  let pending: AbortController | undefined;

  async function load() {
    const previous = state.getSnapshot();
    if (pending || previous.nextOffset === null) return;
    const controller = new AbortController();
    pending = controller;
    state.set({ ...previous, loading: true, error: undefined });
    try {
      const page = await client.historyPage(
        source,
        account,
        previous.nextOffset,
        20,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (
        !Array.isArray(page?.rffs) ||
        !Number.isSafeInteger(page.total) ||
        page.total < 0 ||
        page.rffs.some(
          (row) => typeof row?.request_hash !== "string" || typeof row.status !== "string",
        )
      ) {
        throw new Error("The history service returned an unreadable page. Try again.");
      }
      const offset = previous.nextOffset + page.rffs.length;
      state.set({
        rows: [...previous.rows, ...page.rffs],
        nextOffset: page.rffs.length > 0 && offset < page.total ? offset : null,
        loading: false,
      });
    } catch (error) {
      if (!controller.signal.aborted)
        state.set({ ...previous, loading: false, error: widgetError(error) });
    } finally {
      if (pending === controller) pending = undefined;
    }
  }

  function cancel() {
    pending?.abort();
    pending = undefined;
  }
  return { state, load, cancel };
}

const idKey = (id: string) => (/^0x[0-9a-f]+$/i.test(id) ? id.toLowerCase() : id);

function intentAssets(row: ApiEntry) {
  const request = row.request;
  const destination = request?.destinations?.[0];
  const asset = historyAsset(request?.destination_chain_id, destination?.contract_address);
  const sources = new Map<string, HistoryAsset>();
  for (const item of Array.isArray(request?.sources) ? request.sources : []) {
    const source = historyAsset(item?.chain_id, item?.contract_address);
    if (source) sources.set(assetId(source.chainId, source.token), source);
    if (sources.size === 3) break;
  }
  return { asset, sources: [...sources.values()], raw: destination?.value };
}

export function historyAssetRefs(remote: readonly ApiEntry[], local: readonly LocalDeposit[]) {
  return [
    ...remote.flatMap((row) => {
      const { asset, sources } = intentAssets(row);
      return asset ? [asset, ...sources] : sources;
    }),
    ...local.flatMap((row) => historyAsset(row.chainId, row.token) ?? []),
  ];
}

const emptyCatalog: HistoryCatalog = { chains: [], tokens: new Map() };
const intentExplorer = "https://nexus-v2.mainnet.avail.so/rff/";

export function activityEntries(
  remote: readonly ApiEntry[],
  local: readonly LocalDeposit[],
  catalog = emptyCatalog,
  destination?: { chainId: number; explorerUrl?: string },
) {
  const latest = new Map<string, ApiEntry>();
  for (const row of remote) {
    const key = idKey(row.request_hash);
    const previous = latest.get(key);
    if (
      !previous ||
      (row.updated_at ?? row.created_at ?? 0) >= (previous.updated_at ?? previous.created_at ?? 0)
    )
      latest.set(key, row);
  }
  const chains = new Map(catalog.chains.map((chain) => [chain.chainId, chain]));
  function tokenView(asset: HistoryAsset): HistoryToken {
    const key = assetId(asset.chainId, asset.token);
    const token = catalog.tokens.get(key);
    const chain = chains.get(asset.chainId);
    return {
      key,
      symbol: token?.symbol,
      logo: token?.logo,
      chain: chain?.name,
      chainLogo: chain?.logo,
    };
  }
  const entries = new Map<string, HistoryEntry>();
  for (const [key, row] of latest) {
    const { asset, sources, raw } = intentAssets(row);
    const token = asset && catalog.tokens.get(assetId(asset.chainId, asset.token));
    const amount =
      token && typeof raw === "string" && /^(?:\d{1,78}|0x[0-9a-f]{1,64})$/i.test(raw)
        ? formatUnits(BigInt(raw), token.decimals)
        : undefined;
    entries.set(key, {
      id: row.request_hash,
      method: "wallet",
      asset: asset && tokenView(asset),
      sources: sources.map(tokenView),
      amount,
      minimum: Boolean(amount),
      status: row.status,
      time: (row.created_at ?? row.updated_at ?? 0) * 1000,
      href: /^0x[0-9a-f]{64}$/i.test(row.request_hash) ? intentExplorer + key : undefined,
    });
  }
  for (const row of local) {
    const chainId = historyChain(row.chainId);
    const asset = historyAsset(row.chainId, row.token);
    const chain = chainId ? chains.get(chainId) : undefined;
    const configuredExplorer =
      chainId === `EVM_${destination?.chainId}` ? destination?.explorerUrl : undefined;
    const amount = parseAmountLabel(row.amountLabel);
    const estimate = amount ? undefined : parseAmountLabel(row.estimateLabel);
    const assetView = asset && tokenView(asset);
    const label = amount ?? estimate;
    entries.set(idKey(row.id), {
      id: row.id,
      method: row.kind === "cash" ? "cash" : "wallet",
      asset: {
        key: row.id,
        chain: chain?.name,
        chainLogo: chain?.logo,
        ...assetView,
        symbol: assetView?.symbol ?? label?.[2],
        logo: assetView?.logo ?? (typeof row.tokenLogo === "string" ? row.tokenLogo : undefined),
      },
      status: row.status,
      amount: label?.[1],
      estimated: Boolean(estimate),
      time: row.timestamp,
      href: receiptUrl(chain?.explorerUrl, row.hash) ?? receiptUrl(configuredExplorer, row.hash),
    });
  }
  return [...entries.values()].sort((a, b) => b.time - a.time);
}

function parseAmountLabel(label: unknown) {
  return typeof label === "string" ? /^(\d+(?:\.\d+)?)\s+(.+)$/.exec(label) : undefined;
}
