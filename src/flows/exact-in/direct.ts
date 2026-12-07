import { assertDepositAmount } from "../../compat/deposit-amount";
import { assertDepositDecimals } from "../../compat/deposit-units";
import { type DirectOptions, prepareDirect } from "../../execution/direct";
import { sameToken } from "../funding";
import type { DepositFlowProps } from "../types";
import type { FundingCatalog } from "../useFundingCatalog";
import { type Amounts, inputSources } from "./amounts";
export async function directExactIn(
  props: DepositFlowProps,
  catalog: FundingCatalog,
  amounts: Amounts,
  signal: AbortSignal,
) {
  const dest = props.config.destination;
  if (!dest) return;
  const sources = inputSources(amounts, catalog.balances, dest, catalog.balancesStale);
  const src = sources[0];
  if (
    sources.length !== 1 ||
    src.chainId !== catalog.token.chainId ||
    !sameToken(src.token, dest.token)
  )
    return;
  const direct: DirectOptions = {
    provider: props.provider,
    account: props.account,
    chainId: dest.chainId,
    token: dest.token,
    recipient: dest.recipient,
    amount: BigInt(src.amount ?? "0"),
    call: dest.call,
    gasLimit: dest.gasLimit,
  };
  assertDepositDecimals(catalog.token.decimals, props.config.destinationToken?.decimals);
  assertDepositAmount(direct.amount, catalog.token.decimals, props.config.validation);
  const plan = await prepareDirect({ ...direct, signal });
  if (!plan.gasEstimateComplete)
    throw new Error(
      "The wallet could not estimate the deposit contract call. Ask the app to check the configured gas limit.",
    );
  return direct;
}
