import { encodeFunctionData, erc20Abi, getTypesForEIP712Domain, stringToHex } from "viem";
import type { Quote, SubmitRequest } from "../api/types";
import type { Hex } from "../evm";
import {
  address,
  chainNumber,
  hex,
  type StepListener,
  selectChain,
  verifyWallet,
  type WalletContext,
} from "./wallet";

type Requirement = Quote["submitRequirements"]["requiredSignatures"][number];
type Permit = Extract<Requirement, { kind: "sourceApproval" }>;
type Signature = SubmitRequest["signatures"][number];

export function signatureStep(item: Requirement, index: number, quote: Quote) {
  if (item.kind === "intent")
    return { kind: "intent", id: "intent", label: "Sign deposit intent" } as const;
  const asset = quote.input.find(
    (a) =>
      a.chainId === `EVM_${chainNumber(item.chainId)}` &&
      a.tokenAddress.toLowerCase() === item.tokenAddress.toLowerCase(),
  );
  return {
    kind: "permit",
    id: `permit-${index}`,
    label: `Sign ${asset?.tokenSymbol ?? "token"} spending permission`,
    chainId: String(item.chainId),
  } as const;
}

function matchesAllowance(item: Permit, allowance: Quote["allowances"][number], account: string) {
  const { domain, message, primaryType } = item.data;
  const owner = account.toLowerCase();
  const token = address(item.tokenAddress).toLowerCase();
  if (
    address(allowance.owner).toLowerCase() !== owner ||
    address(domain.verifyingContract).toLowerCase() !== token
  )
    return false;
  if (primaryType === "Permit")
    return (
      domain.chainId !== undefined &&
      chainNumber(domain.chainId) === chainNumber(item.chainId) &&
      address(message.owner).toLowerCase() === owner &&
      address(message.spender).toLowerCase() === address(allowance.spender).toLowerCase() &&
      BigInt(message.value) === BigInt(allowance.required)
    );
  return (
    primaryType === "MetaTransaction" &&
    domain.salt !== undefined &&
    BigInt(hex(domain.salt)) === chainNumber(item.chainId) &&
    address(message.from).toLowerCase() === owner &&
    hex(message.functionSignature).toLowerCase() ===
      encodeFunctionData({
        abi: erc20Abi,
        functionName: "approve",
        args: [address(allowance.spender), BigInt(allowance.required)],
      }).toLowerCase()
  );
}

/** Check the entire prompt list before asking the wallet for any approval or signature. */
export function checkSignaturePlan(quote: Quote, account: string) {
  const [intent, ...permits] = quote.submitRequirements.requiredSignatures;
  const hash = hex(quote.rffHash).toLowerCase();
  if (
    intent?.kind !== "intent" ||
    intent.universe !== "EVM" ||
    intent.signingScheme !== "personal_sign" ||
    hash !== quote.quoteId.toLowerCase() ||
    hash !== intent.data.hash.toLowerCase() ||
    hex(intent.data.message).toLowerCase() !== stringToHex(intent.data.messagePrefix + hash)
  ) {
    throw new Error("The intent signature does not match this quote. Request a new quote.");
  }
  const allowances = quote.allowances.filter(
    (entry) => entry.authorizationType === "permit" && BigInt(entry.deficit) > 0n,
  );
  for (const item of permits) {
    if (
      item.kind !== "sourceApproval" ||
      item.universe !== "EVM" ||
      item.signingScheme !== "eip712"
    )
      throw new Error("This quote requests an unsupported signature.");
    const i = allowances.findIndex(
      (entry) =>
        chainNumber(entry.chainId) === chainNumber(item.chainId) &&
        entry.tokenAddress.toLowerCase() === item.tokenAddress.toLowerCase(),
    );
    if (i < 0 || !matchesAllowance(item, allowances[i], account))
      throw new Error(
        "The requested token permission does not match the quoted allowance. Request a new quote.",
      );
    allowances.splice(i, 1);
  }
  if (allowances.length)
    throw new Error("A required source token permission is missing from this quote.");
}

function typedPayload(item: Permit) {
  const { domain } = item.data;
  const fields = getTypesForEIP712Domain({
    domain: {
      ...domain,
      verifyingContract: address(domain.verifyingContract),
      chainId: domain.chainId === undefined ? undefined : chainNumber(domain.chainId),
      salt: domain.salt ? hex(domain.salt) : undefined,
    },
  });
  return JSON.stringify({ ...item.data, types: { ...item.data.types, EIP712Domain: fields } });
}

export function assertLive(quote: Quote) {
  if (BigInt(quote.expiry) * 1000n <= BigInt(Date.now())) {
    throw new Error("This quote expired. Review a new quote before signing.");
  }
}

export async function signRequirements(
  ctx: WalletContext & { quote: Quote; onStep?: StepListener; signed?: WeakMap<object, Hex> },
) {
  const { quote, account, provider, onStep } = ctx;
  const signatures: Signature[] = [];
  for (const [index, item] of quote.submitRequirements.requiredSignatures.entries()) {
    const step = signatureStep(item, index, quote);
    let signature = ctx.signed?.get(item);
    if (!signature) {
      assertLive(quote);
      onStep?.({ ...step, state: "waiting" });
      if (item.kind === "sourceApproval") await selectChain(ctx, item.chainId);
      else await verifyWallet(ctx);
      assertLive(quote);
      signature = hex(
        await provider.request(
          item.kind === "intent"
            ? { method: "personal_sign", params: [item.data.message, account] }
            : { method: "eth_signTypedData_v4", params: [account, typedPayload(item)] },
        ),
      );
      await verifyWallet(ctx, item.kind === "sourceApproval" ? item.chainId : undefined);
      assertLive(quote);
      ctx.signed?.set(item, signature);
    }
    signatures.push({
      kind: item.kind,
      universe: item.universe,
      signingScheme: item.signingScheme,
      ...(item.kind === "sourceApproval"
        ? { chainId: item.chainId, tokenAddress: item.tokenAddress }
        : {}),
      signature,
    });
    onStep?.({ ...step, state: "complete" });
  }
  return { signatures, intentSignature: hex(signatures[0].signature) };
}
