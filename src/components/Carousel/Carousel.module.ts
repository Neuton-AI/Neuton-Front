import {
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";

export function useCarousel({
  index,
  count,
  setIndex,
  setInstant,
}: {
  index: number | null;
  count: number;
  setIndex: (index: number) => void;
  setInstant: (instant: boolean) => void;
}) {
  const swipeStart = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);

  function step(direction: -1 | 1) {
    if (index === null || count === 0) return;
    setIndex(Math.max(0, Math.min(count - 1, index + direction)));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    setInstant(true);
    step(event.key === "ArrowLeft" ? -1 : 1);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    swipeStart.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = swipeStart.current;
    if (!start || start.id !== event.pointerId) return;
    swipeStart.current = null;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) <= 48 || Math.abs(dx) <= Math.abs(event.clientY - start.y))
      return;
    suppressClick.current = true;
    setInstant(false);
    step(dx < 0 ? 1 : -1);
  }

  function onPointerCancel(event: PointerEvent<HTMLDivElement>) {
    if (swipeStart.current?.id === event.pointerId) swipeStart.current = null;
  }

  function onClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (!suppressClick.current || event.detail === 0) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  return {
    step,
    gestures: {
      onKeyDown,
      onPointerDown,
      onPointerUp,
      onPointerCancel,
      onClickCapture,
    },
  };
}
