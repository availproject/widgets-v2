import { formatUnits } from "viem";
import type { Quote, Token } from "../../api/client";
import { DetailsTip } from "../../ui/DetailsTip";
import { formatUsd } from "../portfolio-usd";

function feeLabel(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) return "–";
  return value > 0 && value < 0.01 ? "<$0.01" : formatUsd(value);
}

const item = (label: string, value: string) => (
  <span>
    <span>{label}</span>
    <b>{value}</b>
  </span>
);

export function QuoteDetails({
  quote,
  pending,
  token,
  direct,
}: {
  quote?: Quote;
  pending: boolean;
  token: Token;
  direct: boolean;
}) {
  const fees = quote?.fees;
  const fee = fees && Number(fees.depositUsd) + Number(fees.fulfillmentUsd);
  const estimatedFee = feeLabel(fee);
  const shortfall =
    quote && fee !== undefined
      ? quote.input.reduce((sum, input) => sum + Number(input.amountUsd), 0) -
        Number(quote.output.amountUsd) -
        fee
      : undefined;
  const impact = fees?.swapCostUsd === undefined ? shortfall : Number(fees.swapCostUsd);
  return (
    <div className="nx-spend-fees">
      <DetailsTip
        label={`Estimated fees, ${pending ? "loading" : estimatedFee}`}
        showIcon
        trigger={
          <>
            <span>Est. fees</span>
            {pending ? <span className="nx-spend-shimmer" /> : <strong>{estimatedFee}</strong>}
          </>
        }
      >
        {item("Network fees", feeLabel(fees && Number(fees.depositUsd)))}
        {item("Solver fees", feeLabel(fees && Number(fees.solverUsd)))}
        {item("Protocol fees", feeLabel(fees && Number(fees.protocolUsd)))}
      </DetailsTip>
      <DetailsTip
        label={direct ? "Max slippage details" : "Max slippage, Auto"}
        showIcon
        trigger={
          <>
            <span>Max slippage</span>
            {direct ? <strong>–</strong> : <span className="nx-spend-auto">Auto</span>}
          </>
        }
      >
        {direct ? (
          <span>Direct deposits use the selected token on its own chain.</span>
        ) : (
          <>
            {item(
              "Min. received",
              quote
                ? `${formatUnits(BigInt(quote.minAmountOut), token.decimals)} ${token.symbol}`
                : "–",
            )}
            {item("Price impact", feeLabel(impact === undefined ? undefined : Math.max(0, impact)))}
          </>
        )}
      </DetailsTip>
    </div>
  );
}
