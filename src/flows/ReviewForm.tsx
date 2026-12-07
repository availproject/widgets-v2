import type { ReactNode } from "react";
import { QuoteClock } from "../ui/QuoteClock";
import { ScreenHeader } from "../ui/Screen";
import { ReviewDetails } from "./review-details";
import type { ReviewData, ReviewValues } from "./review-values";

export function ReviewForm({
  values,
  direct,
  quote,
  catalog,
  exactOutput,
  appName,
  onBack,
  history,
  children,
}: ReviewData & {
  values: ReviewValues;
  exactOutput: boolean;
  appName?: string;
  onBack(): void;
  history: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="nx-panel nx-review-page">
      <ScreenHeader
        title="Confirm Deposit"
        onBack={onBack}
        action={
          <>
            {quote && <QuoteClock key={quote.quoteId} expiry={quote.expiry} />} {history}
          </>
        }
      />
      <ReviewDetails
        values={values}
        appName={appName}
        exactOutput={exactOutput}
        quote={quote}
        direct={direct}
        catalog={catalog}
      />
      {quote?.executionWarnings.map((w) => (
        <p key={w.code} role="alert">
          {w.message}
        </p>
      ))}
      {quote && quote.input.length > 4 && (
        <p role="status">
          This deposit uses more than four sources. Allow time for each wallet request before the
          quote expires.
        </p>
      )}
      {direct?.call && (
        <p className="nx-muted">
          Your wallet may ask you to approve the token before calling the deposit contract.
        </p>
      )}
      {children}
    </section>
  );
}
