import { formatUnits } from "viem";
import type { Quote } from "../api/client";
import type { DirectOptions } from "../execution/direct";
import type { AssetUnit } from "../execution/wallet-asset";
import { sameToken } from "./funding";
import { reviewedContract } from "./quote";
import type { FundingCatalog } from "./useFundingCatalog";

export function ReviewDetails({
  quote,
  direct,
  directUnit,
  catalog,
}: {
  quote?: Quote;
  direct?: DirectOptions;
  directUnit?: AssetUnit;
  catalog?: FundingCatalog;
}) {
  const format = (raw: string | bigint, chain: string, token: string) => {
    const asset =
      catalog &&
      [catalog.token, ...catalog.balances].find(
        (a) => a.chainId === chain && sameToken(a.address, token),
      );
    return asset
      ? `${formatUnits(BigInt(raw), asset.decimals)} ${asset.symbol}`
      : `${raw} base units`;
  };
  if (direct)
    return (
      <dl>
        <dt>You deposit</dt>
        <dd>
          {directUnit
            ? `${formatUnits(direct.amount, directUnit.decimals)} ${directUnit.symbol}`
            : format(direct.amount, `EVM_${direct.chainId}`, direct.token)}
        </dd>
        <dt>Recipient</dt>
        <dd>{direct.recipient}</dd>
        <dt>Network</dt>
        <dd>
          {catalog?.chains.find((c) => c.chainId === `EVM_${direct.chainId}`)?.name ??
            direct.chainId}
        </dd>
      </dl>
    );
  if (!quote) return null;
  const target = reviewedContract(quote);
  const destinationChain = catalog?.chains.find((chain) => chain.chainId === quote.output.chainId);
  const recipient = `0x${quote.rff.recipient_address.slice(-40)}`;
  const output = (raw: string) => format(raw, quote.output.chainId, quote.output.tokenAddress);
  return (
    <>
      <dl>
        <dt>Destination network</dt>
        <dd>{destinationChain?.name ?? quote.output.chainId}</dd>
        <dt>Recipient</dt>
        <dd>{recipient}</dd>
        <dt>Route provider</dt>
        <dd>{quote.provider}</dd>
        {target && (
          <>
            <dt>Deposit contract</dt>
            <dd>{target.contract}</dd>
            <dt>Beneficiary</dt>
            <dd>{target.beneficiary}</dd>
          </>
        )}
        <dt>Expected output</dt>
        <dd>{output(quote.output.amount)}</dd>
        <dt>Guaranteed minimum</dt>
        <dd>{output(quote.minAmountOut)}</dd>
        <dt>Fulfillment fee</dt>
        <dd>{output(quote.fees.fulfillment)}</dd>
        <dt>Source deposit fees</dt>
        <dd>${quote.fees.depositUsd}</dd>
      </dl>
      <h3>Pay with</h3>
      <ul>
        {quote.input.map((s) => (
          <li key={s.chainId + s.tokenAddress}>
            {format(s.totalRequired, s.chainId, s.tokenAddress)} ·{" "}
            {catalog?.chains.find((c) => c.chainId === s.chainId)?.name ?? s.chainId}
          </li>
        ))}
      </ul>
      {quote.input.length > 4 && (
        <p role="status">
          This deposit uses more than four sources. Allow time for each wallet request before the
          quote expires.
        </p>
      )}
      {quote.executionWarnings.map((w) => (
        <p key={w.code} role="alert">
          {w.message}
        </p>
      ))}
    </>
  );
}
