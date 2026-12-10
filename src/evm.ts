import { zeroAddress } from "viem";

export type Hex = `0x${string}`;
export type Address = Hex;

export function isNativeToken(token: string) {
  return (
    token === zeroAddress || token.toLowerCase() === "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
  );
}
