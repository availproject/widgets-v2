import { useEffect, useMemo, useState } from "react";
import type { HistorySource, IntentClient } from "../api/client";
import { readLocalDeposits, recordLocalDeposit } from "../execution/local-history";
import { checkPendingReceipts } from "../execution/pending-receipts";
import { useStore } from "../store";
import { History, type HistoryIssue } from "../ui/History";
import { activityEntries, createHistoryFeed, historyAssetRefs } from "./activity-history";
import { useHistoryCatalog } from "./history-assets";
import type { DepositFlowProps } from "./types";

function useHistoryFeed(client: IntentClient, account: string, source: HistorySource) {
  const feed = useMemo(() => createHistoryFeed(client, account, source), [client, account, source]);
  const snapshot = useStore(feed.state);
  useEffect(() => {
    void feed.load();
    return feed.cancel;
  }, [feed]);
  return { ...snapshot, load: feed.load };
}

export default function Activity({ client, account, provider, onBack, config }: DepositFlowProps) {
  const nexus = useHistoryFeed(client, account, "nexus");
  const external = useHistoryFeed(client, account, "external");
  const [revision, setRevision] = useState(0);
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
  const [receiptError, setReceiptError] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision retries a failed receipt check.
  useEffect(() => {
    const controller = new AbortController();
    setReceiptError("");
    checkPendingReceipts(
      { account, provider, signal: controller.signal },
      readLocalDeposits(account),
      (entry) => recordLocalDeposit(account, entry),
    ).catch(() => {
      if (!controller.signal.aborted)
        setReceiptError(
          "The wallet could not check a pending receipt. Reconnect to its network and try again.",
        );
    });
    return () => controller.abort();
  }, [account, provider, revision]);
  const issues: HistoryIssue[] = [];
  for (const [label, feed] of [
    ["Nexus", nexus],
    ["External", external],
  ] as const) {
    if (feed.error) {
      issues.push({
        message: `${label} history could not load. ${feed.error}`,
        retryLabel: label === "Nexus" ? "Retry Nexus history" : "Retry external history",
        onRetry: feed.load,
      });
    }
  }
  if (receiptError) {
    issues.push({
      message: receiptError,
      retryLabel: "Retry pending receipts",
      onRetry: () => setRevision((n) => n + 1),
    });
  }
  const more = [nexus, external].filter(
    (feed) => feed.nextOffset !== null && !feed.loading && !feed.error,
  );
  const remote = useMemo(() => [...nexus.rows, ...external.rows], [nexus.rows, external.rows]);
  const assets = useMemo(() => historyAssetRefs(remote, local), [remote, local]);
  const catalog = useHistoryCatalog(client, assets);
  return (
    <History
      entries={activityEntries(remote, local, catalog, config.destination)}
      depositTitle={
        config.title ??
        (config.appearance?.appName ? `Deposit to ${config.appearance.appName}` : undefined)
      }
      loading={nexus.loading || external.loading}
      issues={issues}
      onBack={onBack}
      onMore={
        more.length
          ? () => {
              for (const feed of more) void feed.load();
            }
          : undefined
      }
    />
  );
}
