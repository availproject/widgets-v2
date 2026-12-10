import { expect, it, vi } from "vitest";
import { ApiError } from "../src/api/errors";
import { type CashAsset, type CashSession, createCashClient } from "../src/flows/cash/api";
import { rawCashAmount, settledAmount } from "../src/flows/cash/model";
import { paymentActions } from "../src/flows/cash/operations";
import {
  canDiscardPayment,
  closedPaymentStatus,
  definitiveCreationFailure,
} from "../src/flows/cash/recover";
import type { Payment } from "../src/flows/cash/storage";

const account = "0x1111111111111111111111111111111111111111";
const asset: CashAsset = {
  token: account,
  chainId: "EVM_8453",
  currencyCode: "USDC_BASE",
  name: "USD Coin",
  decimals: 6,
};
const session: CashSession = {
  sessionId: "one",
  provider: "provider",
  state: "SETTLED",
  widgetUrl: null,
  fallbackWidgetUrl: null,
  transaction: {
    walletAddress: account,
    chainId: "8453",
    txHash: null,
    destinationAmount: "1.25",
    destinationCurrencyCode: "USDC_BASE",
  },
};
it("deposits the settled amount for the funded wallet, token and chain", () => {
  expect(settledAmount(session, asset, account)).toBe(1250000n);
  expect(() => settledAmount(session, { ...asset, chainId: "EVM_10" }, account)).toThrow();
  expect(() => settledAmount({ ...session, state: "SETTLING" }, asset, account)).toThrow();
  expect(() => rawCashAmount("1.00000001", 6)).toThrow();
});
it("preserves ambiguous payments for idempotent recovery", () => {
  expect(
    definitiveCreationFailure(
      new ApiError(504, "ONRAMP_SESSION_CREATE_OUTCOME_UNKNOWN", "unknown"),
    ),
  ).toBe(false);
  expect(
    definitiveCreationFailure(new ApiError(400, "ONRAMP_ROUTE_UNAVAILABLE", "unsupported")),
  ).toBe(true);
});

const savedCheckout: Payment = {
  sessionId: "one",
  key: "checkout-key",
  asset,
  body: {
    countryCode: "IN",
    sourceCurrencyCode: "INR",
    sourceAmount: "3000",
    paymentMethodType: "UPI",
    walletAddress: account,
    destination: { chainId: asset.chainId, token: asset.token },
    provider: "provider",
    returnUrl: "https://app.example/onramp/complete",
  },
};
const awaitingCheckout: CashSession = { ...session, state: "AWAITING_USER", transaction: null };

it("allows an unpaid checkout to reset without losing funded or mismatched records", () => {
  expect(canDiscardPayment(savedCheckout, awaitingCheckout)).toBe(true);
  expect(canDiscardPayment(savedCheckout, { ...awaitingCheckout, state: "CANCELLED" })).toBe(true);
  expect(canDiscardPayment(savedCheckout, { ...awaitingCheckout, provider: "other" })).toBe(false);
  expect(canDiscardPayment(savedCheckout)).toBe(false);
  expect(canDiscardPayment(savedCheckout, session)).toBe(false);
  expect(
    canDiscardPayment(
      { ...savedCheckout, fundingHash: "0x01" },
      { ...awaitingCheckout, state: "CANCELLED" },
    ),
  ).toBe(false);
  expect(
    closedPaymentStatus({
      ...awaitingCheckout,
      state: "FAILED",
      meldStatus: " authorization_expired ",
    }),
  ).toBe("expired");
});

it("rechecks the provider and preserves a checkout that started processing", async () => {
  const api = createCashClient("https://example.invalid");
  const clear = vi.fn();
  const setPayment = vi.fn();
  const status = vi
    .spyOn(api, "status")
    .mockResolvedValueOnce({ ...awaitingCheckout, state: "PROCESSING" })
    .mockResolvedValueOnce(awaitingCheckout);
  const actions = paymentActions({
    account,
    api,
    destination: { chainId: 8453, token: account, recipient: account },
    config: {},
    payment: savedCheckout,
    session: awaitingCheckout,
    store: { read: () => savedCheckout, save: vi.fn(), clear },
    persist: vi.fn(),
    setPayment,
    onAction: vi.fn(),
    setStep: vi.fn(),
    setPreview: vi.fn(),
    direct: vi.fn(),
    perform: (_stage, run) => run(new AbortController().signal),
  });

  await expect(actions.discard()).rejects.toThrow(/can no longer be reset/);
  expect(clear).not.toHaveBeenCalled();
  expect(setPayment).not.toHaveBeenCalled();
  await actions.discard();
  expect(status).toHaveBeenCalledTimes(2);
  expect(clear).toHaveBeenCalledTimes(1);
  expect(setPayment).toHaveBeenCalledWith(undefined);
});

it("reuses the identical checkout body and UUID when the initial response is lost", async () => {
  const key = "9d624679-40aa-4497-bf93-91d78c97d051";
  const body = {
    countryCode: "IN",
    sourceCurrencyCode: "INR",
    sourceAmount: "1000",
    paymentMethodType: "UPI",
    walletAddress: account,
    destination: { chainId: asset.chainId, token: asset.token },
    provider: "provider",
    returnUrl: "https://app.example/onramp/complete",
  };
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    calls.push({ url: String(input), init });
    if (calls.length === 1) throw new TypeError("Lost response");
    return Response.json(session);
  });
  vi.stubGlobal("fetch", fetcher);
  try {
    const api = createCashClient("https://service.example/middleware");
    const signal = new AbortController().signal;
    await expect(api.create(body, key, signal)).rejects.toThrow("Lost response");
    await expect(api.create(body, key, signal)).resolves.toMatchObject({
      sessionId: session.sessionId,
    });
    expect(calls[0].url).toBe("https://service.example/middleware/api/v1/onramp/sessions");
    expect(calls[1].init?.body).toBe(calls[0].init?.body);
    for (const call of calls) {
      const headers = new Headers(call.init?.headers);
      expect(headers.get("Idempotency-Key")).toBe(key);
      expect(headers.get("x-nexus-client")).toBe("nexus-widgets");
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

it("checks the host's token-unit limit before creating a cash checkout", async () => {
  const api = createCashClient("https://example.invalid", "nexus-widgets");
  const create = vi.spyOn(api, "create");
  const request = {
    countryCode: "IN",
    sourceAmount: "500",
    sourceCurrencyCode: "INR",
    paymentMethodType: "UPI",
    walletAddress: account,
    destination: { chainId: asset.chainId, token: asset.token },
  };
  const actions = paymentActions({
    account,
    api,
    destination: { chainId: 8453, token: account, recipient: account },
    config: { validation: { minAmount: "5" } },
    store: { read: () => undefined, save: vi.fn(), clear: vi.fn() },
    persist: vi.fn(),
    setPayment: vi.fn(),
    onAction: vi.fn(),
    setStep: vi.fn(),
    setPreview: vi.fn(),
    direct: (amount) => ({
      account,
      provider: { request: async () => [account] },
      recipient: account,
      token: account,
      chainId: 8453,
      amount,
    }),
    perform: (_stage, run) => run(new AbortController().signal),
  });
  const attempt = actions.start(
    { request, asset },
    {
      ...request,
      provider: "fixture",
      destinationAmount: "4",
      destinationCurrencyCode: asset.currencyCode,
      fees: { total: "1" },
    },
  );
  await expect(attempt).rejects.toThrow(/at least 5/);
  expect(create).not.toHaveBeenCalled();
});
