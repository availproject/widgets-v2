import type { HistoryEntry as ApiEntry, HistorySource, IntentClient } from "../api/client";
import { widgetError } from "../api/errors";
import type { LocalDeposit } from "../execution/local-history";
import { createStore } from "../store";
import type { HistoryEntry } from "../ui/History";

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

export function activityEntries(remote: readonly ApiEntry[], local: readonly LocalDeposit[]) {
  const latest = new Map<string, ApiEntry>();
  for (const row of remote) {
    const key = idKey(row.request_hash);
    const previous = latest.get(key);
    if (
      !previous ||
      (row.updated_at ?? row.created_at ?? 0) >= (previous.updated_at ?? previous.created_at ?? 0)
    ) {
      latest.set(key, row);
    }
  }
  const entries = new Map<string, HistoryEntry & { time: number }>();
  for (const [key, row] of latest) {
    const time = (row.created_at ?? row.updated_at ?? 0) * 1000;
    entries.set(key, {
      id: row.request_hash,
      title: "Wallet deposit",
      method: "wallet",
      description: row.request_hash,
      status: row.status,
      time,
      dateLabel: time ? new Date(time).toLocaleString() : undefined,
      tone:
        row.status === "fulfilled" ? "positive" : row.status === "expired" ? "warning" : "neutral",
    });
  }
  for (const row of local) {
    entries.set(idKey(row.id), {
      id: row.id,
      title: row.kind === "cash" ? "Cash deposit" : "Direct deposit",
      method: row.kind === "cash" ? "cash" : "wallet",
      tone:
        row.status === "confirmed" ? "positive" : row.status === "failed" ? "negative" : "neutral",
      status: row.status,
      amountLabel: row.amountLabel,
      description: row.hash ?? row.id,
      dateLabel: new Date(row.timestamp).toLocaleString(),
      time: row.timestamp,
    });
  }
  return [...entries.values()].sort((a, b) => b.time - a.time);
}
