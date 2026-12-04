import { requestDepositQuote } from "../quote";
import type { DepositFlowProps } from "../types";
import type { FundingCatalog } from "../useFundingCatalog";
import { type Amounts, inputSources } from "./amounts";
export async function quoteExactIn(
  props: DepositFlowProps,
  catalog: FundingCatalog,
  amounts: Amounts,
  signal: AbortSignal,
) {
  const dest = props.config.destination;
  if (!dest) throw new Error("Configure a deposit destination first.");
  const selected = inputSources(amounts, catalog.balances, dest);
  const quote = await requestDepositQuote(
    props.client,
    {
      sender: props.account,
      recipient: dest.recipient,
      tradeType: "exactInput",
      input: selected,
      output: { chainId: catalog.token.chainId, token: catalog.token.address },
    },
    props.config,
    props.account,
    signal,
  );
  const key = (chain: string, token: string) => chain + ":" + token.toLowerCase();
  const wanted = new Map(selected.map((s) => [key(s.chainId, s.token), BigInt(s.amount ?? "0")]));
  for (const source of quote.input) {
    const id = key(source.chainId, source.tokenAddress);
    if (wanted.get(id) !== BigInt(source.amount))
      throw new Error(
        "The quote changed a selected source amount. Review your selection and try again.",
      );
    wanted.delete(id);
  }
  if (wanted.size)
    throw new Error(
      "The quote omitted a selected asset. Remove the unavailable asset before continuing.",
    );
  return quote;
}
