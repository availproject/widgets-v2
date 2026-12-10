import { encodeFunctionData, erc20Abi } from "viem";
import type { IntentClient, Quote, QuoteRequest } from "../api/client";
import { assertDepositAmount } from "../compat/deposit-amount";
import { assertDepositDecimals } from "../compat/deposit-units";
import type { ResolvedWidgetConfig } from "../config";
import { type Address, isNativeToken } from "../evm";
import { callApproval } from "../execution/direct";
import { sameToken } from "./funding";

// The API accepts literal destination calldata and does not echo its decoded beneficiary.
// Keep the app-approved target and beneficiary with the exact reviewed quote.
const reviewedContracts = new WeakMap<
  Quote,
  { contract: Address; beneficiary: Address; amount: string }
>();
export function reviewedContract(quote: Quote) {
  return reviewedContracts.get(quote);
}
export function depositAmount(quote: Quote): string {
  return (
    reviewedContract(quote)?.amount ??
    (quote.tradeType === "exactInput" ? quote.minAmountOut : quote.output.amount)
  );
}

function relayMinimum(quote: Quote) {
  if (quote.provider !== "relay" || !quote.supportsDestinationCalls || quote.input.length !== 1)
    throw new Error("The route must support destination calls and use a single Relay source.");
  // The single-source Relay order binds the amount to sign in the RFF destination.
  const [credit] = quote.rff.destinations ?? [];
  if (
    quote.rff.destinations?.length !== 1 ||
    credit.contract_address.slice(2).toLowerCase() !==
      quote.output.tokenAddress.slice(2).toLowerCase().padStart(64, "0") ||
    !/^[0-9]+$/.test(quote.minAmountOut) ||
    credit.value !== quote.minAmountOut ||
    BigInt(credit.value) <= 0n
  )
    throw new Error(
      "The route did not guarantee a positive amount of the configured destination token.",
    );
  return BigInt(credit.value);
}
function validateOutput(quote: Quote, request: QuoteRequest) {
  if (
    quote.tradeType !== request.tradeType ||
    quote.output.chainId !== request.output.chainId ||
    !sameToken(quote.output.tokenAddress, request.output.token)
  )
    throw new Error("The service returned a different destination or route. Request a new quote.");
  const encoded = (value: string) => value.slice(2).toLowerCase().padStart(64, "0");
  if (
    quote.rff.recipient_address.slice(2).toLowerCase() !==
      encoded(request.recipient ?? request.sender) ||
    BigInt(quote.rff.destination_chain_id) !== BigInt(request.output.chainId.slice(4)) ||
    !quote.rff.parties.some(
      (p) => p.universe === "EVM" && p.address.slice(2).toLowerCase() === encoded(request.sender),
    ) ||
    (request.tradeType === "exactOutput" && quote.output.amount !== request.output.amount)
  )
    throw new Error(
      "The quoted recipient, sender or output does not match this deposit. Request a new quote.",
    );
  return quote;
}
export async function requestDepositQuote(
  client: IntentClient,
  request: QuoteRequest,
  config: ResolvedWidgetConfig,
  account: Address,
  signal?: AbortSignal,
  tokenDecimals?: number,
): Promise<Quote> {
  const dest = config.destination;
  if (
    !dest ||
    dest.chainId !== Number(request.output.chainId.replace("EVM_", "")) ||
    !sameToken(dest.token, request.output.token)
  )
    throw new Error("The app's deposit destination changed. Start a new review.");
  const body = { ...request, sender: account, recipient: dest.recipient };
  const decimals = tokenDecimals ?? config.destinationToken?.decimals;
  if (tokenDecimals !== undefined)
    assertDepositDecimals(tokenDecimals, config.destinationToken?.decimals);
  const checkAmount = (amount: bigint) => {
    if (!config.validation) return;
    if (decimals === undefined)
      throw new Error("Verify the destination token precision before applying deposit limits.");
    assertDepositAmount(amount, decimals, config.validation);
  };
  if (body.tradeType === "exactOutput") checkAmount(BigInt(body.output.amount ?? "0"));
  if (!dest.call) {
    const quote = validateOutput(await client.quote(body, signal), body);
    if (body.tradeType === "exactInput") checkAmount(BigInt(quote.minAmountOut));
    return quote;
  }
  if (!dest.creditsBeneficiary)
    throw new Error(
      "This contract must explicitly credit the connected wallet. Deposit directly on the destination network.",
    );
  if (isNativeToken(dest.token))
    throw new Error("Direct deposits are required for this native destination asset.");
  const relay: QuoteRequest = { ...body, preferredProviders: ["relay"] };
  let amount: bigint;
  if (request.tradeType === "exactInput") {
    const preview = validateOutput(await client.quote(relay, signal), relay);
    amount = relayMinimum(preview);
  } else amount = BigInt(request.output.amount ?? "0");
  if (amount <= 0n) throw new Error("The service could not guarantee a positive deposit amount.");
  // Destination execution can reduce the discovery quote's floor. Rebuild both calls
  // against an observed call-bearing floor; bound requests while the price is moving.
  for (let attempt = 0; attempt < 3; attempt++) {
    signal?.throwIfAborted();
    const call = dest.call(amount, account);
    if (!call.data || call.data === "0x" || (call.value ?? 0n) !== 0n)
      throw new Error("A routed deposit requires a contract call without a native token payment.");
    const requested = callApproval(call, amount);
    // Relay estimates destination gas. Its API does not accept a gas limit or prove native funding.
    const calls = [{ to: call.to, data: call.data, value: "0" }];
    if (requested) {
      calls.unshift({
        to: dest.token,
        data: encodeFunctionData({
          abi: erc20Abi,
          functionName: "approve",
          args: [requested.spender, requested.amount],
        }),
        value: "0",
      });
    }
    const signed = validateOutput(
      await client.quote(
        {
          ...relay,
          destinationCalls: calls,
        },
        signal,
      ),
      relay,
    );
    signal?.throwIfAborted();
    const minimum = relayMinimum(signed);
    if (minimum >= amount) {
      checkAmount(amount);
      reviewedContracts.set(signed, {
        contract: call.to,
        beneficiary: account,
        amount: amount.toString(),
      });
      return signed;
    }
    if (request.tradeType === "exactOutput")
      throw new Error(
        "The route cannot guarantee your requested deposit amount. Choose another source or amount.",
      );
    amount = minimum;
  }
  throw new Error(
    "The route's guaranteed amount kept falling. Request a new quote or choose another funding source.",
  );
}
