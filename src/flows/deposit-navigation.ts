import { isWalletRejection } from "../api/errors";
import { createStore } from "../store";

export type FundingMethod = "wallet" | "cash";
type Page = "home" | FundingMethod | "history";
interface Navigation {
  page: Page;
  method?: FundingMethod;
  opening: boolean;
  message?: string;
}

export function fundingPage(page: Page, connected: boolean, cashEnabled = false): Page {
  return !connected || (page === "cash" && !cashEnabled) ? "home" : page;
}

export function createDepositNavigation(initial: Page) {
  const state = createStore<Navigation>({ page: initial, opening: false });
  let revision = 0;

  function navigate(page: Page = "home", method?: FundingMethod) {
    revision++;
    state.set({ page, method, opening: false });
  }

  async function choose(
    method: FundingMethod,
    connected: boolean,
    open: (() => void | Promise<void>) | undefined,
    onSelect: (method: FundingMethod) => void,
    onFailure: (message: string) => void,
  ) {
    if (state.getSnapshot().opening) return;
    onSelect(method);
    if (connected) {
      navigate(method, method);
      return;
    }
    if (!open) {
      const message =
        "Wallet connection is unavailable here. Connect your wallet in the host app to continue.";
      state.set({ page: method, method, opening: false, message });
      onFailure(message);
      return;
    }
    const attempt = ++revision;
    // The page records the intended destination; the picker remains visible until the provider confirms an account.
    state.set({ page: method, method, opening: true });
    try {
      await open();
      if (attempt === revision) state.set({ page: method, method, opening: false });
    } catch (error) {
      if (attempt !== revision) return;
      if (isWalletRejection(error)) {
        navigate("home", method);
      } else {
        const message = "Could not connect your wallet. Try opening the wallet again.";
        state.set({ page: "home", method, opening: false, message });
        onFailure(message);
      }
    }
  }

  function connected() {
    // The account may arrive before the host's popup promise settles.
    const current = state.getSnapshot();
    revision++;
    if (current.opening || current.message)
      state.set({ ...current, opening: false, message: undefined });
  }
  function invalidate() {
    revision++;
  }
  return { state, navigate, choose, connected, invalidate };
}
