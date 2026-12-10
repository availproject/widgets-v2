import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../ui/Screen";
import { SelectorSheet } from "../../ui/SelectorSheet";

interface Choice {
  value: string;
  label: string;
  detail?: string;
  icon?: ReactNode;
}

export function CashSelect({
  title,
  value,
  placeholder,
  choices,
  onSelect,
  disabled,
  variant,
}: {
  title: string;
  value: string;
  placeholder?: string;
  choices: readonly Choice[];
  onSelect(value: string): void;
  disabled?: boolean;
  variant?: "flag" | "currency" | "edit";
}) {
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const selected = choices.find((choice) => choice.value === value);
  const shown = choices.filter((choice) =>
    `${choice.label} ${choice.value}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <button
        type="button"
        className="nx-cash-select"
        data-variant={variant}
        aria-label={title}
        aria-haspopup="dialog"
        aria-expanded={Boolean(panel)}
        disabled={disabled || choices.length === 0}
        onClick={(event) => {
          setQuery("");
          setPanel(event.currentTarget.closest<HTMLElement>(".nx-cash-panel"));
        }}
      >
        {variant === "edit" ? (
          "Edit"
        ) : selected ? (
          <>
            {selected.icon}
            {variant !== "flag" && selected.label}
          </>
        ) : (
          placeholder
        )}
        {variant !== "edit" && <Icon name="down" size={14} />}
      </button>
      {panel &&
        createPortal(
          <SelectorSheet title={title} onBack={() => setPanel(null)}>
            <h3 className="nx-cash-sheet-title">{title}</h3>
            <input
              className="nx-cash-search"
              aria-label={`Search ${title.toLowerCase()}`}
              type="search"
              placeholder="Search"
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
            />
            <ul className="nx-list nx-cash-choices">
              {shown.map((choice) => (
                <li key={choice.value}>
                  <button
                    type="button"
                    aria-pressed={choice.value === value}
                    onClick={() => {
                      setPanel(null);
                      onSelect(choice.value);
                    }}
                  >
                    {choice.icon}
                    <span className="nx-cash-choice-text">
                      {choice.label}
                      {choice.detail && <small>{choice.detail}</small>}
                    </span>
                    {choice.value === value && <Icon name="check" size={18} />}
                  </button>
                </li>
              ))}
              {shown.length === 0 && (
                <li className="nx-feedback nx-muted" role="status">
                  No matching options.
                </li>
              )}
            </ul>
          </SelectorSheet>,
          panel,
        )}
    </>
  );
}
