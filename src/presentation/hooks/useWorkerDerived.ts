import { startTransition, useEffect, useState } from 'react';

/**
 * Executes an async compute task (offloaded to the dedicated Web Worker) and commits
 * results inside React's startTransition so the main UI thread remains responsive.
 * Automatically ignores stale responses when inputs change rapidly.
 */
export function useWorkerDerived<T>(
  task: () => Promise<T>,
  deps: readonly unknown[],
  initialValue: T
): T {
  const [data, setData] = useState<T>(initialValue);

  useEffect(() => {
    let cancelled = false;
    void task()
      .then((result) => {
        if (!cancelled) {
          startTransition(() => setData(result));
        }
      })
      .catch(() => {
        // Errors are already logged by WorkerComputeEngine
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return data;
}
