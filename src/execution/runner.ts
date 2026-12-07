import { type Abi, encodeFunctionData, getTypesForEIP712Domain } from "viem";
import type { IntentClient, IntentStatusResult, Quote, SubmitRequest } from "../api/client";
import { ApiError } from "../api/errors";
import type { Hex } from "../evm";
import { createRecoveryStore, journal, type RecoveryOptions, sendConfirmed } from "./recovery";
import {
  address,
  delay,
  hex,
  selectChain,
  verifyWallet,
  type WalletContext,
  withWalletLock,
} from "./wallet";

interface RunOptions extends WalletContext, RecoveryOptions {
  client: IntentClient;
  quote: Quote;
}
type Signature = SubmitRequest["signatures"][number];

function assertLive(quote: Quote) {
  if (BigInt(quote.expiry) * 1000n <= BigInt(Date.now())) {
    throw new Error("This quote expired. Review a new quote before signing.");
  }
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
async function signRequirements(options: RunOptions) {
  const { quote, account, provider, onStep } = options;
  const signatures: Signature[] = [];
  const intent = quote.submitRequirements.requiredSignatures.find((item) => item.kind === "intent");
  if (!intent) throw new Error("The quote is missing its intent signature request.");
  for (const [i, item] of quote.submitRequirements.requiredSignatures.entries()) {
    if (item.kind !== "sourceApproval") continue;
    await selectChain(options, item.chainId);
    assertLive(quote);
    const step = {
      kind: "permit",
      id: `permit-${i}`,
      label: "Sign permission for this source token",
      chainId: String(item.chainId),
    } as const;
    onStep?.({ ...step, state: "waiting" });
    const domain = item.data.domain;
    const domainTypes = getTypesForEIP712Domain({
      domain: {
        ...domain,
        verifyingContract: address(domain.verifyingContract),
        chainId: domain.chainId === undefined ? undefined : Number(domain.chainId),
        salt: domain.salt ? hex(domain.salt) : undefined,
      },
    });
    const typedData = { ...item.data, types: { ...item.data.types, EIP712Domain: domainTypes } };
    const signature = hex(
      await provider.request({
        method: "eth_signTypedData_v4",
        params: [account, JSON.stringify(typedData)],
      }),
    );
    signatures.push({
      kind: item.kind,
      universe: item.universe,
      signingScheme: item.signingScheme,
      chainId: item.chainId,
      tokenAddress: item.tokenAddress,
      signature,
    });
    onStep?.({ ...step, state: "complete" });
  }
  await verifyWallet(options);
  assertLive(quote);
  const step = { kind: "intent", label: "Sign this reviewed deposit intent" } as const;
  onStep?.({ ...step, state: "waiting" });
  const intentSignature = hex(
    await provider.request({
      method: "personal_sign",
      params: [hex(intent.data.message), account],
    }),
  );
  signatures.unshift({
    kind: "intent",
    universe: intent.universe,
    signingScheme: intent.signingScheme,
    signature: intentSignature,
  });
  onStep?.({ ...step, state: "complete" });
  return { signatures, intentSignature };
}
async function executeQuote(options: RunOptions) {
  const { quote, onStep, client } = options;
  if (!quote.isExecutable)
    throw new Error(
      quote.executionWarnings[0]?.message ??
        "This quote cannot execute. Change the sources and try again.",
    );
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
