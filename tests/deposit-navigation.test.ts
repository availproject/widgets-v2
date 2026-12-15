import { expect, it, vi } from "vitest";
import { createDepositNavigation, fundingPage } from "../src/flows/deposit-navigation";

it.each(["wallet", "cash"] as const)(
  "opens the host popup from the %s funding click and waits for an account",
  async (method) => {
    const navigation = createDepositNavigation("home");
    const { promise, reject } = Promise.withResolvers<void>();
    const open = vi.fn(() => promise);
    const selected = vi.fn();
    const failed = vi.fn();
    const page = (connected: boolean) =>
      fundingPage(navigation.state.getSnapshot().page, connected, true);

    expect(page(false)).toBe("home");
    expect(open).not.toHaveBeenCalled();
    const pending = navigation.choose(method, false, open, selected, failed);
    expect(open).toHaveBeenCalledOnce();
    expect(selected).toHaveBeenCalledWith(method);
    expect(page(false)).toBe("home");
    expect(navigation.state.getSnapshot().opening).toBe(true);
    await navigation.choose(method, false, open, selected, failed);
    expect(open).toHaveBeenCalledOnce();
    navigation.connected();
    reject(new Error("popup settled after a provider arrived"));
    await pending;
    expect(page(true)).toBe(method);
    expect(failed).not.toHaveBeenCalled();
    navigation.navigate();
    expect(page(false)).toBe("home");
    expect(page(true)).toBe("home");
  },
);

it("allows a host that returns immediately to provide the wallet later or retry a different method", async () => {
  const navigation = createDepositNavigation("home");
  const open = vi.fn();
  const selected = vi.fn();
  const failed = vi.fn();
  await navigation.choose("wallet", false, open, selected, failed);
  expect(navigation.state.getSnapshot()).toMatchObject({ page: "wallet", opening: false });
  expect(fundingPage(navigation.state.getSnapshot().page, false, true)).toBe("home");
  navigation.navigate("home", "cash");
  expect(fundingPage(navigation.state.getSnapshot().page, true, true)).toBe("home");
  await navigation.choose("cash", false, open, selected, failed);
  expect(open).toHaveBeenCalledTimes(2);
  navigation.connected();
  expect(fundingPage(navigation.state.getSnapshot().page, true, true)).toBe("cash");
});

it("keeps the chosen radio on cancellation and safely reports a failed retry", async () => {
  const navigation = createDepositNavigation("home");
  const selected = vi.fn();
  const failed = vi.fn();
  const open = vi
    .fn()
    .mockRejectedValueOnce({ code: 4001 })
    .mockImplementationOnce(() => {
      throw new Error("private wallet diagnostic");
    });
  await navigation.choose("cash", false, open, selected, failed);
  expect(navigation.state.getSnapshot()).toEqual({ page: "home", method: "cash", opening: false });
  expect(failed).not.toHaveBeenCalled();
  await navigation.choose("cash", false, open, selected, failed);
  expect(navigation.state.getSnapshot().message).toMatch(/try opening the wallet again/i);
  expect(failed).toHaveBeenCalledWith(navigation.state.getSnapshot().message);
  await navigation.choose("cash", true, open, selected, failed);
  expect(open).toHaveBeenCalledTimes(2);
  expect(navigation.state.getSnapshot()).toEqual({ page: "cash", method: "cash", opening: false });
});

it("keeps direct entry and manual host connection available without opening a popup on mount", async () => {
  const navigation = createDepositNavigation("wallet");
  expect(fundingPage(navigation.state.getSnapshot().page, false)).toBe("home");
  expect(fundingPage(navigation.state.getSnapshot().page, true)).toBe("wallet");
  const failed = vi.fn();
  await navigation.choose("wallet", false, undefined, vi.fn(), failed);
  expect(navigation.state.getSnapshot().message).toMatch(/wallet connection is unavailable/i);
  expect(failed).toHaveBeenCalledWith(navigation.state.getSnapshot().message);
  navigation.connected();
  expect(navigation.state.getSnapshot().message).toBeUndefined();
  expect(fundingPage(navigation.state.getSnapshot().page, true)).toBe("wallet");
  expect(fundingPage("cash", true, false)).toBe("home");
});

it("ignores a popup rejection after its widget has closed", async () => {
  const navigation = createDepositNavigation("home");
  const { promise, reject } = Promise.withResolvers<void>();
  const failed = vi.fn();
  const pending = navigation.choose("wallet", false, () => promise, vi.fn(), failed);
  navigation.invalidate();
  reject(new Error("old request"));
  await pending;
  expect(failed).not.toHaveBeenCalled();
});
