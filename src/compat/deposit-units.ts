export function assertDepositDecimals(observed: number, configured?: number) {
  if (configured !== undefined && configured !== observed)
    throw new Error(
      "The destination token precision differs from the host configuration. Ask the app to check its token settings.",
    );
}
