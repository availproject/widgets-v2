import { encodeFunctionData, erc20Abi, stringToHex } from "viem";
import type { Quote, SubmitRequest } from "../api/types";
import { type Hex, isNativeToken } from "../evm";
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
    (a) => sourceKey(a.chainId, a.tokenAddress) === sourceKey(item.chainId, item.tokenAddress),
  );
  return {
    kind: "permit",
    id: `permit-${index}`,
    label: `Sign ${asset?.tokenSymbol ?? "token"} spending permission`,
    chainId: String(item.chainId),
  } as const;
}

type Allowance = Quote["allowances"][number];

function permissionError(): never {
  throw new Error(
    "The requested permission does not match the reviewed deposit. Request a new quote.",
  );
}

function approvalData(allowance: Allowance) {
  return encodeFunctionData({
    abi: erc20Abi,
    functionName: "approve",
    args: [address(allowance.spender), BigInt(allowance.required)],
  }).toLowerCase();
}

// The funding API uses bytes32 EVM addresses in RFFs and ordinary addresses in input/allowances.
function evmAddress(value: string) {
  return address(value.replace(/^0x0{24}(?=[\da-f]{40}$)/i, "0x")).toLowerCase();
}
function sourceKey(chain: string | number, token: string) {
  return `${chainNumber(chain)}/${evmAddress(token)}`;
}

function checkSources(quote: Quote, account: string) {
  const signer = quote.rff.parties.find((p) => p.universe === "EVM");
  if (!signer || evmAddress(signer.address) !== account.toLowerCase()) permissionError();
  const inputs = new Map(quote.input.map((s) => [sourceKey(s.chainId, s.tokenAddress), s]));
  if (inputs.size !== quote.input.length || inputs.size !== quote.rff.sources.length)
    permissionError();
  const sources = quote.rff.sources.map((s) => {
    const key = sourceKey(s.chain_id, s.contract_address);
    const input = inputs.get(key);
    if (
      !input ||
      s.universe !== "EVM" ||
      s.value !== input.amount ||
      s.fee !== input.depositFee ||
      BigInt(input.amount) <= 0n ||
      BigInt(input.depositFee) < 0n ||
      BigInt(input.totalRequired) !== BigInt(input.amount) + BigInt(input.depositFee)
    )
      permissionError();
    inputs.delete(key);
    return input;
  });
  const tokens = new Map(
    sources
      .filter((s) => !isNativeToken(s.tokenAddress))
      .map((s) => [sourceKey(s.chainId, s.tokenAddress), s]),
  );
  for (const allowance of quote.allowances) {
    const key = sourceKey(allowance.chainId, allowance.tokenAddress);
    const amount = tokens.get(key)?.totalRequired;
    if (
      allowance.universe !== "EVM" ||
      !amount ||
      amount !== allowance.required ||
      address(allowance.owner).toLowerCase() !== account.toLowerCase()
    )
      permissionError();
    tokens.delete(key);
    const deficit = BigInt(amount) - BigInt(allowance.current);
    if (BigInt(allowance.deficit) !== (deficit > 0n ? deficit : 0n)) permissionError();
    if (deficit <= 0n || allowance.authorizationType === "permit") continue;
    const tx = allowance.approval;
    if (
      allowance.authorizationType !== "approve" ||
      tx?.type !== "erc20_approve" ||
      address(tx.to).toLowerCase() !== allowance.tokenAddress.toLowerCase() ||
      tx.value !== "0" ||
      hex(tx.data).toLowerCase() !== approvalData(allowance)
    )
      permissionError();
  }
  if (tokens.size) permissionError();
  const native = new Set(
    sources.flatMap((s, index) => (isNativeToken(s.tokenAddress) ? [index] : [])),
  );
  for (const tx of quote.nativeTransactions) {
    const i = Number(tx.sourceIndex);
    if (
      !native.delete(i) ||
      chainNumber(tx.chainId) !== chainNumber(sources[i].chainId) ||
      tx.value !== sources[i].amount
    )
      permissionError();
  }
  if (native.size) permissionError();
}

