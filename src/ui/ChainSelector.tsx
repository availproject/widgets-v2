import { useEffect, useId, useRef, useState } from "react";
import { AssetLogo } from "./AssetLogo";
import { Icon } from "./Screen";

export interface ChainOption {
  id: string;
  name: string;
  logoUrl?: string;
}

function Logos({ chains }: { chains: readonly ChainOption[] }) {
  return (
    <span className="nx-chain-logos">
      {chains.slice(0, 3).map((chain) => (
        <AssetLogo key={chain.id} label={chain.name} url={chain.logoUrl} />
      ))}
    </span>
  );
}

export function ChainSelector({
  chains,
  value,
  disabled,
  onChange,
}: {
  chains: readonly ChainOption[];
  value?: string;
  disabled?: boolean;
  onChange: (id?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const group = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = chains.find((chain) => chain.id === value);
  useEffect(() => {
    const control = root.current;
    if (!open || !control) return;
    const closeOutside = (event: PointerEvent) => {
      if (!event.composedPath().includes(control)) setOpen(false);
    };
    control.ownerDocument.addEventListener("pointerdown", closeOutside, true);
    return () => control.ownerDocument.removeEventListener("pointerdown", closeOutside, true);
  }, [open]);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the popover before its enclosing sheet.
    <div
      ref={root}
      className="nx-chain-filter"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        disabled={disabled}
        type="button"
        className="nx-chain-trigger"
        aria-expanded={open}
        aria-controls={open ? group : undefined}
        onClick={() => setOpen(!open)}
      >
        <Logos chains={current ? [current] : chains} />
        <span>{current?.name ?? "All Chains"}</span>
        <Icon name="right" size={14} />
      </button>
      {open && (
        <fieldset id={group} className="nx-chain-menu">
          <legend className="nx-sr">Filter by chain</legend>
          {[{ id: "", name: "All Chains" }, ...chains].map((chain) => (
            <label key={chain.id}>
              <Logos chains={chain.id ? [chain] : chains} />
              {chain.name}
              <input
                name={group}
                type="radio"
                checked={(value ?? "") === chain.id}
                onChange={() => {
                  onChange(chain.id || undefined);
                  setOpen(false);
                  trigger.current?.focus();
                }}
                onClick={() => {
                  // A checked radio does not fire change.
                  if ((value ?? "") === chain.id) {
                    setOpen(false);
                    trigger.current?.focus();
                  }
                }}
              />
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
