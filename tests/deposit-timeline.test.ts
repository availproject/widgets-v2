import { expect, it } from "vitest";
import type { Quote } from "../src/api/types";
import {
  depositConfirmationStep,
  eventStep,
  pendingSteps,
  updateStep,
} from "../src/flows/deposit-timeline";

it("tracks separate approvals and permits on the same chain and updates the original submit row", () => {
  const token = `0x${"ab".repeat(20)}`;
  const quote = {
    input: [
      { chainId: "EVM_1", tokenAddress: token, tokenSymbol: "USDT" },
      { chainId: "EVM_10", tokenAddress: token, tokenSymbol: "USDC" },
    ],
    allowances: [
      { deficit: "2", authorizationType: "approval" },
      { deficit: "0" },
      { deficit: "3", authorizationType: "approval" },
    ],
    submitRequirements: {
      requiredSignatures: [
        { kind: "intent" },
        { kind: "sourceApproval", chainId: 1, tokenAddress: token },
        { kind: "sourceApproval", chainId: 10, tokenAddress: token },
      ],
    },
    nativeTransactions: [{ sourceIndex: 4 }],
  } as unknown as Quote;
  const confirmation = depositConfirmationStep("USDC", "Aave");
  const plan = pendingSteps(quote, confirmation);
  expect(plan.map((s) => s.id)).toEqual([
    "approval-0",
    "approval-2",
    "intent",
    "permit-1",
    "permit-2",
    "native-4",
    "submit",
    "status",
  ]);
  expect(plan.find((s) => s.id === "permit-1")?.label).toBe("Sign USDT spending permission");
  expect(plan.find((s) => s.id === "permit-2")?.label).toBe("Sign USDC spending permission");
  expect(plan.at(-1)).toBe(confirmation);
  const waiting = updateStep(
    plan,
    eventStep({ kind: "submit", label: "Submit the signed deposit", state: "waiting" }),
  );
  const done = updateStep(
    waiting,
    eventStep({ kind: "submit", label: "Deposit submitted", state: "complete" }),
  );
  expect(done.map((s) => s.id)).toEqual(plan.map((s) => s.id));
  expect(done.find((s) => s.id === "submit")?.status).toBe("complete");
  expect(updateStep(done, { ...confirmation, status: "active" }).at(-1)).toEqual({
    id: "status",
    label: "Depositing USDC to Aave",
    description: "Waiting for deposit confirmation",
    status: "active",
  });
});

it("omits the destination app when the host does not name it", () => {
  expect(depositConfirmationStep("USDC", " ").label).toBe("Depositing USDC");
  expect(depositConfirmationStep().label).toBe("Depositing");
});

it("inserts the direct approval discovered by the wallet before the destination transfer", () => {
  const discovered = eventStep({
    id: "approval",
    kind: "approval",
    label: "Approve",
    state: "confirming",
  });
  const steps = updateStep(pendingSteps(), discovered);
  expect(steps.map((s) => s.id)).toEqual(["approval", "deposit"]);
  expect(updateStep(steps, discovered)).toBe(steps);
  expect(steps[0].description).toContain("confirmation");
});
