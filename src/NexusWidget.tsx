import { createWidgetLogger, type WidgetDiagnostics } from "./diagnostics/logger";
import { Home } from "./ui/Home";
import type { Appearance } from "./ui/WidgetFrame";
import { WidgetPresentation } from "./ui/WidgetPresentation";

export interface WidgetConfig {
  title?: string;
  appearance?: Appearance;
  diagnostics?: WidgetDiagnostics;
  onramp?: { enabled: boolean; clientSource?: string; returnUrl?: string };
}
export interface NexusWidgetProps {
  config?: WidgetConfig;
  className?: string;
  embed?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  onSelectMethod?: (method: "wallet" | "cash") => void;
}
export function NexusWidget({
  config = {},
  className,
  onSelectMethod,
  ...presentation
}: NexusWidgetProps = {}) {
  const select = (method: "wallet" | "cash") => {
    createWidgetLogger(config.diagnostics)("debug", "widget.opened");
    onSelectMethod?.(method);
  };
  const content = (
    <WidgetPresentation
      {...presentation}
      appearance={config.appearance}
      launcherLabel={config.title}
    >
      <Home
        title={
          config.title ??
          config.appearance?.heading ??
          (config.appearance?.appName ? `Deposit to ${config.appearance.appName}` : undefined)
        }
        cashEnabled={config.onramp?.enabled}
        onWallet={() => select("wallet")}
        onCash={() => select("cash")}
      />
    </WidgetPresentation>
  );
  return className ? <div className={className}>{content}</div> : content;
}
