import type { ReactNode } from "react";

const paths = {
  close: "m6 6 12 12M18 6 6 18",
  back: "m14 6-6 6 6 6",
  right: "m9 6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  wallet:
    "M19 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h13a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2H6a1 1 0 1 1 0-2m15 6h-5v4h5",
  card: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm0 3h18M6.5 15h4",
  history: "M3 11a9 9 0 1 1 2.6 7.4M3 5v6h6m3-4v5l3 2",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2 5 6 6",
  check: "m5 12 5 5 9-10",
  alert: "M12 7v6m0 3v.2M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z",
  external: "M14 4h6v6m-1-5-9 9m0-9H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-9-5v5l3 2",
} as const;

export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function ScreenHeader({
  title,
  description,
  onBack,
  action,
}: {
  title: string;
  description?: ReactNode;
  onBack?: () => void;
  action?: ReactNode;
}) {
  return (
    <header className="nx-header">
      {onBack && (
        <button type="button" className="nx-icon" aria-label="Go back" onClick={onBack}>
          <Icon name="back" />
        </button>
      )}
      <div className="nx-heading">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {action}
    </header>
  );
}

export function HistoryButton({ onClick }: { onClick?: () => void }) {
  if (!onClick) return null;
  return (
    <button type="button" className="nx-icon" aria-label="View deposit history" onClick={onClick}>
      <Icon name="history" size={16} />
    </button>
  );
}

export interface ExplorerLink {
  label: string;
  href: string;
}

export function ExternalLink({
  link,
  className = "nx-link",
}: {
  link: ExplorerLink;
  className?: string;
}) {
  let url: URL;
  try {
    url = new URL(link.href);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  return (
    <a href={url.href} className={className} target="_blank" rel="noopener noreferrer">
      {link.label}
      <Icon name="external" size={14} />
    </a>
  );
}
