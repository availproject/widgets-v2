import { decodeEventLog, erc20Abi, numberToHex, toEventSelector } from "viem";
import type { Hex } from "../../evm";
import { isNativeToken } from "../../execution/direct";
import { selectChain, verifyWallet, type WalletContext } from "../../execution/wallet";
import type { CashAsset, CashSession } from "./api";
import { settledAmount } from "./model";

const transferSelector = toEventSelector("Transfer(address,address,uint256)");
const hashPattern = /^0x[0-9a-f]{64}$/i;
interface FundingLog {
  address: string;
  data: Hex;
  topics: [Hex, ...Hex[]];
}
function isLog(entry: unknown): entry is FundingLog {
  return (
    typeof entry === "object" &&
    entry !== null &&
    "address" in entry &&
    typeof entry.address === "string" &&
    "data" in entry &&
    typeof entry.data === "string" &&
    "topics" in entry &&
    Array.isArray(entry.topics)
  );
}
export async function confirmedFunding(ctx: WalletContext, session: CashSession, asset: CashAsset) {
  const reported = settledAmount(session, asset, ctx.account);
  const hash = session.transaction?.txHash;
  if (!hash || !hashPattern.test(hash))
    throw new Error(
      "The provider has not supplied a funding transaction hash. Check this payment again before depositing.",
    );
  await selectChain(ctx, asset.chainId);
  const receipt = await ctx.provider.request({
    method: "eth_getTransactionReceipt",
    params: [hash],
  });
  if (
    !receipt ||
    typeof receipt !== "object" ||
    !("status" in receipt) ||
    !("transactionHash" in receipt) ||
    String(receipt.transactionHash).toLowerCase() !== hash.toLowerCase()
  )
    throw new Error(
      "The funding receipt is not available on the destination chain yet. Check again shortly.",
    );
  if (receipt.status !== "0x1")
    throw new Error(
      "The funding transaction did not succeed. Check the payment with your provider.",
    );
  await verifyWallet(ctx, asset.chainId);
  let delivered = reported;
  if (!isNativeToken(asset.token)) {
    if (!("logs" in receipt) || !Array.isArray(receipt.logs))
      throw new Error("The wallet could not read the funded token transfers.");
    const logs = receipt.logs
      .filter(isLog)
      .filter((entry) => entry.address.toLowerCase() === asset.token.toLowerCase());
    let credit = 0n;
    for (const log of logs) {
      if (log.topics[0]?.toLowerCase() !== transferSelector) continue;
      const entry = decodeEventLog({
        abi: erc20Abi,
        eventName: "Transfer",
        topics: log.topics,
        data: log.data,
      });
      const account = ctx.account.toLowerCase();
      if (entry.args.to.toLowerCase() === account) credit += entry.args.value;
      if (entry.args.from.toLowerCase() === account) credit -= entry.args.value;
    }
    delivered = credit;
  } else {
    const tx = await ctx.provider.request({ method: "eth_getTransactionByHash", params: [hash] });
    if (!tx || typeof tx !== "object" || !("to" in tx) || !("value" in tx))
      throw new Error("The native funding transaction is unavailable. Check again shortly.");
    if (
      String(tx.to).toLowerCase() === ctx.account.toLowerCase() &&
      (!("from" in tx) || String(tx.from).toLowerCase() !== ctx.account.toLowerCase())
    )
      delivered = BigInt(String(tx.value));
    else {
      // A batched native payout can target the provider contract. Cap the provider-attributed
      // amount by the receiving account's observed increase in the funding block.
      if (!("blockNumber" in receipt) || !receipt.blockNumber)
        throw new Error("The funding block is not available yet.");
      const block = BigInt(String(receipt.blockNumber));
      const balanceAt = async (height: bigint) =>
        BigInt(
          String(
            await ctx.provider.request({
              method: "eth_getBalance",
              params: [ctx.account, numberToHex(height)],
            }),
          ),
        );
      const [before, after] = await Promise.all([balanceAt(block - 1n), balanceAt(block)]);
      delivered = after - before;
    }
  }
  if (delivered <= 0n)
    throw new Error(
      "The funding receipt shows no transfer of this token to your connected wallet. Check with the provider.",
    );
  return { amount: delivered < reported ? delivered : reported, hash: hash as Hex };
}
