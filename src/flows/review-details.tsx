import type { ReactNode } from "react";
import { formatUnits } from "viem";
import type { ProviderId } from "../api/types";
import { AssetLogo } from "../ui/AssetLogo";
import { DetailsTip } from "../ui/DetailsTip";
import { Icon } from "../ui/Screen";
import { formatUsd } from "./portfolio-usd";
import { reviewedContract } from "./quote";
import styles from "./review.css?inline";
import type { ReviewData, ReviewValues } from "./review-values";

function money(value?: string | number, unit = false) {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return undefined;
  const amount = Number(value);
  if (unit) return `${compactAmount(amount)} USD`;
  return formatUsd(amount);
}
const dollars = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
function compactAmount(amount: number) {
  return amount > 0 && amount < 0.01 ? "<0.01" : dollars.format(amount);
}

const providerLabels: Record<ProviderId, string> = {
  relay: "Relay",
  mayan: "Mayan",
  "nexus-v2": "Nexus V2",
};

function RouteAddress({ label, address }: { label: string; address?: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="nx-review-address">
        {address ? (
          <DetailsTip
            label={`Show full ${label.toLowerCase()} address`}
            trigger={`${address.slice(0, 6)}…${address.slice(-4)}`}
          >
            {address}
          </DetailsTip>
        ) : (
          "—"
        )}
      </dd>
    </div>
  );
}

