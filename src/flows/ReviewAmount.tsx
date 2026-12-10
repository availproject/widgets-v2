import { AnimatedAmount } from "../ui/AnimatedAmount";
import { AssetLogo } from "../ui/AssetLogo";
import digits from "../ui/deposit-destination.css?inline";
import { formatUsd } from "./portfolio-usd";
import styles from "./review-amount.css?inline";
import type { ReviewValues } from "./review-values";

export function ReviewAmount({
  output,
  label,
  seconds,
  approximate,
}: {
  output: ReviewValues["output"];
  label: string;
  seconds?: number;
  approximate?: boolean;
}) {
  if (!output) return null;
  const [whole, fraction = ""] = output.amount.split(".");
  const precision = /USD|DAI|EUR/i.test(output.symbol) ? 2 : 6;
  const shown = fraction.slice(0, precision).replace(/0+$/, "");
  const amount = shown ? `${whole}.${shown}` : whole;
  return (
    <div className="nx-destination nx-terminal-amount">
      <style>
        {digits}
        {styles}
      </style>
      <p>{label}</p>
      <div className="nx-terminal-value" title={`${output.amount} ${output.symbol}`}>
        <span>
          {approximate ? "~" : ""}
          <AnimatedAmount
            value={amount === "0" && /[1-9]/.test(output.amount) ? output.amount : amount}
          />
        </span>
        <b>{output.symbol}</b>
      </div>
      {output.value !== undefined && (
        <small>≈ {formatUsd(output.value).replace(/\.00$/, "")}</small>
      )}
      <small>
        on <AssetLogo label={output.chain} url={output.chainLogo} />
        {output.chain}
        {seconds ? ` · Completed in ${seconds}s` : ""}
      </small>
    </div>
  );
}
