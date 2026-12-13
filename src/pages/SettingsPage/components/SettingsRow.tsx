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
  "pressable flex min-h-14 items-center gap-3 px-3.5 py-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary-active";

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
    ? "font-medium text-brand-primary-active"
    : "text-ink-muted";

  const content = (
    <>
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-chip bg-surface-card text-brand-primary-active"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-15 font-medium leading-20 text-ink">{title}</span>
        {summary ? (
          <span className={`truncate text-12 leading-16 ${summaryColor}`}>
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
      <IconChevronRight className="size-4 shrink-0 text-ink-muted-soft" />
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
