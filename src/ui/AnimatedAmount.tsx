import { useState } from "react";

// Match places on either side of the decimal point so unchanged digits remain still.
export function AnimatedAmount({ value }: { value: string }) {
  const [frame, setFrame] = useState({ current: value, previous: value });
  if (frame.current !== value) setFrame({ current: value, previous: frame.current });
  if (value.length > 80) return <span>{value}</span>;
  const [whole, fraction = ""] = value.split(".");
  const [oldWhole, oldFraction = ""] = frame.previous.split(".");
  const rising =
    whole.length !== oldWhole.length ? whole.length > oldWhole.length : value >= frame.previous;
  return (
    <span className="nx-digit-group">
      <span className="nx-sr">{value}</span>
      <span aria-hidden="true">
        {Array.from(value, (char, i) => {
          const decimal = i > whole.length;
          const place = decimal ? i - whole.length - 1 : whole.length - i - 1;
          const old = decimal ? oldFraction[place] : oldWhole[oldWhole.length - place - 1];
          const delay = (decimal ? fraction.length - place - 1 : fraction.length + place) * 18;
          return (
            <span
              className="nx-digit-window"
              key={char === "." ? "dot" : `${decimal ? "fraction" : "whole"}-${place}`}
            >
              <span
                key={char}
                data-roll={char !== "." && char !== old ? (rising ? "up" : "down") : undefined}
                style={{ animationDelay: `${Math.min(delay, 216)}ms` }}
              >
                {char}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
