import type { Address } from "viem";
import { expect, it, vi } from "vitest";
import type { IntentClient, Quote, QuoteRequest } from "../src/api/client";
import { requestDepositQuote } from "../src/flows/quote";

const user: Address = "0x1111111111111111111111111111111111111111";
const token: Address = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const arb = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831";
const body: QuoteRequest = {
  sender: user,
  recipient: user,
  tradeType: "exactInput",
  input: [{ chainId: "EVM_42161", token: arb, amount: "1000" }],
  output: { chainId: "EVM_8453", token },
};
const result = {
  provider: "relay",
  tradeType: "exactInput",
  supportsDestinationCalls: true,
  input: [{ chainId: "EVM_42161", tokenAddress: arb }],
  output: { chainId: "EVM_8453", tokenAddress: token, amount: "995" },
  minAmountOut: "990",
  rff: {
    destination_chain_id: "0x2105",
    recipient_address: "0x" + user.slice(2).padStart(64, "0"),
    parties: [{ universe: "EVM", address: "0x" + user.slice(2).padStart(64, "0") }],
  },
} as Quote;
const destination = {
  chainId: 8453,
  token,
  recipient: user,
  creditsBeneficiary: true,
  call: vi.fn((_amount: bigint, _account: Address) => ({ to: user, data: "0x1234" as const })),
};
it("encodes the minimum from the first quote and rejects a changed final guarantee", async () => {
  const quote = vi
    .fn()
    .mockResolvedValueOnce(result)
    .mockResolvedValueOnce({ ...result, minAmountOut: "989" });
  await expect(
    requestDepositQuote({ quote } as unknown as IntentClient, body, { destination }, user),
  ).rejects.toThrow(/guaranteed amount changed/);
  expect(destination.call).toHaveBeenCalledWith(990n, user);
  expect(quote.mock.calls[1][0].destinationCalls).toHaveLength(2);
});
it("rejects a multi-source contract deposit before requesting any wallet action", async () => {
  const quote = vi.fn().mockResolvedValue({ ...result, input: [...result.input, ...result.input] });
  await expect(
    requestDepositQuote({ quote } as unknown as IntentClient, body, { destination }, user),
  ).rejects.toThrow(/one supported source/);
  expect(quote).toHaveBeenCalledTimes(1);
});
