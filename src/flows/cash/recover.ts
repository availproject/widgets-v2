import { ApiError } from "../../api/errors";
import type { SessionBody } from "./api";
import type { Payment } from "./storage";

export function recoverPayment(
  read: () => Payment | undefined,
  account: string,
  destination: SessionBody["destination"],
) {
  try {
    const payment = read();
    if (
      payment &&
      (payment.body.walletAddress.toLowerCase() !== account.toLowerCase() ||
        payment.body.destination.chainId !== destination.chainId ||
        payment.body.destination.token.toLowerCase() !== destination.token.toLowerCase() ||
        payment.asset.chainId !== destination.chainId ||
        payment.asset.token.toLowerCase() !== destination.token.toLowerCase())
    ) {
      throw new Error(
        "Check the payment with the original wallet and destination before continuing.",
      );
    }
    return { payment };
  } catch (reason) {
    return {
      error:
        reason instanceof Error
          ? reason.message
          : "Payment recovery storage is unavailable. Enable site storage before using cash payments.",
    };
  }
}
export function definitiveCreationFailure(error: unknown) {
  return (
    error instanceof ApiError &&
    [
      "ONRAMP_ROUTE_UNAVAILABLE",
      "ONRAMP_AMOUNT_OUT_OF_RANGE",
      "ONRAMP_NO_VALID_QUOTES",
      "ONRAMP_INVALID_CLIENT",
      "ONRAMP_INVALID_REQUEST",
      "ONRAMP_UNSUPPORTED_DESTINATION",
      "ONRAMP_RETURN_URL_NOT_ALLOWED",
    ].includes(error.code)
  );
}
export function paymentError(error: unknown) {
  if (!(error instanceof ApiError)) return undefined;
  if (error.code === "ONRAMP_SESSION_CREATE_OUTCOME_UNKNOWN")
    return "Your provider may have received this request. Check your payment activity with the provider before starting another purchase.";
  if (error.code === "ONRAMP_SESSION_CREATION_IN_PROGRESS")
    return "The provider is creating this payment session. Wait a moment, then recover this same session.";
}
