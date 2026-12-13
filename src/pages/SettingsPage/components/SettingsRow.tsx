import { IconChevronRight } from "@/components/icons";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

interface SettingsRowBaseProps {
  icon: ReactNode;
  title: string;
  summary?: string;
  highlightSummary?: boolean;
  showDot?: boolean;
  disabled?: boolean;
}

export type SettingsRowProps =
  | (SettingsRowBaseProps & {
      to: string;
      onClick?: never;
    })
  | (SettingsRowBaseProps & {
      to?: never;
      onClick: () => void;
    });

const rowClassName =
  "pressable flex min-h-16 items-center gap-3 px-3.5 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary-active";

export function SettingsRow({
  icon,
  title,
  summary,
  highlightSummary = false,
  showDot = false,
  disabled = false,
  to,
  onClick,
}: SettingsRowProps) {
  const summaryColor = highlightSummary
    ? "text-semantic-error"
    : "text-ink-muted";

  const content = (
    <>
      <span
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center rounded-input bg-surface-cream-strong text-brand-primary-active"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-body font-semibold text-ink">{title}</span>
        {summary ? (
          <span className={`truncate text-label ${summaryColor}`}>
            {summary}
          </span>
        ) : null}
      </span>
      {showDot ? (
        <span
          className="size-2 shrink-0 rounded-full bg-semantic-error"
          aria-hidden="true"
        />
      ) : null}
      <IconChevronRight className="size-4.5 shrink-0 text-ink-muted" />
    </>
  );

  if (to !== undefined) {
    return (
      <Link to={to} className={rowClassName}>
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`${rowClassName} w-full text-left disabled:opacity-50`}
    >
      {content}
    </button>
  );
}
