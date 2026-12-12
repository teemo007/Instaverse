// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePolling } from "./usePolling";

let hidden = false;

const setHidden = (value: boolean) => {
  hidden = value;
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
});

afterEach(() => {
  vi.useRealTimers();
});

const flush = () => act(async () => {
  await Promise.resolve();
});

describe("usePolling", () => {
  it("runs immediately and then after each interval", async () => {
    const task = vi.fn().mockResolvedValue(undefined);
    renderHook(() => usePolling(task, 1000));
    await flush();
    expect(task).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("waits for a slow run instead of overlapping it", async () => {
    let finish!: () => void;
    const task = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    renderHook(() => usePolling(task, 1000));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(task).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("pauses while hidden and runs again when visible", async () => {
    const task = vi.fn().mockResolvedValue(undefined);
    renderHook(() => usePolling(task, 1000));
    await flush();
    act(() => setHidden(true));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(task).toHaveBeenCalledTimes(1);
    act(() => setHidden(false));
    await flush();
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("backs off after failures", async () => {
    const task = vi.fn().mockRejectedValue(new Error("down"));
    renderHook(() => usePolling(task, 1000));
    await flush();
    await act(() => vi.advanceTimersByTimeAsync(1999));
    expect(task).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(task).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(3999));
    expect(task).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(task).toHaveBeenCalledTimes(3);
  });

  it("refreshes immediately when the session changes even with a previous request in flight", async () => {
    const task = vi.fn(() => new Promise<void>(() => {}));
    const { rerender } = renderHook(({ sessionKey }) => usePolling(task, 1000, { sessionKey }), {
      initialProps: { sessionKey: "a" },
    });
    rerender({ sessionKey: "b" });
    await flush();
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("stops when disabled", async () => {
    const task = vi.fn().mockResolvedValue(undefined);
    const { rerender } = renderHook(({ enabled }) => usePolling(task, 1000, { enabled }), {
      initialProps: { enabled: true },
    });
    await flush();
    rerender({ enabled: false });
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(task).toHaveBeenCalledTimes(1);
  });
});
