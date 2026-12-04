import type { Hex } from "viem";
import type { Checkpoint } from "../../execution/recovery";
import type { CashAsset, SessionBody } from "./api";

export interface Payment {
  key: string;
  asset: CashAsset;
  body: SessionBody;
  sessionId?: string;
  fundingHash?: Hex;
  receivedLabel?: string;
  deposit?: Checkpoint;
  confirmed?: Hex;
}
export function paymentStore(scope: string) {
  const key = `nexus-widget.v3.cash.${scope}`;
  return {
    read(): Payment | undefined {
      const raw = localStorage.getItem(key);
      if (!raw) return undefined;
      try {
        const parsed = JSON.parse(raw);
        if (
          typeof parsed.key === "string" &&
          parsed.body?.destination &&
          parsed.asset?.currencyCode
        )
          return parsed;
      } catch {
        /* Require manual reconciliation of incomplete local records. */
      }
      throw new Error(
        "This payment’s recovery record is unreadable. Check with your payment provider before starting again.",
      );
    },
    save: (value: Payment) => localStorage.setItem(key, JSON.stringify(value)),
    clear: () => localStorage.removeItem(key),
  };
}
