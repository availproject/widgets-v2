import { useCallback, useEffect, useState } from "react";
import { ApiError, widgetError } from "../../api/errors";

type Load<T> = { value?: T; error?: string; code?: string; loading: boolean };
export function useRequest<T>(
  load: ((signal: AbortSignal) => Promise<T>) | undefined,
  delayMs = 0,
) {
  const [retryIndex, setRetryIndex] = useState(0);
  const [result, setResult] = useState<{
    load: typeof load;
    retryIndex: number;
    result: Load<T>;
  }>();
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    const start = () =>
      load(controller.signal).then(
        (value) => {
          if (!controller.signal.aborted)
            setResult({ load, retryIndex, result: { value, loading: false } });
        },
        (error) => {
          if (!controller.signal.aborted)
            setResult({
              load,
              retryIndex,
              result: {
                error: widgetError(error),
                code: error instanceof ApiError ? error.code : undefined,
                loading: false,
              },
            });
        },
      );
    const timer = delayMs ? setTimeout(start, delayMs) : undefined;
    if (timer === undefined) void start();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [load, retryIndex, delayMs]);
  const current =
    result?.load === load && result?.retryIndex === retryIndex
      ? result.result
      : { loading: Boolean(load) };
  const retry = useCallback(() => setRetryIndex((value) => value + 1), []);
  return { ...current, retry };
}
