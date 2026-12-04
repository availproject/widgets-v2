import styles from "./deposit-input.css?inline";

export function DepositAmountInput({
  label,
  value,
  onChange,
  placeholder = "0",
  disabled,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <>
      <style>{styles}</style>
      <label className="nx-deposit-input">
        {label}
        <input
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          inputMode="decimal"
          autoComplete="off"
          placeholder={placeholder}
          disabled={disabled}
        />
      </label>
    </>
  );
}
