import type { Quote } from "../api/types";
import { signatureStep } from "../execution/quote-signatures";
import type { ExecutionStep } from "../execution/wallet";
import type { ProgressStep } from "../ui/Progress";

export function depositConfirmationStep(tokenSymbol?: string, appName?: string): ProgressStep {
  const token = tokenSymbol?.trim();
  const app = appName?.trim();
  const deposit = token ? `Depositing ${token}` : "Depositing";
  return {
    id: "status",
    label: app ? `${deposit} to ${app}` : deposit,
    status: "pending",
    description: "Waiting for deposit confirmation",
  };
}

export function pendingSteps(
  quote?: Quote,
  confirmation = depositConfirmationStep(),
): ProgressStep[] {
  const steps: ProgressStep[] = [];
  const add = (id: string, label: string) => steps.push({ id, label, status: "pending" });
  if (!quote) {
    add("deposit", "Confirm your deposit");
    return steps;
  }
  quote.allowances.forEach((a, i) => {
    if (BigInt(a.deficit) > 0n && a.authorizationType !== "permit")
      add(`approval-${i}`, "Approve source token");
  });
  quote.submitRequirements.requiredSignatures.forEach((s, i) => {
    const step = signatureStep(s, i, quote);
    add(step.id, step.label);
  });
  for (const s of quote.nativeTransactions) add(`native-${s.sourceIndex}`, "Deposit native token");
  add("submit", "Submit deposit");
  steps.push(confirmation);
  return steps;
}
export function updateStep(list: ProgressStep[], step: ProgressStep) {
  const index = list.findIndex((s) => s.id === step.id);
  const previous = list[index];
  if (
    previous &&
    previous.status === step.status &&
    previous.description === step.description &&
    previous.label === step.label &&
    previous.link?.href === step.link?.href
  )
    return list;
  if (index >= 0) return list.map((s, i) => (i === index ? step : s));
  // Direct approval is discovered by simulation and comes before the deposit.
  const before = list.findIndex((s) => s.status === "pending");
  return before < 0 ? [...list, step] : [...list.slice(0, before), step, ...list.slice(before)];
}
export function eventStep(event: ExecutionStep, link?: ProgressStep["link"]): ProgressStep {
  return {
    id: event.id ?? event.kind,
    label: event.label,
    status: event.state === "complete" ? "complete" : "active",
    description:
      event.state === "confirming"
        ? "Waiting for confirmation"
        : event.state === "waiting" && event.kind !== "submit"
          ? "Confirm in wallet"
          : undefined,
    link,
  };
}
