import { useRef, useState } from "react";
import type { Hex } from "../evm";

export function ReceiptHash({ hash }: { hash: Hex }) {
  const field = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(hash);
      setNotice("Transaction hash copied.");
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice("Hash selected. Use your device’s Copy action.");
    }
  }
  return (
    <div className="nx-receipt">
      <label>
        Transaction hash
        <input
          ref={field}
          readOnly
          value={hash}
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <button className="nx-secondary" type="button" onClick={() => void copy()}>
        Copy transaction hash
      </button>
      {notice && (
        <p className="nx-muted" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
