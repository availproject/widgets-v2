import type { CSSProperties } from "react";
import styles from "./artwork/grid.css?inline";
import animation from "./artwork/grid.webp?url&no-inline";
import still from "./artwork/grid-still.webp?url&no-inline";

const images = {
  "--grid-art": `url("${animation}")`,
  "--grid-still": `url("${still}")`,
} as CSSProperties;

/** The Deposit progress-grid artwork is packaged as an alpha mask so it follows the brand color. */
export function ProgressArtwork() {
  return (
    <>
      <style>{styles}</style>
      <div aria-hidden="true" className="nx-progress-art" style={images} />
    </>
  );
}
