import type React from "react";
import type { ReactNode } from "react";
import { useSheet } from "./Sheet.module";
interface ISheet {
  open: boolean;
  onClose: () => void;
  /** Accessible name for the dialog. */
  label: string;
  /** Fill the available height for detail views with a bottom action bar. */
  fillHeight?: boolean;
  children: ReactNode;
}

export const Sheet: React.FC<ISheet> = ({
  open,
  onClose,
  label,
  children,
  fillHeight = false,
}) => {
  const { sheetRef, rendered, exiting, requestClose, finishExit } = useSheet({
    open,
    onClose,
    label,
    children,
  });
  if (!rendered) return null;
  return (
    <div
      className={`fixed inset-0 z-40 flex items-end justify-center ${exiting ? "pointer-events-none" : ""}`}
      aria-hidden={exiting || undefined}
    >
      <button
        type="button"
        aria-label="Close"
        onClick={() => requestClose()}
        data-exiting={exiting ? "true" : undefined}
        className="overlay-scrim absolute inset-0 bg-surface-dark/45 animate-fade-in"
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        data-exiting={exiting ? "true" : undefined}
        onTransitionEnd={finishExit}
        // The dialog is a programmatic focus target, not a control; the next
        // Tab lands on a real control and shows the global focus ring there.
        className={`sheet relative flex w-full max-w-shell flex-col bg-surface-canvas pb-[max(var(--safe-bottom),20px)] shadow-sheet animate-sheet-in focus:outline-none ${fillHeight ? "h-[calc(100dvh-56px)] rounded-t-2xl" : "max-h-[88dvh] rounded-t-sheet"}`}
      >
        <div
          data-sheet-drag-handle
          className="flex shrink-0 cursor-grab justify-center pb-3 pt-3 active:cursor-grabbing"
          aria-hidden="true"
        >
          <span className="h-1 w-10 rounded-full bg-hairline" />
        </div>
        {children}
      </div>
    </div>
  );
};

/** Heading used inside the detail sheets; 18px medium per the design ramp. */
interface ISheetSection {
  title: string;
  children: ReactNode;
}

export const SheetSection: React.FC<ISheetSection> = ({ title, children }) => {
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className="text-18 font-medium leading-25 text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
};

/** Badge pill used for allergens, tags, and status. */
interface ISheetBadge {
  children: ReactNode;
  tone?: "card" | "success" | "danger" | "teal" | "deleted";
}

export const SheetBadge: React.FC<ISheetBadge> = ({
  children,
  tone = "card",
}) => {
  const tones = {
    card: "bg-surface-card text-ink",
    success: "bg-semantic-success text-ink",
    danger: "bg-semantic-error text-ink-on-primary",
    teal: "bg-brand-teal text-ink",
    // The design's "DELETED" pill: grey, spaced, and set in caps.
    deleted: "bg-deleted-badge text-ink-muted uppercase tracking-pill",
  } as const;
  return (
    <span
      className={`inline-flex items-center rounded-pill px-3 py-1 text-label font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
};
