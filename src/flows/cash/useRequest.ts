import { useCallback, useEffect, useState } from "react";
import { ApiError, widgetError } from "../../api/errors";

type Load<T> = { value?: T; error?: string; code?: string; loading: boolean };
export type Ready<T> = Load<T> & { loading: false };
export async function requestState<T>(request: Promise<T>): Promise<Ready<T>> {
  try {
    return { value: await request, loading: false };
  } catch (error) {
    return {
      error: widgetError(error),
      code: error instanceof ApiError ? error.code : undefined,
      loading: false,
    };
  }
}
export function useRequest<T>(
  load: ((signal: AbortSignal) => Promise<T>) | undefined,
  delayMs = 0,
  initial?: Ready<T>,
) {
  const [retryIndex, setRetryIndex] = useState(0);
  const [result, setResult] = useState<{
    load: typeof load;
    retryIndex: number;
    result: Ready<T>;
  }>();
  const seed = retryIndex === 0 ? initial : undefined;
  useEffect(() => {
    if (!load || seed) return;
    const controller = new AbortController();
    const start = () =>
      requestState(load(controller.signal)).then((result) => {
        if (!controller.signal.aborted) setResult({ load, retryIndex, result });
      });
    const timer = delayMs ? setTimeout(start, delayMs) : undefined;
    if (timer === undefined) void start();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [load, retryIndex, delayMs, seed]);
  const current: Load<T> =
    result?.load === load && result?.retryIndex === retryIndex
      ? result.result
      : { loading: Boolean(load) };
  const retry = useCallback(() => setRetryIndex((value) => value + 1), []);
  return { ...(seed ?? current), retry };
}
