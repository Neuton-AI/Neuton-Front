import { LandingPage } from "@/pages/LandingPage/LandingPage";
import { PrivacyPage, RefundsPage, TermsPage } from "@/pages/LegalPage/LegalPage";
import { renderWithRouter } from "@/test/render";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("Legal pages", () => {
  it("renders Terms of Service with Paddle MoR and plan details", () => {
    renderWithRouter(<TermsPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Terms of Service" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Paddle\.com/)).toBeInTheDocument();
    expect(screen.getByText(/\$26\.99 USD\/month/)).toBeInTheDocument();
    expect(screen.getByText(/7-day grace period/)).toBeInTheDocument();
  });

  it("renders Privacy Policy with actual subprocessors and deletion policy", () => {
    renderWithRouter(<PrivacyPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Privacy Policy" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Google OAuth & Google Gemini/)).toBeInTheDocument();
    expect(screen.getByText(/Cloudflare R2/)).toBeInTheDocument();
    expect(screen.getByText(/within 30 days/)).toBeInTheDocument();
  });

  it("renders Refund & Cancellation Policy with 14-day window and Paddle link", () => {
    renderWithRouter(<RefundsPage />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Refund & Cancellation Policy",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/within 14 days/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Paddle's Refund Policy" }),
    ).toHaveAttribute("href", "https://www.paddle.com/legal/refund-policy");
  });

  it("links footer Privacy, Terms, and Refunds to public routes", () => {
    renderWithRouter(<LandingPage />);

    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute(
      "href",
      "/terms",
    );
    expect(screen.getByRole("link", { name: "Refunds" })).toHaveAttribute(
      "href",
      "/refunds",
    );
  });
});
