import { useEffect, useState } from "react";
import { widgetError } from "../../api/errors";
import { delay } from "../../execution/wallet";
import type { CashClient, CashSession } from "./api";
import { closedPaymentStatus } from "./recover";

export function useSession(api: CashClient, sessionId?: string) {
  const [result, setResult] = useState<{ value: CashSession; generation: number }>();
  const [error, setError] = useState<string>();
  const [generation, retry] = useState(0);
  useEffect(() => {
    if (!sessionId) return;
    const controller = new AbortController();
    const poll = async () => {
      setError(undefined);
      while (!controller.signal.aborted) {
        const status = await api.status(sessionId, controller.signal);
        if (controller.signal.aborted) return;
        if (status.sessionId !== sessionId)
          throw new Error("The provider returned a different payment session.");
        setResult({ value: status, generation });
        if (status.state === "SETTLED" || closedPaymentStatus(status)) return;
        await delay(3000, controller.signal);
      }
    };
    poll().catch((reason) => {
      if (!controller.signal.aborted) setError(widgetError(reason));
    });
    return () => controller.abort();
  }, [api, sessionId, generation]);
  return {
    session:
      result?.value.sessionId === sessionId && result?.generation === generation
        ? result.value
        : undefined,
    error,
    retry: () => retry((count) => count + 1),
  };
}
