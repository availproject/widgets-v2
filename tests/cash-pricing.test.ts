import { expect, it, vi } from "vitest";
import type { CashQuote, CashRoute, PaymentMethod } from "../src/flows/cash/api";
import { cashCheckoutUrl } from "../src/flows/cash/checkout-window";
import { detectCashCountry } from "../src/flows/cash/country";
import { defaultCountry, selectCashMethod, selectCashOffer } from "../src/flows/cash/pricing";

it("defaults only to a supported IP country and preserves a manual selection", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ country: " in " }));
  vi.stubGlobal("fetch", fetcher);
  try {
    const country = await detectCashCountry(new AbortController().signal);
    const supported = [{ countryCode: "IN" }, { countryCode: "US" }];
    expect(defaultCountry("", country, supported)).toBe("IN");
    expect(defaultCountry("", country, [{ countryCode: "US" }])).toBe("");
    expect(defaultCountry("US", country, supported)).toBe("US");
    expect(fetcher).toHaveBeenCalledWith(
      "https://api.country.is/",
      expect.objectContaining({
        credentials: "omit",
        referrerPolicy: "no-referrer",
      }),
    );
  } finally {
    vi.unstubAllGlobals();
  }
});

it("falls back to manual selection on failed or aborted IP detection", async () => {
  const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetcher);
  try {
    expect(await detectCashCountry(new AbortController().signal)).toBe("");
    expect(await detectCashCountry(AbortSignal.abort())).toBe("");
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("uses the selected partner's own limits and never silently substitutes another quote", () => {
  const method = (id: string, min: string): PaymentMethod => ({
    method: id,
    name: id,
    limits: { currencyCode: "INR", min, max: "10000" },
  });
  const routes: CashRoute[] = [
    { provider: "A", paymentMethods: [method("UPI", "100")] },
    { provider: "B", paymentMethods: [method("UPI", "500"), method("CARD", "1000")] },
    { provider: "C", paymentMethods: [method("CARD", "2500")] },
  ];
  expect(selectCashMethod(routes, "B", "UPI").selected?.limits.min).toBe("500");
  expect(selectCashMethod(routes, "C", "UPI").selected?.method).toBe("CARD");
  expect(selectCashMethod(routes, "", "").selected?.limits.min).toBe("100");
  const quote = {
    provider: "A",
    sourceAmount: "600",
    sourceCurrencyCode: "INR",
    destinationAmount: "6",
    destinationCurrencyCode: "USDC_BASE",
    paymentMethodType: "UPI",
    destination: { chainId: "EVM_8453", token: "0x0" },
    fees: { total: "1" },
  } satisfies CashQuote;
  expect(selectCashOffer([quote], "", "UPI")).toBe(quote);
  expect(selectCashOffer([quote], "B", "UPI")).toBeUndefined();
  expect(selectCashOffer([quote], "A", "CARD")).toBeUndefined();
});

it("opens a valid checkout fallback when the provider link is unsafe", () => {
  expect(
    cashCheckoutUrl({
      provider: "test",
      state: "AWAITING_USER",
      sessionId: "test",
      transaction: null,
      widgetUrl: "https://name:secret@checkout.example/",
      fallbackWidgetUrl: "https://checkout.example/secure",
    }),
  ).toBe("https://checkout.example/secure");
});
