import { useEffect, useState } from "react";
import { widgetError } from "../../api/errors";

type Load<T> = { value?: T; error?: string; loading: boolean };
export function useRequest<T>(load: ((signal: AbortSignal) => Promise<T>) | undefined) {
  const [retryIndex, setRetryIndex] = useState(0);
  const [result, setResult] = useState<{
    load: typeof load;
    retryIndex: number;
    result: Load<T>;
  }>();
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    load(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted)
          setResult({ load, retryIndex, result: { value, loading: false } });
      },
      (error) => {
        if (!controller.signal.aborted)
          setResult({ load, retryIndex, result: { error: widgetError(error), loading: false } });
      },
    );
    return () => controller.abort();
  }, [load, retryIndex]);
  const current =
    result?.load === load && result?.retryIndex === retryIndex
      ? result.result
      : { loading: Boolean(load) };
  return { ...current, retry: () => setRetryIndex((value) => value + 1) };
}
