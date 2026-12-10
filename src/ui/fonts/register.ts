import geist from "./geist-latin.woff2?url&no-inline";

const registered = new WeakSet<Document>();

export function registerWidgetFont(doc: Document) {
  const Font = doc.defaultView?.FontFace;
  if (!Font || !doc.fonts || registered.has(doc)) return;
  // Register against the owning document so text inside its shadow roots can use the face.
  const face = new Font("Nexus Widget Geist", `url("${geist}") format("woff2")`, {
    display: "swap",
    weight: "100 900",
  });
  doc.fonts.add(face);
  registered.add(doc);
}
