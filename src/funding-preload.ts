import { createContext } from "react";
import { createIntentClient, type IntentClient } from "./api/client";
import { whenBalanceReadsAvailable } from "./flows/balance-visibility";

export function preloadClient(baseUrl: string | undefined, clientId: string) {
  try {
    return createIntentClient({ baseUrl, clientId });
  } catch {
    // The widget reports configuration errors when opened.
    return undefined;
  }
}

function holdBalances(client: IntentClient, account: string) {
  const controller = new AbortController();
  const release = client.retainBalances(account);
  const stop = whenBalanceReadsAvailable(() => {
    void client.loadBalances(account, { signal: controller.signal }).catch(() => {});
  });
  return () => {
    stop();
    controller.abort();
    release();
  };
}

/** One owner per verified account and middleware scope, independent of navigation. */
export function createFundingPreload() {
  const widgets = new Set<{ client?: IntentClient; expected?: string }>();
  const active = new Map<string, () => void>();
  let account: string | undefined;
  let fallback: IntentClient | undefined;
  let sawWidget = false;
  let queued = false;

  function reconcile() {
    queued = false;
    const wanted = new Map<string, IntentClient>();
    if (account) {
      const scopes = sawWidget ? widgets : [{ client: fallback, expected: undefined }];
      for (const { client, expected } of scopes) {
        if (client && (!expected || expected === account))
          wanted.set(JSON.stringify([client.scopeKey, account]), client);
      }
    }
    for (const [key, release] of active) {
      if (wanted.has(key)) continue;
      release();
      active.delete(key);
    }
    if (account) {
      for (const [key, client] of wanted) {
        if (!active.has(key)) active.set(key, holdBalances(client, account));
      }
    }
  }
  function schedule() {
    if (queued) return;
    queued = true;
    queueMicrotask(reconcile);
  }
  return {
    setAccount(value: string | undefined, defaultClient: IntentClient | undefined) {
      account = value?.toLowerCase();
      fallback = defaultClient;
      schedule();
    },
    register(client?: IntentClient, expectedAccount?: string) {
      const widget = { client, expected: expectedAccount?.toLowerCase() };
      widgets.add(widget);
      // After a widget declares its scope, closing it must never switch the account to another API.
      sawWidget = true;
      schedule();
      return () => {
        widgets.delete(widget);
        schedule();
      };
    },
  };
}

export const ProviderFunding = createContext<ReturnType<typeof createFundingPreload> | undefined>(
  undefined,
);
