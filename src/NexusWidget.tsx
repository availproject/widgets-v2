export interface WidgetConfig {
  title?: string;
}

export function NexusWidget({ config = {} }: { config?: WidgetConfig }) {
  return <section aria-label={config.title ?? "Deposit"}>{config.title ?? "Deposit"}</section>;
}
