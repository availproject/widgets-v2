import { lazyDepositFlow } from "../types";

export const exactOutFlow = lazyDepositFlow(() => import("./ExactOut"));
