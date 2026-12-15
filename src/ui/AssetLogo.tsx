import { useState } from "react";

export function AssetLogo({ label, url }: { label: string; url?: string }) {
  const [failed, setFailed] = useState<string>();
  return (
    <span className="nx-figure nx-asset-logo" aria-hidden="true">
      {url?.startsWith("https://") && url !== failed ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(url)}
        />
      ) : (
        label.slice(0, 2).toUpperCase()
      )}
    </span>
  );
}
