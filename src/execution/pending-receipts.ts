import type { LocalDeposit } from "./local-history";
import { chainNumber, verifyWallet, type WalletContext } from "./wallet";

/** Resolve only previously broadcast direct transaction hashes, while staying on the active chain. */
export async function checkPendingReceipts(
  ctx: WalletContext,
  entries: readonly LocalDeposit[],
  record: (entry: LocalDeposit) => void,
) {
  const pending = entries.filter(
    (entry) =>
      entry.kind === "direct" &&
      entry.status === "pending" &&
      /^0x[0-9a-f]{64}$/i.test(entry.hash ?? ""),
  );
  if (!pending.length) return;
  await verifyWallet(ctx);
  const chain = chainNumber(String(await ctx.provider.request({ method: "eth_chainId" })));
  for (const entry of pending) {
    ctx.signal?.throwIfAborted();
    if (entry.chainId !== `EVM_${chain}` && entry.chainId !== String(chain)) continue;
    const receipt = await ctx.provider.request({
      method: "eth_getTransactionReceipt",
      params: [entry.hash],
    });
    if (
      !receipt ||
      typeof receipt !== "object" ||
      !("transactionHash" in receipt) ||
      String(receipt.transactionHash).toLowerCase() !== entry.hash?.toLowerCase() ||
      !("status" in receipt)
    )
      continue;
    if (receipt.status !== "0x1" && receipt.status !== "0x0") continue;
    await verifyWallet(ctx, String(chain));
    record({ ...entry, status: receipt.status === "0x1" ? "confirmed" : "failed" });
  }
}
