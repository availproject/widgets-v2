import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { formatUnits } from "viem";
import type { Quote, Token } from "../../api/client";
import { formatUsd } from "../portfolio-usd";

function feeLabel(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) return "–";
  return value > 0 && value < 0.01 ? "<$0.01" : formatUsd(value);
}

export function DetailsTip({
  label,
  children,
  trigger,
}: {
  label: string;
  children: ReactNode;
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const id = useId();
  const close = useCallback(() => {
    setOpen(false);
    setPinned(false);
  }, []);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (root.current && !event.composedPath().includes(root.current)) close();
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open, close]);
  return (
    <span
      className="nx-spend-tip"
      ref={root}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={() => {
        if (!pinned) setOpen(false);
      }}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={close}
        onClick={() => {
          setPinned(!pinned);
          setOpen(!pinned);
        }}
      >
        {trigger ?? (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.3" />
            <path d="M8 7.2V11" stroke="currentColor" strokeLinecap="round" strokeWidth="1.3" />
            <circle cx="8" cy="5.2" r=".8" fill="currentColor" />
          </svg>
        )}
      </button>
      {open && (
        <span role="tooltip" id={id} className="nx-spend-tip-content">
          {children}
        </span>
      )}
    </span>
  );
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
  const shortfall =
    quote && fee !== undefined
      ? quote.input.reduce((sum, input) => sum + Number(input.amountUsd), 0) -
        Number(quote.output.amountUsd) -
        fee
      : undefined;
  const impact = fees?.swapCostUsd === undefined ? shortfall : Number(fees.swapCostUsd);
  return (
    <div className="nx-spend-fees">
      <div className="nx-fee-group">
        Fees (Est){" "}
        {pending ? <span className="nx-spend-shimmer" /> : <strong>{feeLabel(fee)}</strong>}
        <DetailsTip label="Fee breakdown">
          {item("Network fees", feeLabel(fees && Number(fees.depositUsd)))}
          {item("Solver fees", feeLabel(fees && Number(fees.solverUsd)))}
          {item("Protocol fees", feeLabel(fees && Number(fees.protocolUsd)))}
        </DetailsTip>
      </div>
      <div className="nx-fee-group">
        Max Slippage {direct ? <strong>–</strong> : <span className="nx-spend-auto">Auto</span>}
        <DetailsTip label="Slippage details">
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
              {item(
                "Price impact",
                feeLabel(impact === undefined ? undefined : Math.max(0, impact)),
              )}
            </>
          )}
        </DetailsTip>
      </div>
    </div>
  );
}
