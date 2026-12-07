import { type ReactNode, useLayoutEffect, useRef } from "react";
import styles from "./screen-motion.css?inline";

const slide = "cubic-bezier(.23,1,.32,1)";

function currentPanel(live: HTMLElement) {
  return (
    [...live.querySelectorAll<HTMLElement>(".nx-panel")].find(
      (panel) => !panel.closest(".nx-selector-sheet") && panel.getClientRects().length > 0,
    ) ??
    [...live.children].find(
      (child): child is HTMLElement =>
        child instanceof HTMLElement &&
        child.tagName !== "STYLE" &&
        child.getClientRects().length > 0,
    )
  );
}

function ghostOf(panel: HTMLElement, adjacentStyles: HTMLStyleElement[]) {
  const ghost = panel.ownerDocument.createElement("div");
  ghost.className = "nx-screen-leaving";
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  for (const style of adjacentStyles) ghost.append(style.cloneNode(true));
  const picture = panel.cloneNode(true) as HTMLElement;
  picture.style.removeProperty("display");
  picture.removeAttribute("id");
  for (const node of picture.querySelectorAll("[id], [name]")) {
    node.removeAttribute("id");
    node.removeAttribute("name");
  }
  // A visual copy must never create a second checkout or run embedded content.
  for (const embed of picture.querySelectorAll("iframe,object,embed,script,video,audio"))
    embed.remove();
  ghost.append(picture);
  return ghost;
}

/** One live React tree owns effects, focus and wallet requests throughout navigation. */
export function DepositScreenMotion({ children }: { children: ReactNode }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const live = liveRef.current;
    if (!stage || !live) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let panel = currentPanel(live);
    let adjacentStyles = [...live.querySelectorAll<HTMLStyleElement>(":scope > style")];
    let height = live.getBoundingClientRect().height;
    let fromHeight = 0;
    let back = false;
    let focused: Element | null = null;
    let ghost: HTMLElement | undefined;
    let removeSnapshot: number | undefined;
    let enter: Animation | undefined;
    let exit: Animation | undefined;
    let resize: Animation | undefined;
    function clear() {
      window.clearTimeout(removeSnapshot);
      enter?.cancel();
      exit?.cancel();
      resize?.cancel();
      ghost?.remove();
      ghost = undefined;
      stage?.removeAttribute("data-moving");
      enter = exit = resize = undefined;
    }
    function rememberFocus(event: FocusEvent) {
      focused = event.target as Element;
    }
    function direction(event: Event) {
      const button = (event.target as Element).closest("button");
      back = Boolean(
        button &&
          (button.matches(".nx-header button[aria-label='Go back']") ||
            (button.closest(".nx-result-panel") && button.textContent?.trim() === "Done")),
      );
    }
    function sync() {
      if (!stage || !live) return;
      // Most updates change only amount text or progress. Do not clone or re-measure those screens.
      if (panel && live.contains(panel) && !panel.closest('[hidden], [style*="display: none"]'))
        return;
      const next = currentPanel(live);
      if (!next || next === panel) return;
      fromHeight = resize?.playState === "running" ? stage.getBoundingClientRect().height : height;
      const wasFocused = focused && panel?.contains(focused);
      const old = panel;
      const oldStyles = adjacentStyles;
      panel = next;
      adjacentStyles = [...live.querySelectorAll<HTMLStyleElement>(":scope > style")];
      height = live.getBoundingClientRect().height;
      clear();
      const root = live.getRootNode() as Document | ShadowRoot;
      if (
        wasFocused &&
        (!root.activeElement || root.activeElement === live.ownerDocument.body) &&
        (live.ownerDocument.activeElement === live.ownerDocument.body ||
          live.ownerDocument.activeElement === (root as ShadowRoot).host)
      ) {
        const heading = next.querySelector<HTMLElement>("h2") ?? live;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      if (!old || media.matches || typeof live.animate !== "function") return;
      const offset = back ? -16 : 16;
      back = false;
      ghost = ghostOf(old, oldStyles);
      stage.setAttribute("data-moving", "");
      stage.append(ghost);
      exit = ghost.animate(
        [
          { opacity: 1, transform: "translateX(0)" },
          { opacity: 0, transform: `translateX(${-offset}px)` },
        ],
        { duration: 150, easing: slide, fill: "both" },
      );
      const leaving = ghost;
      // Animated artwork can delay a compositor finish callback. Release the detached scene on time.
      removeSnapshot = window.setTimeout(() => {
        leaving.remove();
        if (ghost === leaving) ghost = undefined;
      }, 150);
      enter = live.animate(
        [
          { opacity: 0, transform: `translateX(${offset}px)` },
          { opacity: 1, transform: "none" },
        ],
        { duration: 250, delay: 60, easing: slide, fill: "backwards" },
      );
      enter.onfinish = () => stage.removeAttribute("data-moving");
      if (fromHeight > 0 && Math.abs(fromHeight - height) >= 1) {
        resize = stage.animate([{ height: `${fromHeight}px` }, { height: `${height}px` }], {
          duration: 300,
          easing: "cubic-bezier(.2,0,0,1)",
        });
      }
    }
    const changes = new MutationObserver(sync);
    changes.observe(live, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["style"],
    });
    // Absolute outgoing screens can inflate scrollHeight. Only measure the live layout box.
    const sizes =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            if (!panel || !live.contains(panel)) return;
            const measured = live.getBoundingClientRect().height;
            if (
              measured !== height &&
              resize?.playState === "running" &&
              resize.effect instanceof KeyframeEffect
            ) {
              resize.effect.setKeyframes([
                { height: `${fromHeight}px` },
                { height: `${measured}px` },
              ]);
            }
            height = measured;
          })
        : undefined;
    sizes?.observe(live);
    live.addEventListener("click", direction, true);
    live.addEventListener("focusin", rememberFocus);
    media.addEventListener("change", clear);
    return () => {
      changes.disconnect();
      sizes?.disconnect();
      live.removeEventListener("click", direction, true);
      live.removeEventListener("focusin", rememberFocus);
      media.removeEventListener("change", clear);
      clear();
    };
  }, []);
  return (
    <div className="nx-screen-stage" ref={stageRef}>
      <style>{styles}</style>
      <div className="nx-screen-live" ref={liveRef}>
        {children}
      </div>
    </div>
  );
}
