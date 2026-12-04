import { ScreenHeader } from "../../ui/Screen";

export function ExactOutState({
  loading,
  message,
  onBack,
  onRetry,
}: {
  loading?: boolean;
  message: string;
  onBack: () => void;
  onRetry?: () => void;
}) {
  return (
    <section className="nx-panel">
      <ScreenHeader title="Deposit an exact amount" onBack={onBack} />
      <p className="nx-feedback" role={loading ? "status" : "alert"} aria-live="polite">
        {message}
      </p>
      {onRetry && (
        <div className="nx-actions">
          <button type="button" className="nx-primary" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
    </section>
  );
}
