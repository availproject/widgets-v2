export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly errorId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isWalletRejection(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && "code" in error && Number(error.code) === 4001
  );
}

export function widgetError(error: unknown): string {
  if (isWalletRejection(error))
    return "You declined the wallet request. Review the details and try again when ready.";
  if (error instanceof ApiError) {
    if (error.status === 429) return "The service is busy. Wait a moment and try again.";
    if (error.status >= 500)
      return "The service could not complete this request. Try again shortly.";
    if (error.status === 401 || error.status === 403)
      return "This app could not access the service. Contact the app operator.";
  }
  return error instanceof Error
    ? error.message
    : "Something interrupted the request. Check your connection and try again.";
}
