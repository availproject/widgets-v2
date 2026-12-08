import { type Address, decodeFunctionData, encodeFunctionData, erc20Abi, parseAbi } from "viem";
import { expect, it, vi } from "vitest";
import type { IntentClient, Quote, QuoteRequest } from "../src/api/client";
import { depositAmount, requestDepositQuote, reviewedContract } from "../src/flows/quote";

const user: Address = "0x1111111111111111111111111111111111111111";
const token: Address = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const pool: Address = "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5";
const supply = parseAbi([
  "function supply(address asset, uint256 amount, address beneficiary, uint16 referral)",
]);
const body: QuoteRequest = {
  sender: user,
  recipient: user,
  tradeType: "exactInput",
  input: [
    { chainId: "EVM_10", token: "0x0b2c639c533813f4aa9d7837caf62653d097ff85", amount: "4000867" },
  ],
  output: { chainId: "EVM_8453", token },
};
function result(minimum: string, tradeType = body.tradeType) {
  return {
    provider: "relay",
    tradeType,
    supportsDestinationCalls: true,
    isExecutable: true,
    input: [
      {
        chainId: "EVM_10",
        tokenAddress: body.input?.[0].token,
        amount: "4000418",
        depositFee: "449",
        totalRequired: "4000867",
      },
    ],
    output: { chainId: "EVM_8453", tokenAddress: token, amount: "3970463" },
    minAmountOut: minimum,
    rff: {
      destination_chain_id: "0x2105",
      recipient_address: `0x${user.slice(2).padStart(64, "0")}`,
      parties: [{ universe: "EVM", address: `0x${user.slice(2).padStart(64, "0")}` }],
      destinations: [{ contract_address: `0x${token.slice(2).padStart(64, "0")}`, value: minimum }],
    },
  } as Quote;
}
const destination = {
  chainId: 8453,
  token,
  recipient: user,
  creditsBeneficiary: true,
  call: (amount: bigint, beneficiary: Address) => ({
    to: pool,
    data: encodeFunctionData({
      abi: supply,
      functionName: "supply",
      args: [token, amount, beneficiary, 0],
    }),
  }),
};
const exactOut: QuoteRequest = {
  ...body,
  tradeType: "exactOutput",
  input: undefined,
  output: { ...body.output, amount: "3970463" },
};

function run(responses: Quote[], request = body, signal?: AbortSignal) {
  let i = 0;
  const quote = vi.fn(async (_req: QuoteRequest) => {
    if (!responses[i]) throw new Error("Unexpected quote request");
    return responses[i++];
  });
  const pending = requestDepositQuote(
    { quote } as unknown as IntentClient,
    request,
    { destination },
    user,
    signal,
  );
  return { pending, quote };
}

it.each(["3851349", "3851400"])(
  "rebuilds the approval and supply for the observed minimum, accepting final coverage %s",
  async (covered) => {
    const last = result(covered);
    const { pending, quote } = run([result("3859695"), result("3851349"), last]);
    expect(await pending).toBe(last);
    expect(quote).toHaveBeenCalledTimes(3);
    expect(quote.mock.calls[0][0].destinationCalls).toBeUndefined();
    for (const [i, amount] of [3859695n, 3851349n].entries()) {
      const [approval, call] = quote.mock.calls[i + 1][0].destinationCalls ?? [];
      expect(approval.to).toBe(token);
      expect(
        decodeFunctionData({ abi: erc20Abi, data: approval.data as `0x${string}` }).args,
      ).toEqual([pool, amount]);
      expect(call.to).toBe(pool);
      expect(decodeFunctionData({ abi: supply, data: call.data as `0x${string}` }).args).toEqual([
        token,
        amount,
        user,
        0,
      ]);
    }
    expect(depositAmount(last)).toBe("3851349");
    expect(reviewedContract(last)).toEqual({
      contract: pool,
      beneficiary: user,
      amount: "3851349",
    });
  },
);

it("stops after two reprices when the call-bearing minimum continues to fall", async () => {
  const replies = ["3859695", "3851349", "3851000", "3850500"].map((value) => result(value));
  const { pending, quote } = run(replies);
  await expect(pending).rejects.toThrow(/kept falling/);
  expect(quote).toHaveBeenCalledTimes(4);
  for (const reply of replies) expect(reviewedContract(reply)).toBeUndefined();
});

it("keeps exact output fixed and uses a single call-bearing request", async () => {
  const valid = result("3970463", "exactOutput");
  const { pending, quote } = run([valid], exactOut);
  expect(await pending).toBe(valid);
  expect(quote.mock.calls[0][0].destinationCalls).toHaveLength(2);
  expect(quote.mock.calls[0][0].sources).toBeUndefined();
  expect(depositAmount(valid)).toBe("3970463");
  const short = run([result("3970462", "exactOutput")], exactOut);
  await expect(short.pending).rejects.toThrow(/requested deposit amount/);
  expect(short.quote).toHaveBeenCalledTimes(1);
});

it("rejects a multi-source contract and an unbound guarantee", async () => {
  const multi = result("3859695");
  multi.input.push(multi.input[0]);
  await expect(run([multi]).pending).rejects.toThrow(/single Relay source/);
  const changed = result("3859695");
  changed.rff.destinations[0].value = "3851349";
  await expect(run([result("3859695"), changed]).pending).rejects.toThrow(/guarantee/);
});

it.each(["exactInput", "exactOutput"] as const)(
  "prepares a backend-approved Arbitrum USDT route to Aave in %s",
  async (tradeType) => {
    const source = {
      chainId: "EVM_42161",
      token: "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9",
    };
    const request =
      tradeType === "exactInput"
        ? { ...body, input: [{ ...source, amount: "3000862" }] }
        : { ...exactOut, sources: [{ chainId: source.chainId, tokens: [source.token] }] };
    const minimum = tradeType === "exactInput" ? "2874907" : "3970463";
    const reply = result(minimum, tradeType);
    Object.assign(reply.input[0], {
      chainId: source.chainId,
      tokenAddress: source.token,
      tokenSymbol: "USDT",
      ...(tradeType === "exactInput" && {
        amount: "2992224",
        depositFee: "8638",
        totalRequired: "3000862",
      }),
    });
    const responses = tradeType === "exactInput" ? [reply, reply] : [reply];
    const { pending, quote } = run(responses, request);

    await expect(pending).resolves.toBe(reply);
    expect(quote).toHaveBeenCalledTimes(responses.length);
    const calls = quote.mock.lastCall?.[0];
    expect(calls).toMatchObject(request);
    expect(calls?.destinationCalls).toHaveLength(2);
    expect(reviewedContract(reply)).toEqual({ contract: pool, beneficiary: user, amount: minimum });
    expect(depositAmount(reply)).toBe(minimum);
  },
);

it("does not send calls for a superseded quote, even when the transport ignores abort", async () => {
  const controller = new AbortController();
  const { pending, quote } = run([result("3859695")], body, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(quote).toHaveBeenCalledTimes(1);
});
