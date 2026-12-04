import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { IntentClient, IntentStatusResult } from "../api/client";
import { ApiError, widgetError } from "../api/errors";
import type { ResolvedWidgetConfig } from "../config";
import { activeIntentJournal } from "../execution/active-intent";
import { ScreenHeader } from "../ui/Screen";

interface Props {
  enabled?: boolean;
  config: ResolvedWidgetConfig;
  account: string;
  client: IntentClient;
  onBack: () => void;
  children: ReactNode;
}
export function IntentRecoveryGate(props: Props) {
  return props.enabled === false ? props.children : <SavedReview {...props} />;
}
function SavedReview({ config, account, client, onBack, children }: Props) {
  const journal = useMemo(() => activeIntentJournal(config, account), [config, account]);
  const [active, setActive] = useState(journal.read);
  const [checked, setChecked] = useState(false);
  const [status, setStatus] = useState<IntentStatusResult>();
  const [message, setMessage] = useState("");
  const [checking, setChecking] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  if (!active) return children;
  const id = active.id;
  const definitive = status?.status === "fulfilled";
  async function check() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setMessage("");
    try {
      const result = await client.status(id, controller.signal);
      if (result.quoteId.toLowerCase() !== id.toLowerCase())
        throw new Error("The service returned a different intent.");
      if (!controller.signal.aborted) setStatus(result);
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(
          error instanceof ApiError && error.status === 404
            ? "The service has no status for this intent yet. Check the original wallet and any transaction references below before starting another deposit."
            : widgetError(error),
        );
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setChecking(false);
    }
  }
  return (
    <section className="nx-panel">
      <ScreenHeader title="Resume deposit review" onBack={onBack} />
      <p>
        {active.phase === "review"
          ? "You previously opened a deposit. The widget recorded no approval or native-token transaction prompt."
          : "A previous deposit was interrupted. Check its status and your wallet activity before starting another deposit."}
      </p>
      <p className="nx-feedback">
        <strong>Intent ID</strong>
        <br />
        {id}
      </p>
      {active.transactions.length > 0 && (
        <ul className="nx-list" aria-label="Recorded transactions">
          {active.transactions.map((tx) => (
            <li className="nx-row" key={tx.hash}>
              <span className="nx-copy">
                <strong>
                  {tx.kind === "approval" ? "Token approval" : "Native deposit"} · Chain {tx.chain}
                </strong>
                <small>{tx.hash}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
      {status && (
        <p role="status">
          Intent status: {status.status}.{" "}
          {status.status === "expired" ? "Verify any returned funds on their source chain." : ""}
        </p>
      )}
      {message && (
        <p className="nx-feedback" role="alert">
          {message}
        </p>
      )}
      {active.phase !== "review" && !definitive && (
        <label>
          <input
            type="checkbox"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
          />{" "}
          I checked this intent and its wallet activity.
        </label>
      )}
      <div className="nx-actions">
        <button
          type="button"
          className="nx-primary"
          disabled={checking}
          onClick={() => void check()}
        >
          {checking ? "Checking status…" : "Check intent status"}
        </button>
        <button
          type="button"
          className="nx-secondary"
          disabled={checking || (active.phase !== "review" && !definitive && !checked)}
          onClick={() => {
            journal.clear(id);
            setActive(undefined);
          }}
        >
          {" "}
          {active.phase === "review" ? "Discard previous review" : "Close this review"}{" "}
        </button>
      </div>
    </section>
  );
}
