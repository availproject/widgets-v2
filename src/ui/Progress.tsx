import { type ReactNode, useState } from "react";
import { ProgressArtwork } from "./ProgressArtwork";
import styles from "./progress.css?inline";
import { type ExplorerLink, ExternalLink, Icon, ScreenHeader } from "./Screen";

export interface ProgressStep {
  id: string;
  label: string;
  status: "pending" | "active" | "complete" | "error";
  description?: string;
  link?: ExplorerLink;
}

const statusLabels = {
  pending: "Waiting",
  active: "In progress",
  complete: "Complete",
  error: "Needs attention",
} as const;

export function Progress({
  title = "Deposit progress",
  summary,
  steps,
  spend,
  action,
  onRetry,
  onBack,
}: {
  title?: string;
  summary?: ReactNode;
  spend?: ReactNode;
  action?: ReactNode;
  steps: readonly ProgressStep[];
  onRetry?: () => void;
  onBack?: () => void;
}) {
  const current = steps.find((step) => step.status === "error" || step.status === "active");
  const [expanded, setExpanded] = useState(false);
  const focused = current ?? steps.find((s) => s.status === "pending") ?? steps[steps.length - 1];
  const visible = spend && !expanded && focused ? [focused] : steps;
  return (
    <section className="nx-panel nx-progress-panel">
      <style>{styles}</style>
      {spend ? (
        <h2 className="nx-sr">Depositing…</h2>
      ) : (
        <ScreenHeader title={title} onBack={onBack} action={action} />
      )}
      <p role="status" className="nx-sr">
        {current ? `${current.label}. ${statusLabels[current.status]}.` : "Progress updated."}
      </p>
      <div className={spend ? "nx-progress-card" : undefined}>
        {spend && action && <div className="nx-journey-action">{action}</div>}
        {summary}
        <ProgressArtwork />
        {spend}
      </div>
      <div className={spend ? "nx-progress-steps" : undefined}>
        {spend && steps.length > 1 && (
          <button
            type="button"
            className="nx-step-toggle"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            aria-label={expanded ? "Collapse deposit steps" : "Expand deposit steps"}
          >
            ⌄
          </button>
        )}
        <ol className="nx-list nx-progress" aria-label="Transaction steps">
          {visible.map((step) => (
            <li
              key={step.id}
              data-status={step.status}
              aria-current={step.status === "active" ? "step" : undefined}
            >
              <span aria-hidden="true" className="nx-step-mark">
                {step.status === "complete" && <Icon name="check" size={16} />}
                {step.status === "error" && <Icon name="alert" size={17} />}
              </span>
              <div className="nx-copy">
                <strong>
                  {step.label}
                  {step.description && (
                    <span className="nx-sr"> — {statusLabels[step.status]}</span>
                  )}
                </strong>
                <small>{step.description ?? statusLabels[step.status]}</small>
                {step.link && <ExternalLink link={step.link} />}
              </div>
            </li>
          ))}
        </ol>
      </div>
      {onRetry && (
        <div className="nx-actions">
          <button type="button" className="nx-primary" onClick={onRetry}>
            Try this step again
          </button>
        </div>
      )}
    </section>
  );
}
