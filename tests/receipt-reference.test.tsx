import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ReceiptReference } from "../src/flows/ReceiptReference";

it("links an intent receipt to the explorer without rendering the full hash as text", () => {
  const intentId = `0x${"Ab".repeat(32)}`;
  const html = renderToStaticMarkup(<ReceiptReference intentId={intentId} />);
  expect(html).toContain(`href="https://nexus-v2.mainnet.avail.so/rff/${intentId.toLowerCase()}"`);
  expect(html).toContain('target="_blank" rel="noopener noreferrer"');
  expect(html).toContain("View intent");
  expect(html).not.toContain(intentId);
  expect(html).not.toContain("Intent ID");
  expect(renderToStaticMarkup(<ReceiptReference intentId="https://invalid.example/" />)).toBe("");
});
