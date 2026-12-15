import { AssetLogo } from "../../ui/AssetLogo";
import type { PaymentLogo } from "./api";

export function CashArtwork({ label, logo }: { label: string; logo?: PaymentLogo | null }) {
  const light = logo?.lightShort || logo?.light;
  const dark = logo?.darkShort || logo?.dark;
  return (
    <span className="nx-cash-artwork">
      <AssetLogo label={label} url={light || dark || undefined} />
      {light && dark && light !== dark && (
        <span className="nx-cash-artwork-dark">
          <AssetLogo label={label} url={dark} />
        </span>
      )}
    </span>
  );
}
