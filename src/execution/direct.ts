import { encodeFunctionData, erc20Abi, keccak256, stringToHex } from "viem";
import { type Address, type Hex, isNativeToken } from "../evm.js";

export { isNativeToken } from "../evm.js";

import { journal, type RecoveryOptions, sendConfirmed } from "./recovery.js";
import {
  address,
  chainNumber,
  rpcTransaction,
  selectChain,
  type Transaction,
  verifyWallet,
  type WalletContext,
  withWalletLock,
} from "./wallet.js";

export interface DirectCall extends Transaction {
  spender?: Address;
  /** Null explicitly skips approval. An omitted value preserves the v3 contract-call convention. */
  approval?: { spender: Address; amount: bigint } | null;
}
export function callApproval(call: DirectCall, amount: bigint) {
  return call.approval === undefined ? { spender: call.spender ?? call.to, amount } : call.approval;
}
export interface DirectOptions extends WalletContext {
  chainId: number | string;
  token: Address;
  recipient: Address;
  amount: bigint;
  call?: (amount: bigint, account: Address) => DirectCall;
  mode?: "exact" | "reserve-gas";
  /** An integrator-supplied gas budget when pending funding or approval prevents simulation. */
  gasLimit?: bigint;
}
export class DirectError extends Error {
  constructor(
    readonly reason: "token" | "gas" | "estimate",
    message: string,
  ) {
    super(message);
  }
}
function transaction(options: DirectOptions, amount: bigint): DirectCall {
  if (options.call) return options.call(amount, options.account);
  if (isNativeToken(options.token)) return { to: options.recipient, value: amount };
  return {
    to: options.token,
    data: encodeFunctionData({
      abi: erc20Abi,
      functionName: "transfer",
      args: [options.recipient, amount],
    }),
  };
}
async function numberRpc(
  ctx: WalletContext,
  method: string,
  params: unknown[] = [],
): Promise<bigint> {
  ctx.signal?.throwIfAborted();
  return BigInt(String(await ctx.provider.request({ method, params })));
}
async function readErc20(ctx: DirectOptions, data: Hex) {
  return numberRpc(ctx, "eth_call", [{ to: ctx.token, data }, "latest"]);
}
function approve(token: Address, spender: Address, amount: bigint) {
  return {
    to: token,
    data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, amount] }),
  };
}
async function estimate(ctx: DirectOptions, tx: Transaction) {
  // A zero gas price in the simulation lets a native full-balance transfer be sized before reserving its fee.
  const estimated = await numberRpc(ctx, "eth_estimateGas", [
    { ...rpcTransaction(ctx.account, tx), gasPrice: "0x0" },
  ]);
  if (tx.gas !== undefined && tx.gas < estimated)
    throw new DirectError(
      "estimate",
      "The configured deposit gas limit is below the wallet estimate.",
    );
  return tx.gas ?? estimated;
}
async function feePrice(ctx: DirectOptions) {
  const price = await numberRpc(ctx, "eth_gasPrice");
  return price;
}
export interface DirectPlan {
  amount: bigint;
  requiredGas: bigint;
  nativeBalance: bigint;
  tokenBalance: bigint;
  approval?: Transaction;
  deposit: DirectCall;
  needsApproval: boolean;
  gasEstimateComplete: boolean;
}
async function planDirect(options: DirectOptions, fundingPending: boolean): Promise<DirectPlan> {
  if (options.amount <= 0n) throw new DirectError("token", "Enter an amount above zero.");
  address(options.recipient);
  await selectChain(options, options.chainId);
  const native = isNativeToken(options.token);
  const nativeBalance = await numberRpc(options, "eth_getBalance", [options.account, "latest"]);
  const tokenBalance = native
    ? nativeBalance
    : await readErc20(
        options,
        encodeFunctionData({ abi: erc20Abi, functionName: "balanceOf", args: [options.account] }),
      );
  if (!fundingPending && tokenBalance < options.amount)
    throw new DirectError("token", "Your balance on the destination chain is too low.");
  const raw = transaction(options, options.amount);
  const requested = !native && options.call ? callApproval(raw, options.amount) : null;
  const allowance = requested
    ? await readErc20(
        options,
        encodeFunctionData({
          abi: erc20Abi,
          functionName: "allowance",
          args: [options.account, requested.spender],
        }),
      )
    : 0n;
  const approval =
    requested && allowance < requested.amount
      ? approve(options.token, requested.spender, requested.amount)
      : undefined;
  const price = await feePrice(options);
  const approvalUnits = approval ? await estimate(options, approval) : 0n;
  const gasLimit = raw.gas ?? options.gasLimit;
  const depositBudget = gasLimit && gasLimit > 0n ? gasLimit : undefined;
  const missingFunding = fundingPending && !native && tokenBalance < options.amount;
  let complete = true;
  let depositUnits = 0n;
  if (approval || missingFunding) {
    // Simulate the deposit after settlement and approval. The wallet would revert on the old state.
    if (depositBudget) depositUnits = depositBudget;
    else if (fundingPending)
      throw new DirectError(
        "estimate",
        "This app needs a deposit gas budget before accepting this cash payment.",
      );
    else complete = false;
  } else {
    try {
      depositUnits = await estimate(options, raw);
    } catch (issue) {
      options.signal?.throwIfAborted();
      if (issue instanceof DirectError) throw issue;
      if (fundingPending && nativeBalance < (raw.value ?? 0n) && depositBudget)
        depositUnits = depositBudget;
      else
        throw new DirectError(
          "estimate",
          "The wallet could not simulate the deposit. Check the network and contract details.",
        );
    }
  }
  let requiredGas = (approvalUnits + depositUnits) * price;
  let amount = options.amount;
  let deposit = raw;
  if (native && options.mode === "reserve-gas") {
    amount -= requiredGas;
    if (amount <= 0n)
      throw new DirectError("gas", "The native payment does not cover its network fee.");
    deposit = transaction(options, amount);
    // Some contracts charge a different amount of gas for a different deposit size.
    if (!fundingPending) {
      const revised = (await estimate(options, deposit)) * price;
      if (revised > requiredGas) {
        requiredGas = revised;
        amount = options.amount - requiredGas;
        if (amount <= 0n)
          throw new DirectError("gas", "The native payment does not cover its network fee.");
        deposit = transaction(options, amount);
        if ((await estimate(options, deposit)) * price > requiredGas)
          throw new DirectError("estimate", "The network fee changed. Review the deposit again.");
      }
    }
  }
  const available = nativeBalance + (fundingPending && native ? options.amount : 0n);
  if (available < requiredGas + (deposit.value ?? 0n)) {
    throw new DirectError("gas", "Add native gas on the destination chain before continuing.");
  }
  await verifyWallet(options, options.chainId);
  return {
    amount,
    requiredGas,
    nativeBalance,
    tokenBalance,
    approval,
    deposit,
    needsApproval: Boolean(approval),
    gasEstimateComplete: complete,
  };
}
export function prepareDirect(options: DirectOptions) {
  return planDirect(options, false);
}
/** Run before opening the onramp checkout, then prepare again against settled balances. */
export function preflightFunding(options: DirectOptions) {
  return planDirect(options, true);
}
export function directOperationId(options: DirectOptions) {
  const tx = transaction(options, options.amount);
  return keccak256(
    stringToHex(
      [
        chainNumber(options.chainId),
        options.account.toLowerCase(),
        options.token.toLowerCase(),
        options.recipient.toLowerCase(),
        options.amount,
        options.mode ?? "exact",
        tx.to.toLowerCase(),
        tx.value ?? 0n,
        tx.data ?? "0x",
        tx.spender?.toLowerCase() ?? "",
        ...(tx.approval === undefined
          ? []
          : [
              tx.approval?.spender.toLowerCase() ?? "no-approval",
              tx.approval?.amount ?? 0n,
              tx.gas ?? 0n,
            ]),
      ].join("|"),
    ),
  );
}
export function executeDirect(
  options: DirectOptions & RecoveryOptions & { reviewedAmount?: bigint },
) {
  return withWalletLock(options, async () => {
    const ledger = journal(directOperationId(options), options);
    const step = { kind: "deposit", label: "Confirm your deposit" } as const;
    // Receipt recovery must work even after the transfer has consumed the balance.
    if (ledger.get("deposit")) {
      return sendConfirmed(
        options,
        options.chainId,
        transaction(options, options.amount),
        step,
        "deposit",
        ledger,
        options.onStep,
      );
    }
    if (ledger.get("approval")) {
      const initial = transaction(options, options.amount);
      const authorization = callApproval(initial, options.amount);
      if (!authorization)
        throw new Error(
          "This deposit does not request the previously recorded token approval. Review the original transaction.",
        );
      const approved = approve(options.token, authorization.spender, authorization.amount);
      await sendConfirmed(
        options,
        options.chainId,
        approved,
        { kind: "approval", label: "Confirm token approval" },
        "approval",
        ledger,
        options.onStep,
      );
    }
    let plan = await prepareDirect(options);
    if (plan.approval) {
      await sendConfirmed(
        options,
        options.chainId,
        plan.approval,
        { kind: "approval", label: "Approve the deposit contract" },
        "approval",
        ledger,
        options.onStep,
      );
      plan = await prepareDirect(options);
      if (plan.approval)
        throw new Error(
          "The confirmed approval is insufficient. Check the token allowance in your wallet.",
        );
    }
    if (options.reviewedAmount !== undefined && plan.amount !== options.reviewedAmount)
      throw new DirectError(
        "estimate",
        "The network fee changed the deposit amount. Review the updated amount before confirming.",
      );
    return sendConfirmed(
      options,
      options.chainId,
      plan.deposit,
      step,
      "deposit",
      ledger,
      options.onStep,
    );
  });
}
