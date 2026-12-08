import { expect, it, vi } from "vitest";
import type { CashQuote, CashRoute, PaymentMethod } from "../src/flows/cash/api";
import { cashCheckoutUrl } from "../src/flows/cash/checkout-window";
import { detectCashCountry, withCashDeadline } from "../src/flows/cash/country";
import { selectCashMethod, selectCashOffer } from "../src/flows/cash/pricing";

it("normalizes the IP country without sending credentials or a referrer", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ country: " in " }));
  vi.stubGlobal("fetch", fetcher);
  try {
    const country = await detectCashCountry(new AbortController().signal);
    expect(country).toBe("IN");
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

it("cancels a pending Cash preload when its widget scope changes", async () => {
  const parent = new AbortController();
  const read = withCashDeadline(
    parent.signal,
    6_000,
    (child) =>
      new Promise((_, reject) => {
        child.addEventListener("abort", () => reject(child.reason), { once: true });
      }),
  );
  const reason = new Error("Deposit destination changed");
  parent.abort(reason);
  await expect(read).rejects.toBe(reason);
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

it("warms the supported regional options and only their default route, without a quote", async () => {
  const { preloadCashCatalog } = await import("../src/flows/cash/catalog");
  const { createIntentClient } = await import("../src/api/client");
  const token = "0x1234567890123456789012345678901234567890";
  const chainId = "EVM_8453";
  const requests: string[] = [];
  const asset = { chainId, token, name: "USD Coin", currencyCode: "USDC", decimals: 6 };
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === "api.country.is") return Response.json({ country: "IN" });
    if (url.pathname.includes("/intent/")) return Response.json({ tokens: [] });
    expect(init?.method).toBe("GET");
    expect(init?.body).toBeUndefined();
    requests.push(url.pathname.split("/").pop() ?? "");
    if (url.pathname.endsWith("/options")) {
      return Response.json({
        countries: [{ countryCode: "IN", name: "India" }],
        selection: url.searchParams.has("countryCode")
          ? { defaultFiat: "INR", fiatCurrencies: ["USD", "INR"], cryptoCurrencies: [asset] }
          : null,
      });
    }
    expect(url.searchParams.get("countryCode")).toBe("IN");
    expect(url.searchParams.get("sourceCurrencyCode")).toBe("INR");
    expect(url.searchParams.get("destinationToken")).toBe(token);
    return Response.json({ routes: [] });
  });
  vi.stubGlobal("fetch", fetcher);
  try {
    const base = "https://cash-fixture.invalid";
    const client = createIntentClient({ baseUrl: base, clientId: "cash-test" });
    const result = await preloadCashCatalog(
      client,
      chainId,
      token,
      base,
      "widget-test",
      new AbortController().signal,
    );
    expect(result.country).toBe("IN");
    expect(result.routes?.value?.routes).toEqual([]);
    expect(requests).toEqual(["options", "options", "routes"]);
  } finally {
    vi.unstubAllGlobals();
  }
});
