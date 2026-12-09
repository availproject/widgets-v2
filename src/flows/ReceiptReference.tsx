import type { Hex } from "../evm";
import { intentUrl } from "../execution/receipt-url";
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
  const intent = intentUrl(intentId);
  return (
    <>
      {link && (
        <div className="nx-reference">
          Final Transaction <ExternalLink link={link} />
        </div>
      )}
      {intent && (
        <div className="nx-reference">
          Intent <ExternalLink link={{ label: "View intent", href: intent }} />
        </div>
      )}
      {hash && (
        <details className="nx-reference">
          <summary>
            Transaction hash <span>View details ⌄</span>
          </summary>
          <ReceiptHash hash={hash} />
        </details>
      )}
    </>
  );
}
