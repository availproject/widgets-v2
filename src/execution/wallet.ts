import { isAddress, isHex, numberToHex } from "viem";
import type { Address, Hex } from "../evm.js";

export interface WalletProvider {
  request(args: { method: string; params?: readonly unknown[] }): Promise<unknown>;
}
export interface WalletContext {
  provider: WalletProvider;
  account: Address;
  signal?: AbortSignal;
}
export interface Transaction {
  to: Address;
  data?: Hex;
  value?: bigint;
  gas?: bigint;
}
export interface ExecutionStep {
  kind: "approval" | "permit" | "intent" | "native" | "deposit" | "submit";
  label: string;
  state: "waiting" | "confirming" | "complete";
  chainId?: string;
  hash?: Hex;
}
export type StepListener = (step: ExecutionStep) => void;

export function chainNumber(id: string | number): bigint {
  const value = String(id).replace(/^EVM_/, "");
  if (!/^(?:[1-9]\d*|0x[0-9a-f]+)$/i.test(value) || BigInt(value) < 1n) {
    throw new Error("The service returned an unsupported chain.");
  }
  return BigInt(value);
}
export function address(value: string): Address {
  if (!isAddress(value, { strict: false }))
    throw new Error("The service returned an invalid EVM address.");
  return value;
}
export function hex(value: unknown): Hex {
  if (typeof value !== "string" || !isHex(value) || value.length % 2 !== 0)
    throw new Error("Expected bytes from the wallet or service.");
  return value;
}
export async function verifyWallet(ctx: WalletContext, chainId?: string | number) {
  ctx.signal?.throwIfAborted();
  const accounts = await ctx.provider.request({ method: "eth_accounts" });
  if (!Array.isArray(accounts) || accounts[0]?.toLowerCase() !== ctx.account.toLowerCase()) {
    throw new Error("Your connected wallet changed. Reconnect the original account to continue.");
  }
  if (chainId !== undefined) {
    const current = await ctx.provider.request({ method: "eth_chainId" });
    if (BigInt(String(current)) !== chainNumber(chainId)) {
      throw new Error(
        "Your wallet network changed. Switch back to the deposit network to continue.",
      );
    }
  }
  ctx.signal?.throwIfAborted();
}
export async function selectChain(ctx: WalletContext, chainId: string | number) {
  await verifyWallet(ctx);
  const target = chainNumber(chainId);
  const current = await ctx.provider.request({ method: "eth_chainId" });
  if (BigInt(String(current)) !== target) {
    ctx.signal?.throwIfAborted();
    await ctx.provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: numberToHex(target) }],
    });
  }
  await verifyWallet(ctx, chainId);
}
export function rpcTransaction(from: Address, tx: Transaction) {
  return {
    from,
    to: tx.to,
    data: tx.data ?? "0x",
    value: numberToHex(tx.value ?? 0n),
    ...(tx.gas === undefined ? {} : { gas: numberToHex(tx.gas) }),
  };
}
export function delay(ms: number, signal?: AbortSignal) {
  signal?.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      signal?.removeEventListener("abort", abort);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}
const busy = new WeakSet<WalletProvider>();
export async function withWalletLock<T>(
  provider: WalletProvider,
  run: () => Promise<T>,
): Promise<T> {
  if (busy.has(provider))
    throw new Error("Finish the open wallet request before starting another deposit.");
  busy.add(provider);
  try {
    return await run();
  } finally {
    busy.delete(provider);
  }
}
