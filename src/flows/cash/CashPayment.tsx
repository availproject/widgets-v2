import { Icon } from "../../ui/Screen";
import { CashArtwork } from "./CashArtwork";
import { CashSelect } from "./CashSelect";
import type { useCashPricing } from "./pricing";

export function CashPayment({
  prices,
  busy,
  formatFee,
  onMethod,
  onPartner,
}: {
  prices: ReturnType<typeof useCashPricing>;
  busy: boolean;
  formatFee: (value: string) => string;
  onMethod: (value: string) => void;
  onPartner: (value: string) => void;
}) {
  const method = prices.method?.method;
  const partner = prices.route?.provider;
  if (!method || !partner) return null;
  const methods = prices.methods.map(({ method, name, logo }) => ({
    value: method,
    label: name,
    icon: <CashArtwork label={name} logo={logo} />,
  }));
  const partners = prices.routes.map(({ provider, paymentMethods }) => {
    const details = prices.providers.find((item) => item.provider === provider);
    const label = details?.name ?? provider;
    return {
      value: provider,
      label,
      detail:
        paymentMethods.find((item) => item.method === method)?.name ?? paymentMethods[0]?.name,
      icon: <CashArtwork label={label} logo={details?.logo} />,
    };
  });
  const sections = [
    { title: "Payment method", value: method, choices: methods, onSelect: onMethod },
    { title: "Payment partner", value: partner, choices: partners, onSelect: onPartner },
  ];
  const fees = prices.quote?.fees;
  return (
    <div className="nx-cash-card nx-cash-payment">
      {sections.map((section) => {
        const selected = section.choices.find((choice) => choice.value === section.value);
        return (
          <div className="nx-cash-payment-detail" key={section.title}>
            <div className="nx-cash-pair">
              <span className="nx-cash-label">{section.title}</span>
              <CashSelect
                {...section}
                variant="edit"
                disabled={busy || section.choices.length < 2}
              />
            </div>
            <div className="nx-cash-detail-body">
              {selected?.icon}
              {selected?.label}
            </div>
          </div>
        );
      })}
      {fees && (
        <details className="nx-cash-payment-detail">
          <summary className="nx-cash-pair">
            <strong>Total fees</strong>
            <span>
              {formatFee(fees.total)} · View breakdown <Icon name="down" size={14} />
            </span>
          </summary>
          <dl className="nx-cash-summary">
            {(["network", "provider", "partner"] as const).map((type) => {
              const value = fees[type];
              return (
                value !== undefined && (
                  <div className="nx-cash-pair" key={type}>
                    <dt>{type} fee</dt>
                    <dd>{formatFee(value)}</dd>
                  </div>
                )
              );
            })}
          </dl>
        </details>
      )}
    </div>
  );
}
