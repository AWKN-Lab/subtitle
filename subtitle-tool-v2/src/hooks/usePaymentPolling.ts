import { useRef, useCallback } from "react";
import { paymentService, OrderStatus } from "../services/paymentService";

interface UsePaymentPollingOptions {
  onPaid?: (orderStatus: OrderStatus) => void;
  onExpired?: () => void;
  onError?: (error: Error) => void;
}

const POLL_INTERVAL_MS = 1000;
const POLL_TIMEOUT_MS = 5 * 60 * 1000;

export function usePaymentPolling(options: UsePaymentPollingOptions = {}) {
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopPolling = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const startPolling = useCallback(
    (outTradeNo: string) => {
      stopPolling();

      const startTime = Date.now();

      timerRef.current = setInterval(async () => {
        try {
          const orderStatus = await paymentService.queryOrder(outTradeNo);

          if (orderStatus.status === "paid") {
            stopPolling();
            options.onPaid?.(orderStatus);
            return;
          }

          if (orderStatus.status === "expired" || orderStatus.status === "refunded") {
            stopPolling();
            options.onExpired?.();
            return;
          }

          if (Date.now() - startTime > POLL_TIMEOUT_MS) {
            stopPolling();
            options.onExpired?.();
          }
        } catch (err) {
          options.onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      }, POLL_INTERVAL_MS);

      timeoutRef.current = setTimeout(() => {
        stopPolling();
        options.onExpired?.();
      }, POLL_TIMEOUT_MS);
    },
    [options, stopPolling]
  );

  return { startPolling, stopPolling };
}
