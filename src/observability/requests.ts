const phases = {
  chains: "initialization",
  tokens: "initialization",
  balances: "balance",
  quote: "quote",
  submit: "execution",
  status: "execution",
  rffs: "history",
  "rffs-external": "history",
} as const;

export interface RequestMetric {
  operation: keyof typeof phases;
  phase: (typeof phases)[keyof typeof phases];
  durationMs: number;
  result: "succeeded" | "failed" | "cancelled";
}

/** Only emit the allowlisted endpoint name. The remaining path may contain a wallet address. */
export function observeFetch(report: (metric: RequestMetric) => void): typeof fetch {
  return async (input, init) => {
    const raw = input instanceof Request ? input.url : input.toString();
    const name = new URL(raw).pathname.split("/api/v1/intent/")[1]?.split("/")[0];
    if (!name || !Object.hasOwn(phases, name)) return fetch(input, init);
    const operation = name as keyof typeof phases;
    const start = performance.now();
    let result: RequestMetric["result"] = "failed";
    try {
      const response = await fetch(input, init);
      if (response.ok) result = "succeeded";
      return response;
    } catch (error) {
      if (init?.signal?.aborted) result = "cancelled";
      throw error;
    } finally {
      // Poll successes are already reflected as progress. A failed poll is actionable.
      if (operation !== "status" || result !== "succeeded") {
        report({
          operation,
          phase: phases[operation],
          durationMs: Math.round(performance.now() - start),
          result,
        });
      }
    }
  };
}
