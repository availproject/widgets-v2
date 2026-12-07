import { type Abi, encodeFunctionData } from "viem";
import type { IntentClient, IntentStatusResult, Quote, SubmitRequest } from "../api/client";
import { ApiError } from "../api/errors";
import type { Hex } from "../evm";
import { assertLive, checkSignaturePlan, signRequirements } from "./quote-signatures";
import { createRecoveryStore, journal, type RecoveryOptions, sendConfirmed } from "./recovery";
import { address, delay, hex, verifyWallet, type WalletContext, withWalletLock } from "./wallet";

interface RunOptions extends WalletContext, RecoveryOptions {
  client: IntentClient;
  quote: Quote;
  signed?: WeakMap<object, Hex>;
}
function nativeCall(item: Quote["nativeTransactions"][number], signature: Hex) {
  const args: unknown[] = [item.vaultRequest, signature, BigInt(item.sourceIndex)];
  if (item.functionName === "depositRouter") {
    if (!item.payload || item.argsTemplate.authorization !== "0x")
      throw new Error("The native deposit instructions are incomplete.");
    args.push(hex(item.payload), "0x");
  }
  return {
    to: address(item.to),
    value: BigInt(item.value),
    data: encodeFunctionData({ abi: item.abi as Abi, functionName: item.functionName, args }),
    ...(item.gas === undefined ? {} : { gas: BigInt(item.gas) }),
  };
}
async function executeQuote(options: RunOptions) {
  const { quote, onStep, client } = options;
  if (!quote.isExecutable)
    throw new Error(
      quote.executionWarnings[0]?.message ??
        "This quote cannot execute. Change the sources and try again.",
    );
  checkSignaturePlan(quote, options.account);
  await verifyWallet(options);
  const operation = quote.quoteId;
  const store =
    !options.saveCheckpoint && typeof localStorage !== "undefined"
      ? createRecoveryStore(operation)
      : undefined;
  const ledger = journal(operation, {
    checkpoint: options.checkpoint ?? store?.read(),
    saveCheckpoint: options.saveCheckpoint ?? store?.save,
  });
  assertLive(quote);
  for (const [i, item] of quote.allowances.entries()) {
    if (BigInt(item.deficit) === 0n || item.authorizationType === "permit") continue;
    if (!item.approval || item.owner.toLowerCase() !== options.account.toLowerCase())
      throw new Error("The quote does not include a matching token approval.");
    assertLive(quote);
    await sendConfirmed(
      options,
      item.chainId,
      {
        to: address(item.approval.to),
        data: hex(item.approval.data),
        value: BigInt(item.approval.value),
      },
      { kind: "approval", label: "Approve the source token in your wallet" },
      `approval-${i}`,
      ledger,
      onStep,
    );
  }
  const { signatures, intentSignature } = await signRequirements(options);
  const nativeTxReceipts: NonNullable<SubmitRequest["nativeTxReceipts"]> = [];
  for (const item of quote.nativeTransactions) {
    assertLive(quote);
    const hash = await sendConfirmed(
      options,
      item.chainId,
      nativeCall(item, intentSignature),
      { kind: "native", label: "Deposit the native source token" },
      `native-${item.sourceIndex}`,
      ledger,
      onStep,
    );
    nativeTxReceipts.push({ sourceIndex: item.sourceIndex, txHash: hash });
  }
  await verifyWallet(options);
  assertLive(quote);
  onStep?.({ kind: "submit", label: "Submit the signed deposit", state: "waiting" });
  const result = await client.submit(
    {
      provider: quote.provider,
      fees: quote.fees,
      rff: quote.rff,
      quoteSignature: quote.quoteSignature,
      signatures,
      ...(nativeTxReceipts.length ? { nativeTxReceipts } : {}),
    },
    options.signal,
  );
  onStep?.({ kind: "submit", label: "Deposit submitted", state: "complete" });
  store?.clear();
  return result;
}
export function runQuote(options: RunOptions) {
  return withWalletLock(options, () => executeQuote(options));
}

export async function trackIntent(
  client: Pick<IntentClient, "status">,
  id: string,
  onStatus?: (value: IntentStatusResult) => void,
  signal?: AbortSignal,
): Promise<IntentStatusResult> {
  let consecutiveErrors = 0;
  for (;;) {
    signal?.throwIfAborted();
    try {
      const result = await client.status(id, signal);
      onStatus?.(result);
      if (result.status === "fulfilled" || result.status === "expired") return result;
      consecutiveErrors = 0;
    } catch (error) {
      signal?.throwIfAborted();
      const transient =
        !(error instanceof ApiError) || error.status >= 500 || [404, 429].includes(error.status);
      if (!transient || ++consecutiveErrors >= 5) throw error;
    }
    await delay(2000, signal);
  }
}
