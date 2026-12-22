import { useCallback, useEffect, useRef, useState, type TransitionEvent } from 'react';

export function usePresence(open: boolean, exitDurationMs: number) {
  const [rendered, setRendered] = useState(open);
  const [exiting, setExiting] = useState(false);
  const renderedRef = useRef(open);
  const exitingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitCallbackRef = useRef<(() => void) | null>(null);
  const previousOpenRef = useRef(open);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const finishExit = useCallback(
    (event?: TransitionEvent<HTMLElement>) => {
      if (event && event.target !== event.currentTarget) return;
      if (!exitingRef.current) return;
      clearTimer();
      exitingRef.current = false;
      renderedRef.current = false;
      const callback = exitCallbackRef.current;
      exitCallbackRef.current = null;
      setExiting(false);
      setRendered(false);
      callback?.();
    },
    [clearTimer],
  );

  const beginExit = useCallback(
    (callback?: () => void) => {
      if (!renderedRef.current || exitingRef.current) return;
      exitingRef.current = true;
      exitCallbackRef.current = callback ?? null;
      setExiting(true);
      clearTimer();
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        finishExit();
      }, exitDurationMs);
    },
    [clearTimer, exitDurationMs, finishExit],
  );

  const requestClose = useCallback(
    (onClosed?: () => void) => {
      beginExit(onClosed);
    },
    [beginExit],
  );

  useEffect(() => {
    const wasOpen = previousOpenRef.current;
    previousOpenRef.current = open;
    if (open) {
      clearTimer();
      exitingRef.current = false;
      exitCallbackRef.current = null;
      renderedRef.current = true;
      setExiting(false);
      setRendered(true);
      return;
    }
    if (wasOpen && renderedRef.current && !exitingRef.current) {
      beginExit();
    }
  }, [open, beginExit, clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  return { rendered, exiting, requestClose, finishExit };
}

export type PresenceModel = ReturnType<typeof usePresence>;
