import { useEffect, useState } from "react";

export function QuoteClock({ expiry }: { expiry?: string }) {
  const until = Number(expiry) * 1000;
  const [start] = useState(Date.now);
  const [now, update] = useState(start);
  useEffect(() => {
    if (!Number.isFinite(until)) return;
    const timer = window.setInterval(() => {
      const next = Date.now();
      update(next);
      if (next >= until) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [until]);
  const seconds = expiry ? Math.max(0, Math.ceil((until - now) / 1000)) : undefined;
  const fraction = until > start ? Math.min(1, Math.max(0, (until - now) / (until - start))) : 0;
  return (
    <span
      className="nx-spend-clock"
      role="timer"
      aria-label={seconds === undefined ? "No active quote" : `Quote expires in ${seconds} seconds`}
      title={seconds === undefined ? undefined : `Quote refreshes in ${seconds}s`}
      data-active={seconds !== undefined}
    >
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <circle cx="7" cy="7" r="5.5" stroke="var(--subtle)" strokeWidth="1.6" />
        <circle
          cx="7"
          cy="7"
          r="5.5"
          stroke="var(--accent)"
          strokeWidth="1.6"
          pathLength="1"
          strokeDasharray="1"
          strokeDashoffset={1 - fraction}
          strokeLinecap="round"
        />
      </svg>
      {seconds === undefined ? "–" : `${seconds}s`}
    </span>
  );
}
