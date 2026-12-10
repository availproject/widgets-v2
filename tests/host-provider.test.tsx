import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { createHostSession, type HostWallet } from "../src/host-wallet";
import { NexusProvider, type NexusProviderConfig, useNexus } from "../src/NexusProvider";

const a = "0x0000000000000000000000000000000000000001";
const b = "0x0000000000000000000000000000000000000002";

function wallet(request: HostWallet["request"]) {
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const provider: HostWallet = {
    request,
    on: (event, listener) => {
      listeners.set(event, listener);
    },
    removeListener: (event, listener) => {
      if (listeners.get(event) === listener) listeners.delete(event);
    },
  };
  return { provider, listeners };
}

afterEach(() => vi.unstubAllGlobals());

it("discards old account reads and listeners across initialization, account changes and disconnect", async () => {
  const session = createHostSession();
  let finish: (accounts: string[]) => void = () => {};
  const previous = wallet(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const current = wallet(vi.fn().mockResolvedValue([b]));
  const pending = session.init(previous.provider);
  const staleEvent = previous.listeners.get("accountsChanged");
  await session.init(current.provider);
  finish([a]);
  await pending;
  staleEvent?.([a]);
  expect(previous.listeners.size).toBe(0);
  expect(session.state.getSnapshot().account).toBe(b);
  current.listeners.get("accountsChanged")?.([a]);
  expect(session.state.getSnapshot().account).toBe(a);
  current.listeners.get("disconnect")?.({});
  expect(session.state.getSnapshot().account).toBeUndefined();
  current.listeners.get("connect")?.({});
  await Promise.resolve();
  expect(session.state.getSnapshot().account).toBe(b);
  session.disconnect();
  expect(current.listeners.size).toBe(0);
  expect(session.state.getSnapshot()).toEqual({});
});

it("never uses a supplied account as signing authority or lets a late prompt revive a disconnected session", async () => {
  let approve: (accounts: string[]) => void = () => {};
  const source = wallet(async ({ method }) =>
    method === "eth_accounts"
      ? []
      : new Promise((resolve) => {
          approve = resolve;
        }),
  );
  const session = createHostSession();
  await expect(session.init(source.provider, a)).rejects.toThrow(/wallet changed/);
  expect(session.state.getSnapshot().account).toBeUndefined();
  await session.init(source.provider);
  const prompt = session.connect();
  source.listeners.get("disconnect")?.({});
  approve([a]);
  await prompt;
  expect(session.state.getSnapshot().account).toBeUndefined();
});

it("keeps a dismissed provider prompt available for retry", async () => {
  const session = createHostSession();
  const source = wallet(
    vi
      .fn()
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce({ code: 4001 })
      .mockResolvedValueOnce([a]),
  );
  await session.init(source.provider);
  await expect(session.connect()).rejects.toMatchObject({ code: 4001 });
  expect(session.state.getSnapshot().error).toBeUndefined();
  await session.connect();
  expect(session.state.getSnapshot().account).toBe(a);
});

it("keeps the configured host identity and privacy choice, and rejects unsupported networks", () => {
  function Identity() {
    const { config } = useNexus();
    return (
      <span>
        {[config.network, config.identity.clientId, config.observability.disableLogging].join("/")}
      </span>
    );
  }
  const render = (config?: NexusProviderConfig) =>
    renderToString(
      <NexusProvider config={config}>
        <Identity />
      </NexusProvider>,
    );
  expect(render()).toContain("mainnet/localhost/false");
  vi.stubGlobal("window", { location: { hostname: "widget.example" } });
  expect(render()).toContain("mainnet/widget.example/false");
  expect(
    render({
      network: "mainnet",
      identity: { clientId: "host-app" },
      observability: { disableLogging: true },
    }),
  ).toContain("mainnet/host-app/true");
  expect(() => render({ network: "testnet" as "mainnet" })).toThrow(/mainnet/);
});
