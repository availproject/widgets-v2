import type { CSSProperties } from "react";
import sprite from "./funding-brands.webp?url&no-inline";

const image = { "--funding-artwork": `url("${sprite}")` } as CSSProperties;

/** Decorative brand artwork from the original deposit funding picker in availproject/widgets. */
export function FundingLogos({ method }: { method: "wallet" | "cash" }) {
  return (
    <span className="nx-funding-logos" data-method={method} style={image} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}
