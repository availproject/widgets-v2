import type { Dispatch, SetStateAction } from "react";
import { formatUnits } from "viem";
import { assertDepositAmount } from "../../compat/deposit-amount";
import { assertDepositDecimals } from "../../compat/deposit-units";
import {
  DirectError,
  type DirectOptions,
  executeDirect,
  isNativeToken,
  preflightFunding,
  prepareDirect,
} from "../../execution/direct";
import { recordLocalDeposit } from "../../execution/local-history";
import { receiptUrl } from "../../execution/receipt-url";
import { type ExecutionStep, verifyWallet } from "../../execution/wallet";
import type { DepositFlowProps } from "../types";
import type { CashClient, CashQuote, CashSession, Selection } from "./api";
import { cashCheckoutUrl, openCashWindow } from "./checkout-window";
import { confirmedFunding } from "./funding";
import { cashSymbol, rawCashAmount, returnUrl } from "./model";
import { canDiscardPayment, closedPaymentStatus, definitiveCreationFailure } from "./recover";
import type { Payment, paymentStore } from "./storage";

export interface FundingPreview {
  baseUnits: bigint;
  amount: string;
  gas: bigint;
  complete: boolean;
  target: string;
}
interface Operations {
  preview?: FundingPreview;
  setPreview: (value: FundingPreview | undefined) => void;
  api: CashClient;
  store: ReturnType<typeof paymentStore>;
  persist: (payment: Payment) => void;
  setPayment: Dispatch<SetStateAction<Payment | undefined>>;
  account: DepositFlowProps["account"];
  destination: NonNullable<DepositFlowProps["config"]["destination"]>;
  session?: CashSession;
  payment?: Payment;
  config: DepositFlowProps["config"];
  onAction: DepositFlowProps["onAction"];
  onComplete?: DepositFlowProps["onComplete"];
  explorerUrl?: string;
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
  payment,
  config,
  onAction,
  onComplete,
  explorerUrl,
  direct,
  setStep,
  perform,
}: Operations) {
  const landsAtWallet =
    !destination.call && destination.recipient.toLowerCase() === account.toLowerCase();
  const symbol = (asset: Payment["asset"]) => config.destinationToken?.symbol ?? cashSymbol(asset);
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
      token: saved.asset.token,
      tokenLogo: saved.asset.symbolUrl ?? undefined,
      estimateLabel: saved.estimateLabel,
      chainId: destination.chainId.toString(),
      status: "pending",
    });
    return created;
  }
  function start(selection: Selection, quote: CashQuote) {
    const popup = openCashWindow();
    let handedOff = false;
    return perform("onramp", async (signal) => {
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
      assertDepositDecimals(selection.asset.decimals, config.destinationToken?.decimals);
      const quotedAmount = rawCashAmount(quote.destinationAmount, selection.asset.decimals);
      await verifyWallet({ ...direct(quotedAmount), signal });
      signal.throwIfAborted();
      if (landsAtWallet) {
        assertDepositAmount(quotedAmount, selection.asset.decimals, config.validation);
      } else {
        const plan = await preflightFunding({ ...direct(quotedAmount), signal });
        assertDepositAmount(plan.amount, selection.asset.decimals, config.validation);
      }
      const saved: Payment = {
        key: crypto.randomUUID(),
        asset: selection.asset,
        estimateLabel: `${formatUnits(quotedAmount, selection.asset.decimals)} ${symbol(selection.asset)}`,
        body: {
          ...selection.request,
          provider: quote.provider,
          returnUrl: returnUrl(config.onramp?.returnUrl, window.location.origin),
        },
      };
      store.save(saved);
      onAction("onramp.started");
      let created: CashSession;
      try {
        created = await openSession(saved, signal);
      } catch (reason) {
        if (!signal.aborted && !definitiveCreationFailure(reason)) setPayment(saved);
        throw reason;
      }
      const url = cashCheckoutUrl(created);
      if (url && popup && !popup.closed && !signal.aborted) {
        try {
          popup.location.replace(url);
          handedOff = true;
        } catch {
          // The payment stage exposes the same safe link when a popup is unavailable.
        }
      }
    }).finally(() => {
      if (!handedOff) popup?.close();
    });
  }
  function discard() {
    if (!payment) return;
    return perform("onramp", async (signal) => {
      const latest = payment.sessionId ? await api.status(payment.sessionId, signal) : undefined;
      signal.throwIfAborted();
      const saved = store.read();
      if (saved?.key !== payment.key || !canDiscardPayment(saved, latest))
        throw new Error(
          "This checkout can no longer be reset. Check its status with your provider.",
        );

      store.clear();
      setPayment(undefined);
      const closed = closedPaymentStatus(latest);
      if (latest) {
        recordLocalDeposit(account, {
          id: latest.sessionId,
          kind: "cash",
          chainId: String(destination.chainId),
          status: closed ?? "abandoned",
        });
      }
      if (!closed) onAction("cancel");
    });
  }
  function deposit(prepareOnly = false) {
    if (!payment || !session || payment.confirmed) return;
    void perform("deposit", async (signal) => {
      let saved = store.read();
      if (!saved || saved.key !== payment.key)
        throw new Error("The payment changed in another tab. Reopen the widget.");
      if (saved.confirmed) {
        setPayment(saved);
        return;
      }
      // Resolve decimals again from the provider after a reload. The browser record is only a
      // recovery pointer and must never determine the base-unit amount sent by the wallet.
      const [options, latest] = await Promise.all([
        api.options(saved.body.countryCode, signal),
        api.status(session.sessionId, signal),
      ]);
      if (latest.sessionId !== saved.sessionId || latest.provider !== saved.body.provider)
        throw new Error(
          "The payment service returned a different session. Reopen the original payment.",
        );
      const fundedAsset = options.selection?.cryptoCurrencies.find(
        (asset) =>
          asset.chainId === `EVM_${destination.chainId}` &&
          asset.token.toLowerCase() === destination.token.toLowerCase() &&
          asset.currencyCode === latest.transaction?.destinationCurrencyCode,
      );
      if (!fundedAsset)
        throw new Error(
          "The provider cannot verify the funded asset. Check the payment reference before depositing.",
        );
      assertDepositDecimals(fundedAsset.decimals, config.destinationToken?.decimals);
      const delivery = await confirmedFunding({ ...direct(0n), signal }, latest, fundedAsset);
      const { amount } = delivery;
      const receivedLabel = `${formatUnits(amount, fundedAsset.decimals)} ${fundedAsset.name}`;
      const historyAmount = (value: bigint) =>
        `${formatUnits(value, fundedAsset.decimals)} ${symbol(fundedAsset)}`;
      if (saved.fundingHash !== delivery.hash) {
        saved = {
          ...saved,
          fundingHash: delivery.hash,
          receivedLabel,
          directNativeReceipt: isNativeToken(fundedAsset.token),
        };
        persist(saved);
        onAction("onramp.funded");
      }
      if (landsAtWallet) {
        assertDepositAmount(amount, fundedAsset.decimals, config.validation);
        persist({ ...saved, confirmed: delivery.hash });
        recordLocalDeposit(account, {
          id: session.sessionId,
          chainId: fundedAsset.chainId,
          token: fundedAsset.token,
          tokenLogo: fundedAsset.symbolUrl ?? undefined,
          kind: "cash",
          status: "confirmed",
          hash: delivery.hash,
          amountLabel: historyAmount(amount),
        });
        onAction("deposit.confirmed");
        onComplete?.(receiptUrl(explorerUrl, delivery.hash));
        return;
      }
      if (!preview && !saved.deposit?.transactions.deposit) {
        const plan = await prepareDirect({ ...direct(amount), signal });
        assertDepositAmount(plan.amount, fundedAsset.decimals, config.validation);
        setPreview({
          baseUnits: plan.amount,
          amount: `${formatUnits(plan.amount, fundedAsset.decimals)} ${fundedAsset.name}`,
          gas: plan.requiredGas,
          complete: plan.gasEstimateComplete,
          target: plan.deposit.to,
        });
        return;
      }
      if (prepareOnly) return;
      let current = saved;
      onAction("deposit.started");
      const hash = await executeDirect({
        ...direct(amount),
        signal,
        checkpoint: saved.deposit,
        reviewedAmount: preview?.baseUnits,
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
              token: fundedAsset.token,
              tokenLogo: fundedAsset.symbolUrl ?? undefined,
              kind: "cash",
              status: "pending",
              hash: value.hash,
            });
        },
      }).catch((reason) => {
        if (reason instanceof DirectError && reason.reason === "estimate") setPreview(undefined);
        throw reason;
      });
      persist({ ...current, confirmed: hash });
      recordLocalDeposit(account, {
        id: session.sessionId,
        chainId: destination.chainId.toString(),
        token: fundedAsset.token,
        tokenLogo: fundedAsset.symbolUrl ?? undefined,
        kind: "cash",
        status: "confirmed",
        hash,
        amountLabel: historyAmount(preview?.baseUnits ?? amount),
      });
      onAction("deposit.confirmed");
      onComplete?.(receiptUrl(explorerUrl, hash));
    });
  }

  return { openSession, start, deposit, discard };
}
