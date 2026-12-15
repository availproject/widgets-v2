import { expect, it } from "vitest";
import type { Balance } from "../src/api/types";
import { portfolioUsd } from "../src/flows/portfolio-usd";

const holding = (valueUsd: number | null, actualBalance = "100") =>
  ({ valueUsd, actualBalance }) as Balance;
it("sums verified available values without treating unknown or partial holdings as zero", () => {
  expect(portfolioUsd([holding(90), holding(3.25), holding(null, "0")])).toBe(93.25);
  expect(portfolioUsd([holding(null)])).toBeUndefined();
  expect(portfolioUsd([holding(12)], true)).toBeUndefined();
  expect(portfolioUsd([])).toBe(0);
});