function fields(list: string) {
  return list.split(" ").map((field) => {
    const [name, type] = field.split(":");
    return { name, type };
  });
}
const permitFields = fields(
  "owner:address spender:address value:uint256 nonce:uint256 deadline:uint256",
);
const metaFields = fields("nonce:uint256 from:address functionSignature:bytes");

function matchesAllowance(item: Permit, allowance: Allowance, account: string) {
  const { domain, message, primaryType, types } = item.data;
  const permit = primaryType === "Permit";
  const fields = permit ? permitFields : metaFields;
  const schema = types[primaryType];
  if (
    (!permit && primaryType !== "MetaTransaction") ||
    Object.keys(types).length !== 1 ||
    !Array.isArray(schema) ||
    schema.length !== fields.length ||
    Object.keys(message).length !== fields.length ||
    !fields.every(
      ({ name, type }, i) =>
        schema[i]?.name === name &&
        schema[i]?.type === type &&
        Object.keys(schema[i]).length === 2 &&
        typeof message[name] === "string" &&
        (type !== "uint256" ||
          (/^[0-9]{1,78}$/.test(message[name]) && BigInt(message[name]) < 1n << 256n)),
    )
  )
    return false;
  if (
    Object.keys(domain).length !== 4 ||
    typeof domain.name !== "string" ||
    typeof domain.version !== "string" ||
    address(domain.verifyingContract).toLowerCase() !== address(item.tokenAddress).toLowerCase()
  )
    return false;
  return permit
    ? domain.chainId !== undefined &&
        chainNumber(domain.chainId) === chainNumber(item.chainId) &&
        address(message.owner).toLowerCase() === account.toLowerCase() &&
        address(message.spender).toLowerCase() === address(allowance.spender).toLowerCase() &&
        BigInt(message.value) === BigInt(allowance.required)
    : domain.salt !== undefined &&
        /^0x[0-9a-f]{64}$/i.test(domain.salt) &&
        BigInt(domain.salt) === chainNumber(item.chainId) &&
        address(message.from).toLowerCase() === account.toLowerCase() &&
        hex(message.functionSignature).toLowerCase() === approvalData(allowance);
}

/** Check the entire prompt list before asking the wallet for any approval or signature. */
export function checkSignaturePlan(quote: Quote, account: string) {
  const [intent, ...permits] = quote.submitRequirements.requiredSignatures;
  const hash = hex(quote.rffHash).toLowerCase();
  const prefix = "Sign this intent to proceed \n";
  if (
    intent?.kind !== "intent" ||
    intent.universe !== "EVM" ||
    intent.signingScheme !== "personal_sign" ||
    hash.length !== 66 ||
    intent.data.messagePrefix !== prefix ||
    hash !== quote.quoteId.toLowerCase() ||
    hash !== intent.data.hash.toLowerCase() ||
    hex(intent.data.message).toLowerCase() !== stringToHex(prefix + hash)
  ) {
    throw new Error("The intent signature does not match this quote. Request a new quote.");
  }
  checkSources(quote, account);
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
        sourceKey(entry.chainId, entry.tokenAddress) === sourceKey(item.chainId, item.tokenAddress),
    );
    if (i < 0 || !matchesAllowance(item, allowances[i], account)) permissionError();
    allowances.splice(i, 1);
  }
  if (allowances.length) permissionError();
}

function typedPayload(item: Permit) {
  const domainFields = fields(
    item.data.primaryType === "Permit"
      ? "name:string version:string chainId:uint256 verifyingContract:address"
      : "name:string version:string verifyingContract:address salt:bytes32",
  );
  return JSON.stringify({
    ...item.data,
    types: { ...item.data.types, EIP712Domain: domainFields },
  });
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
