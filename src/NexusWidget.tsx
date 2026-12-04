import { createWidgetLogger, type WidgetDiagnostics } from "./diagnostics/logger";
import { Home } from "./ui/Home";
import { type Appearance, WidgetFrame } from "./ui/WidgetFrame";

export interface WidgetConfig {
  title?: string;
  appearance?: Appearance;
  diagnostics?: WidgetDiagnostics;
  onramp?: { enabled: boolean; clientSource?: string; returnUrl?: string };
}
export interface NexusWidgetProps {
  config?: WidgetConfig;
  onSelectMethod?: (method: "wallet" | "cash") => void;
}
export function NexusWidget({ config = {}, onSelectMethod }: NexusWidgetProps = {}) {
  const select = (method: "wallet" | "cash") => {
    createWidgetLogger(config.diagnostics)("debug", "widget.opened");
    onSelectMethod?.(method);
  };
  return (
    <WidgetFrame appearance={config.appearance}>
      <Home
        title={config.title}
        cashEnabled={config.onramp?.enabled}
        onWallet={() => select("wallet")}
        onCash={() => select("cash")}
      />
    </WidgetFrame>
  );
}
