import fallback from "./funding-brands.webp?url&no-inline";

// The original funding picker uses these immutable Paper artwork URLs in this order.
const paper = "https://app.paper.design/file-assets/01KS00EAWSTF1EENZNDW5RNCD4/";
const artwork = {
  wallet: [
    "01KZQRK3NFSCFRWJQXF2Y6477G",
    "01KZQSM9DRH7GN3W78VRTVSZXJ",
    "01KZQTS1TFZAJFD945BFM8ZDC0",
  ],
  cash: ["01KZQV6GH49YDFT560SEYR63SA", "01KZQV8WWM08Y64A73CV3J8A20", "01KZQVBJFAG0P2T8S1KY38PVTT"],
};

function showFallback(image: HTMLImageElement, index: number) {
  if (image.hasAttribute("data-fallback")) return;
  image.setAttribute("data-fallback", "");
  image.style.left = `${-32 * index}px`;
  image.src = fallback;
}

export function FundingLogos({ method }: { method: keyof typeof artwork }) {
  return (
    <span className="nx-funding-logos" data-method={method} aria-hidden="true">
      {artwork[method].map((id, index) => (
        <span key={id}>
          <img
            alt=""
            width="32"
            height="32"
            referrerPolicy="no-referrer"
            src={`${paper}${id}.png`}
            onError={({ currentTarget }) =>
              showFallback(currentTarget, index + (method === "cash" ? 3 : 0))
            }
          />
        </span>
      ))}
    </span>
  );
}
