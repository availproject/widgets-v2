import type { Chain, IntentClient, Token } from "../api/client";
import { readBalanceWithDeadline } from "../balance-deadline";
import { canonicalToken, sameToken } from "./funding";

interface FundingMetadata {
  token: Token;
  chains: Chain[];
}
interface Flight {
  controller: AbortController;
  promise: Promise<FundingMetadata>;
  users: number;
}

// Public, destination-specific capabilities. Account balances have their own freshness policy.
const freshMs = 5 * 60_000;
const recent = new Map<string, { data: FundingMetadata; expiresAt: number }>();
const pending = new Map<string, Flight>();

function keyFor(client: IntentClient, chainId: string, address: string) {
  return JSON.stringify([client.scopeKey, chainId, canonicalToken(address)]);
}

export function peekFundingMetadata(client: IntentClient, chainId: string, address: string) {
  const entry = recent.get(keyFor(client, chainId, address));
  return entry && Date.now() < entry.expiresAt ? entry.data : undefined;
}

async function read(client: IntentClient, chainId: string, address: string, signal: AbortSignal) {
  const [page, chains] = await Promise.all([
    client.getTokens({ chainId, contract: address, unverified: "true" }, signal),
    client.getChains({ destinationChain: chainId, destinationToken: address }, signal),
  ]);
  const token = page.tokens.find(
    (asset) => asset.chainId === chainId && sameToken(asset.address, address),
  );
  if (!token)
    throw new Error(
      "The configured destination token is unavailable. Ask the app to check its token and network.",
    );
  return { token, chains };
}

export async function loadFundingMetadata(
  client: IntentClient,
  chainId: string,
  tokenAddress: string,
  signal: AbortSignal,
): Promise<FundingMetadata> {
  signal.throwIfAborted();
  const cached = peekFundingMetadata(client, chainId, tokenAddress);
  if (cached) return cached;
  const address = canonicalToken(tokenAddress);
  const key = keyFor(client, chainId, address);
  let flight = pending.get(key);
  if (!flight) {
    const controller = new AbortController();
    const promise = readBalanceWithDeadline(controller, () =>
      read(client, chainId, address, controller.signal),
    )
      .then((data) => {
        controller.signal.throwIfAborted();
        recent.delete(key);
        recent.set(key, { data, expiresAt: Date.now() + freshMs });
        if (recent.size > 32) {
          const oldest = recent.keys().next();
          if (!oldest.done) recent.delete(oldest.value);
        }
        return data;
      })
      .catch((error) => {
        // A failed endpoint can leave its sibling request running.
        controller.abort();
        throw error;
      })
      .finally(() => {
        if (pending.get(key)?.controller === controller) pending.delete(key);
      });
    flight = { controller, promise, users: 0 };
    pending.set(key, flight);
  }
  const shared = flight;
  shared.users++;
  let onAbort!: () => void;
  try {
    return await new Promise<FundingMetadata>((resolve, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener("abort", onAbort, { once: true });
      shared.promise.then(resolve, reject);
    });
  } finally {
    signal.removeEventListener("abort", onAbort);
    if (--shared.users === 0 && pending.get(key) === shared) {
      pending.delete(key);
      shared.controller.abort();
    }
  }
}
