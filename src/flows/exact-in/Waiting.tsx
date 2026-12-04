import { ScreenHeader } from "../../ui/Screen";
export function Waiting({ onBack }: { onBack(): void }) {
  return (
    <section className="nx-panel" aria-busy="true">
      <ScreenHeader title="Preparing deposit" onBack={onBack} />
      <p role="status">Checking your funding assets and deposit amount…</p>
    </section>
  );
}
