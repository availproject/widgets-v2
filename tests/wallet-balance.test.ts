import { encodeAbiParameters, parseAbiParameters } from "viem";
import { afterEach, expect, it, vi } from "vitest";
import { BALANCE_FRESH_MS, watchBalanceVisibility } from "../src/flows/balance-visibility";
import { createWalletBalance } from "../src/flows/wallet-balance";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("coalesces wallet reads, reuses token units, and retains a stale balance after a failed refresh", async () => {
  vi.useFakeTimers();
  const account = "0x0000000000000000000000000000000000000001";
  const token = "0x0000000000000000000000000000000000000002";
  let online = true;
  let funds = "0x02";
  const methods: string[] = [];
  const provider = {
    async request({ method, params }: { method: string; params?: readonly unknown[] }) {
      if (!online) throw new Error("Wallet unavailable");
      if (method === "eth_chainId") return "0x1";
      if (method === "eth_accounts") return [account];
      if (method === "eth_getBalance") return "0xa";
      if (method === "eth_call") {
        const [call] = (params ?? []) as { data: string }[];
        const data = call?.data ?? "";
        methods.push(data.slice(0, 10));
        if (data.startsWith("0x70a08231")) return funds;
        if (data === "0x313ce567") return encodeAbiParameters(parseAbiParameters("uint8"), [6]);
        if (data === "0x95d89b41")
          return encodeAbiParameters(parseAbiParameters("string"), ["USDC"]);
      }
      throw new Error("Unexpected RPC");
    },
  };
  const balance = createWalletBalance({ provider, account }, { chainId: 1, token });
  await Promise.all([balance.refresh(), balance.refresh(true)]);
  await balance.refresh();
  expect(methods).toEqual(["0x70a08231", "0x313ce567", "0x95d89b41"]);
  vi.setSystemTime(Date.now() + BALANCE_FRESH_MS);
  online = false;
  await balance.refresh();
  expect(balance.state.getSnapshot()).toMatchObject({ stale: true, asset: { balance: 2n } });
  online = true;
  funds = "0x00";
  await balance.refresh(true);
  expect(balance.state.getSnapshot()).toMatchObject({ stale: false, asset: { balance: 0n } });
  expect(methods.slice(3)).toEqual(["0x70a08231"]);
  balance.invalidate(true);
  expect(balance.state.getSnapshot().asset).toBeUndefined();
});

it("coalesces simultaneous wake events and stops background RPC refreshes while hidden", async () => {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const win = new EventTarget();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", win);
  vi.stubGlobal("navigator", { onLine: true });
  const refresh = vi.fn();
  const stop = watchBalanceVisibility(refresh);
  win.dispatchEvent(new Event("focus"));
  doc.dispatchEvent(new Event("visibilitychange"));
  await Promise.resolve();
  expect(refresh).toHaveBeenCalledTimes(1);
  doc.visibilityState = "hidden";
  doc.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(BALANCE_FRESH_MS * 3);
  expect(refresh).toHaveBeenCalledTimes(1);
  doc.visibilityState = "visible";
  doc.dispatchEvent(new Event("visibilitychange"));
  await Promise.resolve();
  expect(refresh).toHaveBeenCalledTimes(2);
  stop();
  await vi.advanceTimersByTimeAsync(BALANCE_FRESH_MS * 3);
  expect(refresh).toHaveBeenCalledTimes(2);
});
