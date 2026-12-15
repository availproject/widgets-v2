import type { Hex } from "../evm";
import { chainNumber, type StepListener } from "./wallet";

const localStatuses = [
  "pending",
  "confirmed",
  "failed",
  "cancelled",
  "expired",
  "refunded",
  "abandoned",
] as const;
export interface LocalDeposit {
  id: string;
  kind: "direct" | "cash";
  chainId: string;
  status: (typeof localStatuses)[number];
  hash?: Hex;
  token?: string;
  tokenLogo?: string;
  amountLabel?: string;
  estimateLabel?: string;
  timestamp: number;
}
const activityKey = (account: string) => `nexus-widget.v3.activity.${account.toLowerCase()}`;
export function readLocalDeposits(account: string): LocalDeposit[] {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(activityKey(account)) ?? "[]");
    if (!Array.isArray(values)) return [];
    return values.filter((value): value is LocalDeposit =>
      Boolean(
        value &&
          typeof value.id === "string" &&
          typeof value.chainId === "string" &&
          ["direct", "cash"].includes(value.kind) &&
          localStatuses.includes(value.status) &&
          Number.isFinite(value.timestamp),
      ),
    );
  } catch {
    return [];
  }
}
export function recordLocalDeposit(account: string, entry: Omit<LocalDeposit, "timestamp">) {
  const existing = readLocalDeposits(account);
  const old = existing.find((item) => item.id === entry.id);
  const next = [
    { ...old, ...entry, timestamp: old?.timestamp ?? Date.now() },
    ...existing.filter((item) => item.id !== entry.id),
  ];
  try {
    localStorage.setItem(activityKey(account), JSON.stringify(next.slice(0, 100)));
    window.dispatchEvent(new Event("nexus-widget:activity"));
  } catch {
    /* The funded operation still has its wallet receipt when storage is unavailable. */
  }
}

/** Index the broadcast before notifying the screen, which can unmount during the wallet request. */
export function withDirectHistory(
  account: string,
  chainId: number | string,
  onStep: StepListener,
  details?: Pick<LocalDeposit, "token" | "amountLabel">,
): StepListener {
  return (event) => {
    if (event.kind === "deposit" && event.hash && event.state !== "waiting") {
      recordLocalDeposit(account, {
        ...details,
        id: event.hash,
        hash: event.hash,
        kind: "direct",
        chainId: `EVM_${chainNumber(chainId)}`,
        status: event.state === "complete" ? "confirmed" : "pending",
      });
    }
    onStep(event);
  };
}
