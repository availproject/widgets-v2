import { useState } from "react";
import { BalanceFreshness } from "../../ui/BalanceFreshness";
import type { DepositFlowProps } from "../types";
import { useFundingCatalog } from "../useFundingCatalog";
import { FundingPicker } from "./FundingPicker";
import { SpendEditor } from "./SpendEditor";

export default function ExactIn(props: DepositFlowProps) {
  const [firstSource, setFirstSource] = useState<string>();
  const { catalog, error, retry, balanceStatus, refreshBalances, observeBalances } =
    useFundingCatalog(props);
  if (!firstSource || !catalog)
    return (
      <FundingPicker
        screen
        account={props.account}
        catalog={catalog}
        ids={[]}
        loading={!catalog && !error}
        error={catalog?.walletOnly ? balanceStatus.error : error}
        onRetry={retry}
        onObserve={observeBalances}
        onChain={() => props.onAction("chain.selected")}
        onSelect={(id) => {
          setFirstSource(id);
          props.onAction("token.selected");
          props.onAction("sources.changed");
        }}
        onBack={props.onBack}
        onClose={props.onClose ?? props.onBack}
      />
    );
  return (
    <SpendEditor
      props={props}
      catalog={catalog}
      balanceIssue={Boolean(balanceStatus.error || balanceStatus.partial || balanceStatus.stale)}
      firstSource={firstSource}
      onChooseFirst={() => setFirstSource(undefined)}
      freshness={
        <BalanceFreshness
          status={balanceStatus}
          onRefresh={refreshBalances}
          onObserve={observeBalances}
        />
      }
    />
  );
}
