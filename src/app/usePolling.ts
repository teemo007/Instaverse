import { useEffect, useRef } from "react";

const MAX_BACKOFF_MS = 60_000;

interface PollingOptions {
  enabled?: boolean;
  sessionKey?: string;
}

// Runs `task` now and then every `intervalMs` after the previous run settles,
// so requests never overlap. Pauses while the tab is hidden and runs again as
// soon as it is visible. A rejected task doubles the delay, up to one minute.
export const usePolling = (
  task: (signal: AbortSignal) => Promise<unknown>,
  intervalMs: number,
  { enabled = true, sessionKey }: PollingOptions = {},
): void => {
  const taskRef = useRef(task);
  useEffect(() => {
    taskRef.current = task;
  });

  useEffect(() => {
    if (!enabled) return undefined;

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let stopped = false;
    let failures = 0;

    const schedule = () => {
      clearTimeout(timer);
      if (stopped || document.hidden) return;
      const delay = failures
        ? Math.min(intervalMs * 2 ** failures, Math.max(MAX_BACKOFF_MS, intervalMs))
        : intervalMs;
      timer = setTimeout(() => void run(), delay);
    };

    const run = async () => {
      if (running || stopped || document.hidden) return;
      running = true;
      try {
        await taskRef.current(controller.signal);
        failures = 0;
      } catch {
        failures += 1;
      } finally {
        running = false;
      }
      schedule();
    };

    const onVisibilityChange = () => {
      if (document.hidden) clearTimeout(timer);
      else void run();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    void run();

    return () => {
      stopped = true;
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [enabled, intervalMs, sessionKey]);
};
