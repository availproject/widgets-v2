import type { Dispatch, SetStateAction } from "react";
import { formatUnits } from "viem";
import {
  type DirectOptions,
  executeDirect,
  preflightFunding,
  prepareDirect,
} from "../../execution/direct";
import { recordLocalDeposit } from "../../execution/local-history";
import type { ExecutionStep } from "../../execution/wallet";
import type { DepositFlowProps } from "../types";
import type { CashClient, CashQuote, CashSession } from "./api";
import type { Selection } from "./CashForm";
import { rawCashAmount, returnUrl, settledAmount } from "./model";
import { definitiveCreationFailure } from "./recover";
import type { Payment, paymentStore } from "./storage";

export interface FundingPreview {
  amount: string;
  gas: bigint;
  complete: boolean;
  target: string;
}
interface Operations {
  preview?: FundingPreview;
  setPreview: (value: FundingPreview) => void;
  api: CashClient;
  store: ReturnType<typeof paymentStore>;
  persist: (payment: Payment) => void;
  setPayment: Dispatch<SetStateAction<Payment | undefined>>;
  account: DepositFlowProps["account"];
  destination: NonNullable<DepositFlowProps["config"]["destination"]>;
  session?: CashSession;
  selection?: Selection;
  payment?: Payment;
  config: DepositFlowProps["config"];
  onAction: DepositFlowProps["onAction"];
  direct: (amount: bigint) => DirectOptions;
  setStep: (step: ExecutionStep) => void;
  perform: (
    stage: "onramp" | "deposit",
    run: (signal: AbortSignal) => Promise<void>,
  ) => Promise<void>;
}
export function paymentActions({
  api,
  store,
  persist,
  setPayment,
  preview,
  setPreview,
  account,
  destination,
  session,
  selection,
  payment,
  config,
  onAction,
  direct,
  setStep,
  perform,
}: Operations) {
  async function openSession(saved: Payment, signal: AbortSignal) {
    let created: Awaited<ReturnType<typeof api.create>>;
    try {
      created = await api.create(saved.body, saved.key, signal);
    } catch (reason) {
      if (definitiveCreationFailure(reason)) {
        store.clear();
        setPayment(undefined);
      }
      throw reason;
    }
    persist({ ...saved, sessionId: created.sessionId });
    recordLocalDeposit(account, {
      id: created.sessionId,
      kind: "cash",
      chainId: destination.chainId.toString(),
      status: "pending",
    });
  }
  function start(quote: CashQuote) {
    if (!selection) return;
    void perform("onramp", async (signal) => {
      const prior = store.read();
      if (prior) {
        setPayment(prior);
        return;
      }
      if (
        quote.destination.chainId !== selection.asset.chainId ||
        quote.destination.token.toLowerCase() !== selection.asset.token.toLowerCase() ||
        quote.destinationCurrencyCode !== selection.asset.currencyCode
      )
        throw new Error("The payment quote changed its destination. Refresh prices.");
      await preflightFunding({
        ...direct(rawCashAmount(quote.destinationAmount, selection.asset.decimals)),
        signal,
      });
      const saved: Payment = {
        key: crypto.randomUUID(),
        asset: selection.asset,
        body: {
          ...selection.request,
          provider: quote.provider,
          returnUrl: returnUrl(config.onramp?.returnUrl, window.location.origin),
        },
      };
      persist(saved);
      onAction("onramp.started");
      await openSession(saved, signal);
    });
  }
  function deposit() {
    if (!payment || !session || payment.confirmed) return;
    void perform("deposit", async (signal) => {
      const saved = store.read();
      if (!saved || saved.key !== payment.key)
        throw new Error("The payment changed in another tab. Reopen the widget.");
      if (saved.confirmed) {
        setPayment(saved);
        return;
      }
      // Resolve decimals again from the provider after a reload. The browser record is only a
      // recovery pointer and must never determine the base-unit amount sent by the wallet.
      const options = await api.options(saved.body.countryCode, signal);
      const fundedAsset = options.selection?.cryptoCurrencies.find(
        (asset) =>
          asset.chainId === `EVM_${destination.chainId}` &&
          asset.token.toLowerCase() === destination.token.toLowerCase() &&
          asset.currencyCode === session.transaction?.destinationCurrencyCode,
      );
      if (!fundedAsset)
        throw new Error(
          "The provider cannot verify the funded asset. Check the payment reference before depositing.",
        );
      const amount = settledAmount(session, fundedAsset, account);
      if (!preview && !saved.deposit) {
        const plan = await prepareDirect({ ...direct(amount), signal });
        setPreview({
          amount: `${formatUnits(plan.amount, fundedAsset.decimals)} ${fundedAsset.name}`,
          gas: plan.requiredGas,
          complete: plan.gasEstimateComplete,
          target: plan.deposit.to,
        });
        return;
      }
      let current = saved;
      onAction("deposit.started");
      const hash = await executeDirect({
        ...direct(amount),
        signal,
        checkpoint: saved.deposit,
        saveCheckpoint(snapshot) {
          current = { ...current, deposit: snapshot };
          persist(current);
        },
        onStep(value) {
          setStep(value);
          if (value.kind === "deposit" && value.hash)
            recordLocalDeposit(account, {
              id: session.sessionId,
              chainId: destination.chainId.toString(),
              kind: "cash",
              status: "pending",
              hash: value.hash,
            });
        },
      });
      persist({ ...current, confirmed: hash });
      recordLocalDeposit(account, {
        id: session.sessionId,
        chainId: destination.chainId.toString(),
        kind: "cash",
        status: "confirmed",
        hash,
        amountLabel: `Funded ${session.transaction?.destinationAmount} ${fundedAsset.name}`,
      });
      onAction("deposit.confirmed");
    });
  }

  return { openSession, start, deposit };
}
