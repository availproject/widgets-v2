import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BalanceFreshness, type BalanceFreshnessStatus } from "../src/ui/BalanceFreshness";

function render(status: BalanceFreshnessStatus) {
  return renderToStaticMarkup(<BalanceFreshness status={status} onRefresh={() => {}} />);
}

it("keeps balance controls steady while stale balances refresh", () => {
  const ready = render({ refreshing: false, stale: false, updatedAt: 1000 });
  expect(render({ refreshing: true, stale: true, updatedAt: 2000 })).toBe(ready);
  expect(ready).toContain('aria-label="Refresh balances"');
  expect(ready).not.toContain("<time");
});

it("shows a refresh error with the manual retry still available", () => {
  const failed = render({ refreshing: false, stale: true, error: "Reconnect to refresh." });
  expect(failed).toContain('role="status">Reconnect to refresh.');
  expect(failed).toContain('aria-label="Refresh balances"');
});
