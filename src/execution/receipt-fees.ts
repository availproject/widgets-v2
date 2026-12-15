import { formatUnits } from "viem";
import type { Chain } from "../api/types";
import { type DirectOptions, directOperationId, executeDirect } from "./direct.js";
import { type Checkpoint, createRecoveryStore } from "./recovery.js";
import type { StepListener } from "./wallet.js";

export function confirmedGasLabel(
  checkpoint: Checkpoint | undefined,
  currency?: { symbol: string; decimals: number },
) {
  const fees = checkpoint?.receiptGas;
  if (!fees || !checkpoint || checkpoint.transactions.deposit?.state !== "confirmed") return;
  for (const transaction of Object.values(checkpoint.transactions)) {
    if (
      transaction?.state !== "confirmed" ||
      typeof transaction.hash !== "string" ||
      !Object.hasOwn(fees, transaction.hash.toLowerCase())
    )
      return;
  }
  let total = 0n;
  for (const paid of Object.values(fees)) {
    if (typeof paid !== "string" || !/^\d{1,156}$/.test(paid)) return;
    total += BigInt(paid);
  }
  if (
    !currency?.symbol ||
    !Number.isInteger(currency.decimals) ||
    currency.decimals < 0 ||
    currency.decimals > 255
  )
    return `${total} native base units`;
  return `${formatUnits(total, currency.decimals)} ${currency.symbol}`;
}

export async function executeDirectReceipt(
  direct: DirectOptions,
  signal: AbortSignal,
  onStep: StepListener,
  chains?: readonly Chain[],
  configuredCurrency?: { symbol: string; decimals: number },
) {
  const store = createRecoveryStore(directOperationId(direct));
  let checkpoint = store.read();
  const hash = await executeDirect({
    ...direct,
    signal,
    onStep,
    checkpoint,
    collectReceiptGas: true,
    saveCheckpoint(next) {
      store.save(next);
      checkpoint = next;
    },
  });
  const currency =
    chains?.find((chain) => chain.chainId === `EVM_${direct.chainId}`)?.nativeCurrency ??
    configuredCurrency;
  const fee = confirmedGasLabel(checkpoint, currency);
  store.clear();
  return { hash, fee };
}
