import { useCallback, useEffect, useRef, useState } from 'react';
import { copyToClipboard } from '@/infrastructure/browser/clipboard';

/**
 * DRY clipboard hook with automatic timer cleanup on unmount (prevents memory leaks).
 */
export function useCopyFeedback(
  onNotify?: (message: string) => void,
  resetDelayMs = 2000
) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copy = useCallback(
    async (id: string, value: string, successLabel?: string): Promise<boolean> => {
      const ok = await copyToClipboard(value);
      if (ok) {
        setCopiedId(id);
        if (successLabel) {
          onNotify?.(`${successLabel} kopyalandı.`);
        }
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
        }
        timerRef.current = window.setTimeout(() => {
          setCopiedId((prev) => (prev === id ? null : prev));
          timerRef.current = null;
        }, resetDelayMs);
      } else {
        onNotify?.('Pano erişimi engellendi; metni manuel kopyalayabilirsiniz.');
      }
      return ok;
    },
    [onNotify, resetDelayMs]
  );

  return { copiedId, copy };
}
