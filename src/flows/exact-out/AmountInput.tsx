import { useId } from "react";

export function AmountInput({
  symbol,
  value,
  onChange,
}: {
  symbol: string;
  value: string;
  onChange(value: string): void;
}) {
  const id = useId();
  return (
    <>
      <label className="nx-output-label" htmlFor={id}>
        Amount to deposit
      </label>
      <div className="nx-output-input">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <strong>{symbol}</strong>
      </div>
    </>
  );
}
