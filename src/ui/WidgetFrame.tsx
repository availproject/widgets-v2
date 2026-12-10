import { type CSSProperties, type ReactNode, useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { registerWidgetFont } from "./fonts/register";
import styles from "./widget.css?inline";

export interface Appearance {
  heading?: string;
  appName?: string;
  appLogoURL?: string;
  mode?: "light" | "dark" | "system";
  theme?: "light" | "dark" | "system";
  primaryColor?: string;
  primaryForeground?: string;
  /** Outer corner radius in pixels. */
  radius?: number;
  /** Maximum width in pixels. The widget also fits narrower containers. */
  width?: number;
}

interface FrameStyle extends CSSProperties {
  "--nx-brand"?: string;
  "--nx-on-brand"?: string;
  "--nx-radius"?: string;
  "--nx-width"?: string;
}

function dimension(value: number | undefined, minimum: number) {
  return value !== undefined && Number.isFinite(value) && value >= minimum
    ? `${value}px`
    : undefined;
}

export function WidgetFrame({
  appearance = {},
  children,
  surface = "inline",
}: {
  appearance?: Appearance;
  children: ReactNode;
  surface?: "inline" | "launcher" | "overlay";
}) {
  const [root, setRoot] = useState<ShadowRoot | null>(null);
  const mount = useCallback((host: HTMLDivElement | null) => {
    if (host) {
      registerWidgetFont(host.ownerDocument);
      setRoot(host.shadowRoot ?? host.attachShadow({ mode: "open" }));
    }
  }, []);
  const style: FrameStyle = {
    "--nx-brand": appearance.primaryColor,
    "--nx-on-brand": appearance.primaryForeground,
    "--nx-width": dimension(appearance.width, 1),
    "--nx-radius": dimension(appearance.radius, 0),
  };

  return (
    <div ref={mount} data-nexus-widget="">
      {root &&
        createPortal(
          <>
            <style>{styles}</style>
            <section
              aria-label="Nexus deposit widget"
              className="nx-frame"
              data-theme={appearance.theme ?? appearance.mode ?? "system"}
              data-surface={surface}
              style={style}
            >
              {children}
            </section>
          </>,
          root,
        )}
    </div>
  );
}