function Row({
  title,
  sub,
  value,
  amount,
  children,
  detailsLabel,
}: {
  title: string;
  sub?: string;
  value?: string;
  amount?: string;
  children?: ReactNode;
  detailsLabel?: string;
}) {
  const row = (
    <>
      <span>
        {title}
        {sub && <small>{sub}</small>}
      </span>
      <span>
        {value}
        {amount && <small>{amount}</small>}
        {children && (
          <small className="nx-detail-label">
            {detailsLabel ?? (
              <>
                <span className="nx-show-detail">View Details</span>
                <span className="nx-hide-detail">Hide Details</span>
              </>
            )}
            <i aria-hidden="true" />
          </small>
        )}
      </span>
    </>
  );
  return children ? (
    <details className="nx-review-disclosure nx-disclosure">
      <summary className="nx-review-row">{row}</summary>
      <div className="nx-review-extra">{children}</div>
    </details>
  ) : (
    <div className="nx-review-row">{row}</div>
  );
}
export function SpendDisclosure({ values }: { values: ReviewValues }) {
  if (!values.sources.length) return null;
  const symbols = [...new Set(values.sources.map((source) => source.symbol))].join(", ");
  return (
    <div className="nx-progress-spend">
      <p>You Spend</p>
      <strong>{values.sourceUsd?.replace(/\.00$/, "") ?? symbols}</strong>
      <details className="nx-disclosure">
        <summary aria-label={`Funding details for ${symbols}`}>
          <span className="nx-progress-spend-tokens">
            {values.sources.slice(0, 3).map((source) => (
              <AssetLogo key={source.key} label={source.symbol} url={source.logo} />
            ))}
          </span>
          <span>{symbols}</span>
          <Icon name="down" size={16} />
        </summary>
        <div className="nx-review-extra">
          <SourceRows values={values} />
        </div>
      </details>
    </div>
  );
}
function SourceRows({ values }: { values: ReviewValues }) {
  return values.sources.map((s) => (
    <div className="nx-review-source" key={s.key}>
      <AssetLogo label={s.symbol} url={s.logo} />
      <span>
        {s.symbol}
        <small>{s.chain}</small>
      </span>
      <b>
        {s.amount} {s.symbol}
      </b>
    </div>
  ));
}
export function ReviewDetails({
  values,
  quote,
  direct,
  catalog,
  directFee,
  receipt = false,
  success = false,
  exactOutput = false,
  reference,
  appName,
}: ReviewData & {
  values: ReviewValues;
  directFee?: string;
  receipt?: boolean;
  success?: boolean;
  exactOutput?: boolean;
  reference?: ReactNode;
  appName?: string;
}) {
  const { output, sources, sourceUsd, fees } = values;
  if (!output) return null;
  const first = sources[0];
  const single = sources.length === 1 && first;
  const sourceLabel = single
    ? `${first.symbol} on ${first.chain}`
    : [...new Set(sources.map((s) => s.symbol))].join(", ");
  const priced = sources.length > 0 && sources.every((s) => s.value !== undefined);
  const usd = priced
    ? sources.reduce((total, source) => total + (source.value ?? 0), 0)
    : undefined;
  const aggregate = exactOutput || !single;
  const sourceCount = `${sources.length} asset${single ? "" : "s"}`;
  const tokenCount = `${sources.length} token${single ? "" : "s"}`;
  const place = appName?.trim() || output.chain;
  const swapCost = direct ? 0 : quote?.fees?.swapCostUsd;
  const target = quote && reviewedContract(quote);
  const recipient = direct?.recipient ?? (quote && `0x${quote.rff.recipient_address.slice(-40)}`);
  const destination = `${output.amount} ${output.symbol}`;
  return (
    <div className="nx-review" data-receipt={receipt || undefined}>
      <style>{styles}</style>
      {!receipt && (
        <div className="nx-review-ends">
          <div>
            <b>
              {aggregate ? (usd !== undefined ? compactAmount(usd) : "—") : first.amount}
              <small>{aggregate ? "USD" : first.symbol}</small>
            </b>
            <small>{aggregate ? sourceCount : `on ${first.chain}`}</small>
          </div>
          <i aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </i>
          <div>
            <b>
              {output.amount}
              <small>{output.symbol}</small>
            </b>
            <small>on {place}</small>
          </div>
        </div>
      )}
      <Row
        title={receipt ? (success && direct ? "You Deposited" : "Reviewed spend") : "Paying With"}
        sub={receipt ? undefined : sourceLabel}
        value={
          (receipt ? sourceUsd : money(usd, true)) ??
          (single ? `${first.amount} ${first.symbol}` : "Unavailable")
        }
        amount={!receipt && single && sourceUsd ? `${first.amount} ${first.symbol}` : undefined}
        detailsLabel={receipt ? tokenCount : undefined}
      >
        {(receipt || !single) && <SourceRows values={values} />}
      </Row>
      {receipt && reference}
      {!receipt && (
        <Row
          title="You Deposit"
          sub={`${output.symbol} on ${place}`}
          value={money(output.value, true) ?? destination}
          amount={output.value !== undefined ? destination : undefined}
        />
      )}
      <Row
        title={receipt ? (direct ? "Execution gas" : "Quoted Fees") : "Total Fees"}
        sub={receipt ? undefined : "Network & protocol"}
        value={fees ?? (direct && !receipt ? "Wallet estimate" : (directFee ?? "Unavailable"))}
      >
        {!receipt &&
          (quote ? (
            <dl>
              {[
                ["Execution Gas Fee", quote.fees?.depositUsd],
                ["Protocol Fee", quote.fees?.protocolUsd],
                ["Solver Fee", quote.fees?.solverUsd],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{money(value) ?? "Unavailable"}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p>Your wallet shows the network fee before you confirm.</p>
          ))}
      </Row>
      {!receipt && (
        <Row
          title="Price Impact"
          sub={`${output.symbol} · estimated`}
          value={money(swapCost, true) ?? "Unavailable"}
        >
          <dl>
            <div>
              <dt>Swap impact</dt>
              <dd>{direct ? "No swap" : (money(swapCost) ?? "Unavailable")}</dd>
            </div>
            {quote && (
              <div>
                <dt>Minimum received</dt>
                <dd>
                  {catalog
                    ? formatUnits(BigInt(quote.minAmountOut), catalog.token.decimals)
                    : quote.minAmountOut}{" "}
                  {output.symbol}
                </dd>
              </div>
            )}
          </dl>
        </Row>
      )}
      {!receipt && quote && exactOutput && (
        <Row
          title="Swap Buffer"
          sub="The quote does not specify a refund buffer"
          value="Unavailable"
        />
      )}
      {!receipt && (
        <details className="nx-review-route nx-disclosure">
          <summary>Route details</summary>
          <dl className="nx-review-extra">
            <div>
              <dt>Route</dt>
              <dd>
                {quote ? (providerLabels[quote.provider] ?? quote.provider) : "Direct Deposit"}
              </dd>
            </div>
            <RouteAddress label="Recipient" address={recipient} />
            {target && (
              <>
                <RouteAddress label="Deposit contract" address={target.contract} />
                <RouteAddress label="Beneficiary" address={target.beneficiary} />
              </>
            )}
          </dl>
        </details>
      )}
    </div>
  );
}
