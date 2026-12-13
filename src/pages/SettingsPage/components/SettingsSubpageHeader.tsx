import { IconChevronLeft } from "@/components/icons";
import type { ReactNode, Ref } from "react";
import { Link } from "react-router-dom";

export interface SettingsSubpageHeaderProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  backTo?: string;
  backLabel?: string;
}

export function SettingsSubpageHeader({
  title,
  subtitle,
  action,
  headingRef,
  backTo = "/settings",
  backLabel = "Settings",
}: SettingsSubpageHeaderProps) {
  return (
    <header className="flex flex-col gap-2">
      <Link
        to={backTo}
        className="pressable flex min-h-11 w-fit items-center gap-1 rounded-input pr-3 text-body font-medium text-ink"
      >
        <IconChevronLeft className="size-4.5" />
        {backLabel}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-title font-semibold text-ink focus:outline-none"
          >
            {title}
          </h1>
          {subtitle ? (
            <p className="break-words text-body text-ink-muted">{subtitle}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </header>
  );
}
