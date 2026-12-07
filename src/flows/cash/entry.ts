import { lazyDepositFlow } from "../types";
export const cashFlow = lazyDepositFlow(() => import("./CashFlow"));
