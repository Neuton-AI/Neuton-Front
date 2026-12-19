import type React from "react";
import { IconClose, IconWarning } from "@/components/icons";
import type { ReactNode } from "react";
import { useConfirmDialog } from "./ConfirmDialog.module";
interface IConfirmDialog {
  open: boolean;
  /** Question shown as the dialog heading, e.g. "Delete this order?". */
  title: string;
  /** Consequence of confirming, in the caller's own words. */
  description: ReactNode;
  /** Label of the destructive action. Callers own the wording, so it can be
   *  truthful about a soft delete instead of always warning "forever". */
  confirmLabel: string;
  cancelLabel?: string;
  variant?: "destructive" | "standard";
  confirmTone?: "danger";
  pending?: boolean;
  confirmDisabled?: boolean;
  feedback?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<IConfirmDialog> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  variant = "destructive",
  confirmTone,
  pending = false,
  confirmDisabled = false,
  feedback,
  onConfirm,
  onCancel,
}) => {
  const { dialogRef, cancelRef, rendered, exiting, requestCancel, finishExit } =
    useConfirmDialog({
      open,
      title,
      description,
      confirmLabel,
      cancelLabel,
      pending,
      onConfirm,
      onCancel,
    });
  if (!rendered) return null;
  const standard = variant === "standard";
  const surfaceClass = standard ? "bg-surface-canvas" : "bg-white";
  const titleClass = standard ? "font-display text-28 font-semibold" : "text-20 font-bold";
  let confirmClass = "bg-semantic-error text-white hover:bg-semantic-danger-hover";
  if (standard) confirmClass = "bg-brand-primary text-ink hover:bg-brand-primary/90";
  if (confirmTone === "danger") confirmClass = "bg-semantic-danger text-white hover:bg-semantic-danger-hover";
  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-6 ${exiting ? "pointer-events-none" : ""}`}
      aria-hidden={exiting || undefined}
    >
      <button
        type="button"
        aria-label={standard ? undefined : "Close"}
        aria-hidden={standard ? true : undefined}
        tabIndex={standard ? -1 : undefined}
        onClick={() => requestCancel()}
        data-exiting={exiting ? "true" : undefined}
        className="overlay-scrim absolute inset-0 bg-surface-dark/45 animate-fade-in"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-description"
        aria-busy={pending}
        data-exiting={exiting ? "true" : undefined}
        onTransitionEnd={finishExit}
        className={`dialog-panel relative flex max-h-[calc(100dvh-48px)] w-full max-w-dialog flex-col gap-4 rounded-dialog border border-hairline p-6 shadow-dialog ${surfaceClass}`}
      >
        {!standard && (
          <span className="flex h-11 w-11 items-center justify-center rounded-pill bg-semantic-warning-soft text-ink">
            <IconWarning className="h-5.5 w-5.5" />
          </span>
        )}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <h2 id="confirm-dialog-title" className={`leading-1.2 text-ink ${titleClass}`}>{title}</h2>
            {standard && (
              <button type="button" aria-label="Close confirmation" onClick={() => requestCancel()} disabled={pending}
                className="pressable flex size-9 shrink-0 items-center justify-center rounded-pill bg-surface-card text-ink">
                <IconClose className="size-4" />
              </button>
            )}
          </div>
          <p
            id="confirm-dialog-description"
            className="text-14 leading-1.5 text-ink-muted"
          >
            {description}
          </p>
        </div>
        {feedback && <div className="min-h-0 overflow-y-auto">{feedback}</div>}
        <div className="flex shrink-0 gap-2.5">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => requestCancel()}
            disabled={pending}
            className="pressable inline-flex h-11 flex-1 items-center justify-center rounded-control border border-hairline bg-transparent text-14 font-semibold text-ink transition-colors hover:bg-surface-soft"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending || confirmDisabled}
            className={`pressable inline-flex h-11 flex-1 items-center justify-center rounded-control px-1 text-14 font-semibold transition-colors disabled:opacity-50 ${confirmClass}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
