import { mainnetMiddleware } from "../api/client";
import type { ResolvedWidgetConfig } from "../config";
import type { ExecutionStep } from "./wallet";

export interface ActiveIntent {
  id: string;
  phase: "review" | "wallet" | "submit";
  transactions: { kind: "approval" | "native"; chain: string; hash: string }[];
}
const hashPattern = /^0x[\da-f]{64}$/i;
export function activeIntentJournal(config: ResolvedWidgetConfig, account: string) {
  const dest = config.destination;
  const parts = [
    location.origin,
    (config.apiBaseUrl ?? mainnetMiddleware).replace(/\/+$/, ""),
    config.clientId ?? "widgets-v3",
    account.toLowerCase(),
    config.route ?? "exactIn",
    dest?.chainId ?? "",
    dest?.token.toLowerCase() ?? "",
    dest?.recipient.toLowerCase() ?? "",
  ];
  const key = `nexus-widget.v3.active-intent.${JSON.stringify(parts)}`;
  function read(): ActiveIntent | undefined {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    const record = JSON.parse(raw) as ActiveIntent;
    if (
      !record ||
      !hashPattern.test(record.id) ||
      !["review", "wallet", "submit"].includes(record.phase) ||
      !Array.isArray(record.transactions) ||
      !record.transactions.every(
        (tx) =>
          tx &&
          ["approval", "native"].includes(tx.kind) &&
          typeof tx.chain === "string" &&
          hashPattern.test(tx.hash),
      )
    ) {
      throw new Error(
        "This deposit recovery record is unreadable. Check your wallet activity and intent history before continuing.",
      );
    }
    return record;
  }
  const save = (value: ActiveIntent) => localStorage.setItem(key, JSON.stringify(value));
  return {
    read,
    begin(id: string) {
      const current = read();
      if (current && current.id !== id)
        throw new Error(
          "A previous deposit still needs attention. Return home and reopen Deposit with Wallet to review it.",
        );
      if (!hashPattern.test(id)) throw new Error("This quote has an invalid intent ID.");
      if (!current) save({ id, phase: "review", transactions: [] });
    },
    step(id: string, step: ExecutionStep) {
      if (step.kind !== "approval" && step.kind !== "native" && step.kind !== "submit") return;
      const current = read();
      if (current?.id !== id) return;
      if (step.kind === "submit") {
        if (current.phase !== "submit") save({ ...current, phase: "submit" });
        return;
      }
      const transactions = [...current.transactions];
      if (step.hash && !transactions.some((tx) => tx.hash === step.hash)) {
        transactions.push({ kind: step.kind, chain: step.chainId ?? "", hash: step.hash });
      }
      // Save before the wallet prompt, including the case where the tab closes before it returns a hash.
      if (current.phase !== "wallet" || transactions.length !== current.transactions.length)
        save({ ...current, phase: "wallet", transactions });
    },
    clear(id: string) {
      if (read()?.id === id) localStorage.removeItem(key);
    },
  };
}
