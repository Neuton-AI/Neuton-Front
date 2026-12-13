import {
  IconCheck,
  IconCreditCard,
  IconLock,
  IconMonitor,
  IconSettings,
  IconShield,
  IconSliders,
  IconSmartphone,
  IconUsers,
} from "@/components/icons";
import { renderWithRouter } from "@/test/render";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { SettingsRow } from "../components/SettingsRow";
import { SettingsSubpageHeader } from "../components/SettingsSubpageHeader";

describe("SettingsSubpageHeader", () => {
  it("renders a Settings back link to /settings and a focusable h1 heading", () => {
    const headingRef = createRef<HTMLHeadingElement>();

    renderWithRouter(
      <SettingsSubpageHeader
        title="Shop & pricing"
        headingRef={headingRef}
      />,
      { route: "/settings/shop" },
    );

    const backLink = screen.getByRole("link", { name: "Settings" });
    expect(backLink).toHaveAttribute("href", "/settings");

    const heading = screen.getByRole("heading", {
      level: 1,
      name: "Shop & pricing",
    });
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(headingRef.current).toBe(heading);

    headingRef.current?.focus();
    expect(heading).toHaveFocus();
  });

  it("renders optional subtitle and right-side action slot when provided", () => {
    renderWithRouter(
      <SettingsSubpageHeader
        title="Team"
        subtitle="Sunrise Bakery · USD · America/New_York"
        action={<button type="button">Invite teammate</button>}
      />,
      { route: "/settings/team" },
    );

    expect(
      screen.getByText("Sunrise Bakery · USD · America/New_York"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Invite teammate" }),
    ).toBeInTheDocument();
  });

  it("omits subtitle and action wrapper when not provided", () => {
    const { container } = renderWithRouter(
      <SettingsSubpageHeader title="Plan & billing" />,
      { route: "/settings/plan" },
    );

    expect(container.querySelector("p")).toBeNull();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("SettingsRow", () => {
  it("renders link variant with icon badge, title, truncated summary, and chevron", () => {
    renderWithRouter(
      <SettingsRow
        to="/settings/shop"
        icon={<IconSliders className="size-4.5" />}
        title="Shop & pricing"
        summary="35% margin · $18/hr · $3.00 delivery with a very long summary that truncates cleanly"
      />,
      { route: "/settings" },
    );

    const link = screen.getByRole("link", {
      name: /Shop & pricing/,
    });
    expect(link).toHaveAttribute("href", "/settings/shop");

    const summary = screen.getByText(
      "35% margin · $18/hr · $3.00 delivery with a very long summary that truncates cleanly",
    );
    expect(summary).toHaveClass("truncate", "text-ink-muted");
    expect(summary).not.toHaveClass("text-brand-primary-active");

    const svgs = link.querySelectorAll("svg");
    expect(svgs).toHaveLength(2);
    svgs.forEach((svg) => {
      expect(svg).toHaveAttribute("aria-hidden", "true");
    });
  });

  it("renders button variant, calls onClick, and respects disabled", async () => {
    const user = userEvent.setup();
    const handleClick = vi.fn();

    const { rerender } = renderWithRouter(
      <SettingsRow
        onClick={handleClick}
        icon={<IconSmartphone className="size-4.5" />}
        title="Install app"
        summary="Add Neuton to your home screen"
      />,
    );

    const button = screen.getByRole("button", { name: /Install app/ });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toBeEnabled();

    await user.click(button);
    expect(handleClick).toHaveBeenCalledTimes(1);

    rerender(
      <SettingsRow
        onClick={handleClick}
        disabled
        icon={<IconSmartphone className="size-4.5" />}
        title="Install app"
      />,
    );

    expect(screen.getByRole("button", { name: "Install app" })).toBeDisabled();
  });

  it("highlights summary and renders unread dot when enabled", () => {
    renderWithRouter(
      <SettingsRow
        to="/settings/invites"
        icon={<IconUsers className="size-4.5" />}
        title="Shop invitations"
        summary="2 new invitations"
        highlightSummary
        showDot
      />,
    );

    const link = screen.getByRole("link", { name: /Shop invitations/ });
    const summary = screen.getByText("2 new invitations");
    expect(summary).toHaveClass("truncate", "text-brand-primary-active");

    const dot = link.querySelector("span.rounded-full.bg-semantic-error");
    expect(dot).not.toBeNull();
    expect(dot).toHaveAttribute("aria-hidden", "true");
  });

  it("omits unread dot and summary when not provided", () => {
    renderWithRouter(
      <SettingsRow
        to="/settings/security"
        icon={<IconShield className="size-4.5" />}
        title="Sign-in & security"
      />,
    );

    const link = screen.getByRole("link", { name: "Sign-in & security" });
    expect(link.querySelector("span.rounded-full.bg-semantic-error")).toBeNull();
  });
});

describe("Settings icons", () => {
  it("renders all monochrome settings icons as accessible hidden SVGs", () => {
    const { container } = renderWithRouter(
      <div>
        <IconSettings />
        <IconSliders />
        <IconUsers />
        <IconCreditCard />
        <IconShield />
        <IconLock />
        <IconSmartphone />
        <IconMonitor />
        <IconCheck />
      </div>,
    );

    const svgs = container.querySelectorAll("svg");
    expect(svgs).toHaveLength(9);
    svgs.forEach((svg) => {
      expect(svg).toHaveAttribute("aria-hidden", "true");
    });
  });
});
