import { renderHookWithProviders } from '@/test/render';
import { act } from '@testing-library/react';
import type { TransitionEvent } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { usePresence } from './usePresence';

afterEach(() => {
  vi.useRealTimers();
});

it('keeps content mounted during exit, invokes the close callback once, and ignores duplicate requests', async () => {
  vi.useFakeTimers();
  const onClosed = vi.fn();
  const { result } = renderHookWithProviders(
    ({ open }: { open: boolean }) => usePresence(open, 220),
    { initialProps: { open: true } },
  );

  expect(result.current.rendered).toBe(true);
  expect(result.current.exiting).toBe(false);

  act(() => result.current.requestClose(onClosed));
  expect(result.current.rendered).toBe(true);
  expect(result.current.exiting).toBe(true);
  act(() => result.current.requestClose(onClosed));

  await act(() => vi.advanceTimersByTimeAsync(219));
  expect(result.current.rendered).toBe(true);
  expect(onClosed).not.toHaveBeenCalled();

  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(result.current.rendered).toBe(false);
  expect(result.current.exiting).toBe(false);
  expect(onClosed).toHaveBeenCalledTimes(1);
});

it('finishes on a current-target transitionend and ignores bubbled events', async () => {
  vi.useFakeTimers();
  const onClosed = vi.fn();
  const { result } = renderHookWithProviders(
    ({ open }: { open: boolean }) => usePresence(open, 220),
    { initialProps: { open: true } },
  );
  act(() => result.current.requestClose(onClosed));

  const target = {} as HTMLElement;
  const bubbled = { target: {} as HTMLElement, currentTarget: target } as unknown as TransitionEvent<HTMLElement>;
  const current = { target, currentTarget: target } as unknown as TransitionEvent<HTMLElement>;

  act(() => result.current.finishExit(bubbled));
  expect(result.current.rendered).toBe(true);
  act(() => result.current.finishExit(current));
  expect(result.current.rendered).toBe(false);
  expect(onClosed).toHaveBeenCalledTimes(1);

  await act(() => vi.advanceTimersByTimeAsync(220));
  expect(onClosed).toHaveBeenCalledTimes(1);
});

it('exits on a parent-driven close and cancels dismissal if reopened', async () => {
  vi.useFakeTimers();
  const { result, rerender } = renderHookWithProviders(
    ({ open }: { open: boolean }) => usePresence(open, 120),
    { initialProps: { open: true } },
  );

  rerender({ open: false });
  expect(result.current.rendered).toBe(true);
  expect(result.current.exiting).toBe(true);

  rerender({ open: true });
  expect(result.current.rendered).toBe(true);
  expect(result.current.exiting).toBe(false);

  await act(() => vi.advanceTimersByTimeAsync(120));
  expect(result.current.rendered).toBe(true);

  rerender({ open: false });
  await act(() => vi.advanceTimersByTimeAsync(120));
  expect(result.current.rendered).toBe(false);
});

it('clears its fallback timer on unmount without firing the close callback', async () => {
  vi.useFakeTimers();
  const onClosed = vi.fn();
  const { result, unmount } = renderHookWithProviders(
    ({ open }: { open: boolean }) => usePresence(open, 100),
    { initialProps: { open: true } },
  );
  act(() => result.current.requestClose(onClosed));
  unmount();
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(onClosed).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
