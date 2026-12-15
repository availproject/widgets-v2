import { decodeFunctionResult, encodeFunctionData, erc20Abi } from "viem";
import type { Destination } from "../config";
import { isNativeToken } from "./direct";
import { chainNumber, hex, verifyWallet, type WalletContext } from "./wallet";

export interface AssetUnit {
  symbol: string;
  decimals: number;
}
export interface WalletAsset extends AssetUnit {
  balance: bigint;
  gasBalance: bigint;
}

/** Passive discovery on the currently connected network. Never switch chains or request access. */
export async function readWalletAsset(
  wallet: WalletContext,
  destination: Pick<Destination, "chainId" | "token" | "nativeCurrency">,
  knownUnit?: AssetUnit,
): Promise<WalletAsset | undefined> {
  const read = (method: string, params: readonly unknown[] = []) => {
    wallet.signal?.throwIfAborted();
    return wallet.provider.request({ method, params });
  };
  if (BigInt(String(await read("eth_chainId"))) !== chainNumber(destination.chainId)) return;
  await verifyWallet(wallet);
  const native = isNativeToken(destination.token);
  const call = async (data: string) =>
    hex(await read("eth_call", [{ to: destination.token, data }, "latest"]));
  const gasBalance = BigInt(String(await read("eth_getBalance", [wallet.account, "latest"])));
  const balance = native
    ? gasBalance
    : BigInt(
        await call(
          encodeFunctionData({
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [wallet.account],
          }),
        ),
      );
  if (balance === 0n && !knownUnit) return;
  let unit = knownUnit ??
    destination.nativeCurrency ?? { decimals: 0, symbol: "native base units" };
  if (!native && !knownUnit) {
    const [precision, name] = await Promise.all([
      call(encodeFunctionData({ abi: erc20Abi, functionName: "decimals" })),
      call(encodeFunctionData({ abi: erc20Abi, functionName: "symbol" })),
    ]);
    unit = {
      decimals: decodeFunctionResult({ abi: erc20Abi, functionName: "decimals", data: precision }),
      symbol: decodeFunctionResult({ abi: erc20Abi, functionName: "symbol", data: name }),
    };
  }
  if (
    !Number.isInteger(unit.decimals) ||
    unit.decimals < 0 ||
    unit.decimals > 255 ||
    !unit.symbol.trim()
  ) {
    throw new Error("The wallet could not identify the destination token's units.");
  }
  await verifyWallet(wallet, destination.chainId);
  return { ...unit, balance, gasBalance };
}
