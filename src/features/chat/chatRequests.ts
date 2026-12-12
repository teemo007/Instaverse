// Each RTK request has a unique requestId. The middleware owns its lifetime so
// revoking a conversation can cancel even a history fetch on an unmounted page.
const controllers = new Map<string, AbortController>();

export function startChatRequest(requestId: string): void {
  controllers.set(requestId, new AbortController());
}

export function chatSignal(requestId: string, thunkSignal: AbortSignal): AbortSignal {
  const controller = controllers.get(requestId);
  if (!controller) return thunkSignal;
  if (thunkSignal.aborted) controller.abort();
  else thunkSignal.addEventListener("abort", () => controller.abort(), { once: true });
  return controller.signal;
}

export function finishChatRequest(requestId: string, cancel = false): void {
  if (cancel) controllers.get(requestId)?.abort();
  controllers.delete(requestId);
}
