import { useEffect, useState } from "react";
import type { IntentClient } from "../../api/client";
import type { ResolvedWidgetConfig } from "../../config";
import { lazyDepositFlow } from "../types";
import type { CashInitial } from "./catalog";

const load = () => import("./CashFlow");
export const cashFlow = lazyDepositFlow(load);

export function useCashWarmup(
  config: ResolvedWidgetConfig,
  client: IntentClient | undefined,
  wanted: boolean,
) {
  const [result, setResult] = useState<{ key: string; value?: CashInitial }>();
  const chain = config.destination?.chainId;
  const token = config.destination?.token;
  const base = config.apiBaseUrl;
  const source = config.onramp?.clientSource;
  const key =
    wanted && config.onramp?.enabled && client && chain && token
      ? JSON.stringify([client.scopeKey, source, chain, token])
      : "";
  const cached = result?.key === key;
  useEffect(() => {
    if (cached || !key || !client || !chain || !token) return;
    const controller = new AbortController();
    const { signal } = controller;
    void load()
      .then(({ preloadCashCatalog }) =>
        preloadCashCatalog(client, `EVM_${chain}`, token, base, source, signal),
      )
      .catch(() => undefined)
      .then((value) => {
        if (!signal.aborted) setResult({ key, value });
      });
    return () => controller.abort();
  }, [base, cached, chain, client, key, source, token]);
  return { loading: Boolean(key && !cached), value: cached ? result?.value : undefined };
}
