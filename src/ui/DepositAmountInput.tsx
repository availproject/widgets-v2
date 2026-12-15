import { type InputHTMLAttributes, useLayoutEffect, useRef, useState } from "react";

function grouped(value: string) {
  const [whole, fraction] = value.split(".");
  if (!/^\d*$/.test(whole) || value.length > 340) return value;
  let result = "";
  for (let i = 0; i < whole.length; i++) {
    if (i && (whole.length - i) % 3 === 0) result += ",";
    result += whole[i];
  }
  return fraction === undefined ? result : `${result}.${fraction}`;
}

interface Props
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "onPaste"> {
  value: string;
  onChange: (value: string) => void;
}

export function DepositAmountInput({ value, onChange, ...attributes }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const digitOffset = useRef<number | undefined>(undefined);
  const [revision, edit] = useState(0);
  const display = grouped(value);
  // biome-ignore lint/correctness/useExhaustiveDependencies: deleting a grouping comma repositions the cursor even when the value is unchanged.
  useLayoutEffect(() => {
    const position = digitOffset.current;
    if (position === undefined || !input.current) return;
    let offset = 0,
      digits = 0;
    while (offset < display.length && digits < position) {
      if (display[offset] !== ",") digits++;
      offset++;
    }
    input.current.setSelectionRange(offset, offset);
    digitOffset.current = undefined;
  }, [display, revision]);
  return (
    <input
      {...attributes}
      type="text"
      ref={input}
      inputMode="decimal"
      autoComplete="off"
      value={display}
      onPaste={(e) => {
        const text = e.clipboardData.getData("text").trim();
        if (text.includes(",") && !/^\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(text)) e.preventDefault();
      }}
      onChange={(e) => {
        const text = e.currentTarget.value;
        const raw = text.replaceAll(",", "");
        if (!/^\d*\.?\d*$/.test(raw)) return;
        const leadingPoint = raw.startsWith(".");
        digitOffset.current =
          text.slice(0, e.currentTarget.selectionStart ?? text.length).replaceAll(",", "").length +
          Number(leadingPoint);
        edit((n) => n + 1);
        onChange(leadingPoint ? `0${raw}` : raw);
      }}
    />
  );
}
