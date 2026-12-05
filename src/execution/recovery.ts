import { isWalletRejection } from "../api/errors";
import type { Hex } from "../evm.js";
import {
  delay,
  type ExecutionStep,
  hex,
  rpcTransaction,
  type StepListener,
  selectChain,
  type Transaction,
  verifyWallet,
  type WalletContext,
} from "./wallet.js";

export interface Checkpoint {
  operation: string;
  transactions: Record<string, { state: "prompt" } | { state: "sent" | "confirmed"; hash: Hex }>;
}
export interface RecoveryOptions {
  checkpoint?: Checkpoint;
  saveCheckpoint?: (snapshot: Checkpoint) => void;
  onStep?: StepListener;
}
export function createRecoveryStore(operation: string) {
  const key = `nexus-widget.v3.operation.${operation}`;
  return {
    read(): Checkpoint | undefined {
      const saved = localStorage.getItem(key);
      if (!saved) return undefined;
      try {
        const value: Checkpoint = JSON.parse(saved);
        if (
          value.operation === operation &&
          value.transactions &&
          typeof value.transactions === "object"
        )
          return value;
      } catch {
        /* A damaged record needs manual reconciliation. */
      }
      throw new Error(
        "Deposit recovery data is unreadable. Check wallet activity before starting again.",
      );
    },
    save: (snapshot: Checkpoint) => localStorage.setItem(key, JSON.stringify(snapshot)),
    clear: () => localStorage.removeItem(key),
  };
}
export function journal(operation: string, options: RecoveryOptions) {
  if (options.checkpoint && options.checkpoint.operation !== operation) {
    throw new Error("The saved deposit belongs to a different operation.");
  }
  let snapshot: Checkpoint = options.checkpoint ?? { operation, transactions: {} };
  const set = (key: string, value?: Checkpoint["transactions"][string]) => {
    const transactions = { ...snapshot.transactions };
    if (value) transactions[key] = value;
    else delete transactions[key];
    snapshot = { operation, transactions };
    options.saveCheckpoint?.(snapshot);
  };
  return { get: (key: string) => snapshot.transactions[key], set };
}
export type Journal = ReturnType<typeof journal>;

export class RevertedTransaction extends Error {}

export async function sendConfirmed(
  ctx: WalletContext,
  chain: string | number,
  tx: Transaction,
  step: Pick<ExecutionStep, "kind" | "label">,
  key: string,
  ledger: Journal,
  onStep?: StepListener,
): Promise<Hex> {
  await selectChain(ctx, chain);
  const previous = ledger.get(key);
  if (previous?.state === "prompt") {
    throw new Error(
      "Your wallet may already have broadcast this transaction. Check its activity before starting a new deposit.",
    );
  }
  const chainId = String(chain);
  let hash = previous?.hash;
  if (!hash) {
    onStep?.({ ...step, chainId, state: "waiting" });
    await verifyWallet(ctx, chain);
    ledger.set(key, { state: "prompt" });
    try {
      hash = hex(
        await ctx.provider.request({
          method: "eth_sendTransaction",
          params: [rpcTransaction(ctx.account, tx)],
        }),
      );
      if (hash.length !== 66)
        throw new Error("The wallet did not return a transaction hash. Check wallet activity.");
    } catch (error) {
      if (isWalletRejection(error)) ledger.set(key);
      throw error;
    }
    ledger.set(key, { state: "sent", hash });
  }
  onStep?.({ ...step, chainId, hash, state: "confirming" });
  for (;;) {
    await verifyWallet(ctx, chain);
    const receipt = await ctx.provider.request({
      method: "eth_getTransactionReceipt",
      params: [hash],
    });
    if (receipt && typeof receipt === "object" && "status" in receipt) {
      if (
        ("transactionHash" in receipt &&
          String(receipt.transactionHash).toLowerCase() !== hash.toLowerCase()) ||
        ("from" in receipt && String(receipt.from).toLowerCase() !== ctx.account.toLowerCase()) ||
        ("to" in receipt && String(receipt.to).toLowerCase() !== tx.to.toLowerCase())
      ) {
        throw new Error(
          "The receipt does not match the original wallet transaction. Check your wallet activity.",
        );
      }
      if (receipt.status === "0x0") {
        // A mined revert spent gas but did not transfer funds. A user-initiated retry
        // must be allowed to produce a new transaction instead of replaying this receipt.
        ledger.set(key);
        throw new RevertedTransaction(
          "The transaction reverted. Check the transaction in your wallet before trying again.",
        );
      }
      if (receipt.status !== "0x1")
        throw new Error(
          "The wallet returned an unknown transaction status. Check the original transaction before trying again.",
        );
      ledger.set(key, { state: "confirmed", hash });
      onStep?.({ ...step, chainId, hash, state: "complete" });
      return hash;
    }
    await delay(2000, ctx.signal);
  }
}
