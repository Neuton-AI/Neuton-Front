import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { MOTION_EXIT_MS } from "@/lib/motion";
import { usePresence } from "@/lib/usePresence";
import { useSheetDrag } from "./useSheetDrag";
type Props = {
  open: boolean;
  onClose: () => void;
  /** Accessible name for the dialog. */
  label: string;
  children: ReactNode;
};
export function useSheet({ open, onClose }: Props) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeAction = useRef(onClose);
  useEffect(() => { closeAction.current = onClose; }, [onClose]);
  const { rendered, exiting, requestClose, finishExit } = usePresence(
    open,
    MOTION_EXIT_MS.sheet,
  );
  const close = useCallback(
    () => requestClose(() => closeAction.current()),
    [requestClose],
  );
  const active = open && rendered && !exiting;
  useSheetDrag(sheetRef, active, close);

  useEffect(() => {
    if (!active) return;

    // Put focus on the dialog itself so assistive tech announces the sheet and
    // the user starts tabbing from the top, not from the page behind it.
    const trigger = document.activeElement;
    sheetRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      // A nested native modal owns Escape and Tab while it is in the top layer.
      if (event.target instanceof Element && event.target.closest("dialog[open]")) return;
      if (event.key === "Escape") {
        close();
        return;
      }
      // Keep focus inside the sheet while it owns the screen.
      if (event.key !== "Tab" || !sheetRef.current) return;
      const focusable = sheetRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), textarea, select, [tabindex]:not([tabindex="-1"])',
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (!first || !last) {
        // Nothing tabbable inside: keep focus on the dialog container.
        if (active === sheetRef.current) event.preventDefault();
        return;
      }
      if (!sheetRef.current.contains(active)) {
        // Focus escaped to the scrim or the page behind: pull it back in.
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && (active === first || active === sheetRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    // Preserve the scroll position so the list behind the sheet does not jump.
    const scrollY = window.scrollY;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.scrollTo(0, scrollY);

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      // Route-level sheets unmount their trigger during navigation, so only
      // restore when the element is still on the page.
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, [active, close]);
  return { sheetRef, rendered, exiting, requestClose: close, finishExit };
}
export type SheetModel = ReturnType<typeof useSheet>;

export function useSheetClose(fallback: string) {
  const navigate = useNavigate();
  return useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === "number" && idx > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  }, [navigate, fallback]);
}
