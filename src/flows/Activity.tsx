import { useEffect, useState } from "react";
import type { HistoryEntry as ApiEntry } from "../api/client";
import { widgetError } from "../api/errors";
import { readLocalDeposits } from "../execution/local-history";
import { History, type HistoryEntry } from "../ui/History";
import type { DepositFlowProps } from "./types";

function remoteEntry(row: ApiEntry): HistoryEntry & { time: number } {
  const time = (row.created_at ?? row.updated_at ?? 0) * 1000;
  return {
    id: row.request_hash,
    title: "Wallet deposit",
    description: row.request_hash,
    status: row.status,
    time,
    dateLabel: time ? new Date(time).toLocaleString() : undefined,
    tone:
      row.status === "fulfilled" ? "positive" : row.status === "expired" ? "warning" : "neutral",
  };
}
export default function Activity({ client, account, onBack }: DepositFlowProps) {
  const [remote, setRemote] = useState<ReturnType<typeof remoteEntry>[]>([]);
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [local, setLocal] = useState(() => readLocalDeposits(account));
  useEffect(() => {
    const update = () => setLocal(readLocalDeposits(account));
    window.addEventListener("nexus-widget:activity", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("nexus-widget:activity", update);
      window.removeEventListener("storage", update);
    };
  }, [account]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision retries the same failed page.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    client
      .history(account, offset, 20, controller.signal)
      .then(({ nexus, external }) => {
        if (controller.signal.aborted) return;
        const page = [...nexus.rffs, ...external.rffs].map(remoteEntry);
        setRemote((previous) => [
          ...new Map([...(offset ? previous : []), ...page].map((e) => [e.id, e])).values(),
        ]);
        setMore(offset + 20 < Math.max(nexus.total, external.total));
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(widgetError(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [client, account, offset, revision]);
  const entries = [
    ...remote,
    ...local.map((row) => ({
      id: row.id,
      title: row.kind === "cash" ? "Cash deposit" : "Direct deposit",
      status: row.status,
      amountLabel: row.amountLabel,
      description: row.hash ?? row.id,
      dateLabel: new Date(row.timestamp).toLocaleString(),
      time: row.timestamp,
    })),
  ].sort((a, b) => b.time - a.time);
  return (
    <History
      entries={entries}
      loading={loading}
      error={error || undefined}
      onBack={onBack}
      onRetry={() => setRevision((n) => n + 1)}
      onMore={!loading && !error && more ? () => setOffset((n) => n + 20) : undefined}
    />
  );
}
