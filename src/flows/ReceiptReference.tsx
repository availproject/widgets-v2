import type { Hex } from "../evm";
import { ReceiptHash } from "../ui/ReceiptHash";
import { type ExplorerLink, ExternalLink } from "../ui/Screen";

export function ReceiptReference({
  link,
  hash,
  intentId,
}: {
  link?: ExplorerLink;
  hash?: Hex;
  intentId?: string;
}) {
  return (
    <>
      {link && (
        <div className="nx-reference">
          Final Transaction <ExternalLink link={link} />
        </div>
      )}
      {(hash || intentId) && (
        <details className="nx-reference">
          <summary>
            {intentId ? "Intent ID" : "Transaction hash"} <span>View details ⌄</span>
          </summary>
          {hash ? <ReceiptHash hash={hash} /> : <p>{intentId}</p>}
        </details>
      )}
    </>
  );
}
