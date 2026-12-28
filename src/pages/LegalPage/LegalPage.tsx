import type React from 'react'
import { Link } from 'react-router-dom'
import {
  billingTerms,
  paddleRefundPolicyUrl,
  subscriptionCatalog,
} from '@/features/billing/catalog'
import { legalInfo } from '@/features/legal/legalInfo'
import { isInventoryEnabled } from '@/lib/featureFlags'
import { LandingFooter } from '@/pages/LandingPage/components/LandingPricing/LandingPricing'

interface ILegalLayout {
  eyebrow: string
  title: string
  children: React.ReactNode
}

const LegalLayout: React.FC<ILegalLayout> = ({ eyebrow, title, children }) => {
  return (
    <div className="shell flex min-h-screen flex-col bg-surface-canvas text-ink antialiased">
      <header className="sticky top-0 z-30 flex h-14 w-full items-center justify-between border-b border-hairline bg-surface-canvas/95 px-6 backdrop-blur-sm">
        <Link
          to="/"
          className="flex items-center gap-2.5"
          aria-label="Neuton home"
        >
          <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-input bg-brand-primary">
            <span className="font-display text-20 font-medium leading-none text-white">
              N
            </span>
          </div>
          <span className="font-display text-28 leading-none tracking-heading-xs text-ink">
            {legalInfo.brandName}
          </span>
        </Link>
        <div className="flex items-center gap-3">
          <Link
            to="/signin"
            className="font-sans text-14 font-medium text-ink-body transition hover:text-ink"
          >
            Log in
          </Link>
          <Link
            to="/signup"
            className="flex h-9 items-center justify-center rounded-input bg-brand-primary px-4 font-sans text-14 font-medium text-white transition hover:bg-brand-primary-active active:scale-[0.98]"
          >
            Start free
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-12">
        <div className="flex flex-col gap-2 border-b border-hairline pb-6">
          <span className="font-sans text-12 font-medium uppercase tracking-caps text-brand-primary-active">
            {eyebrow}
          </span>
          <h1 className="font-display text-40 leading-42 tracking-display-sm text-ink">
            {title}
          </h1>
          <p className="font-sans text-13 leading-18 text-ink-muted">
            Effective date: {legalInfo.effectiveDate} · Operator:{' '}
            {legalInfo.operatorName} ({legalInfo.businessLocation})
          </p>
        </div>

        <article className="flex flex-col gap-6 font-sans text-15 leading-24 text-ink-body">
          {children}
        </article>

        <nav
          aria-label="Legal documents"
          className="flex flex-wrap gap-4 border-t border-hairline pt-6 font-sans text-14 text-ink-muted"
        >
          <Link to="/terms" className="hover:text-ink underline">
            Terms of Service
          </Link>
          <Link to="/privacy" className="hover:text-ink underline">
            Privacy Policy
          </Link>
          <Link to="/refunds" className="hover:text-ink underline">
            Refund &amp; Cancellation Policy
          </Link>
          <Link to="/" className="hover:text-ink underline">
            Back to home
          </Link>
        </nav>
      </main>

      <LandingFooter />
    </div>
  )
}

const Section: React.FC<{ heading: string; children: React.ReactNode }> = ({
  heading,
  children,
}) => (
  <section className="flex flex-col gap-2.5">
    <h2 className="font-sans text-18 font-semibold leading-24 text-ink">
      {heading}
    </h2>
    {children}
  </section>
)

export const TermsPage: React.FC = () => {
  return (
    <LegalLayout eyebrow="Legal" title="Terms of Service">
      <Section heading="1. Agreement to Terms">
        <p>
          These Terms of Service (&ldquo;Terms&rdquo;) govern your access to and
          use of {legalInfo.brandName} ({legalInfo.siteUrl}), a subscription
          business-management software service for food businesses operated by{' '}
          {legalInfo.operatorName} ({legalInfo.businessLocation}). By creating
          an account or using {legalInfo.brandName}, you agree to these Terms.
          You must be at least 18 years old and authorized to act on behalf of
          your business.
        </p>
      </Section>

      <Section heading="2. Description of the Service">
        <p>
          {legalInfo.brandName} provides tools for food businesses to organize
          recipes, upload supplier receipts, estimate ingredient costs, track
          inventory{isInventoryEnabled() ? '' : ' (in development)'}, and manage
          customer orders. {legalInfo.brandName} is software for managing your
          business; it does not process food sales or third-party consumer
          payments.
        </p>
      </Section>

      <Section heading="3. Accounts and Shop Responsibilities">
        <p>
          You are responsible for maintaining the confidentiality of your login
          credentials and for all activity under your account and shops. You
          must provide accurate account information and notify us promptly at{' '}
          <a
            href={`mailto:${legalInfo.supportEmail}`}
            className="text-brand-primary-active underline"
          >
            {legalInfo.supportEmail}
          </a>{' '}
          if you suspect unauthorized access.
        </p>
      </Section>

      <Section heading="4. Subscriptions, Pricing, and Merchant of Record">
        <p>
          Subscriptions are billed per shop on a monthly recurring basis in USD:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>{subscriptionCatalog.free.name}:</strong>{' '}
            {subscriptionCatalog.free.price} (
            {subscriptionCatalog.free.description})
          </li>
          <li>
            <strong>{subscriptionCatalog.solo.name}:</strong>{' '}
            {subscriptionCatalog.solo.price} USD
            {subscriptionCatalog.solo.period} (
            {subscriptionCatalog.solo.description})
          </li>
          <li>
            <strong>{subscriptionCatalog.team.name}:</strong>{' '}
            {subscriptionCatalog.team.price} USD
            {subscriptionCatalog.team.period} (
            {subscriptionCatalog.team.description})
          </li>
        </ul>
        <p>
          {billingTerms.exclusive} {billingTerms.inclusive} {billingTerms.total}
        </p>
        <p>
          Our order process is conducted by our online reseller and Merchant of
          Record, <strong>Paddle.com</strong>. Paddle provides customer service
          inquiries and handles payment processing, invoicing, and applicable
          sales/VAT taxes for paid subscriptions. Purchases are also subject to{' '}
          <a
            href={legalInfo.paddleBuyerTermsUrl}
            target="_blank"
            rel="noreferrer"
            className="text-brand-primary-active underline"
          >
            Paddle&apos;s Buyer Terms
          </a>
          .
        </p>
      </Section>

      <Section heading="5. Renewals, Plan Changes, and Cancellation">
        <p>
          Paid plans renew automatically each month until canceled. You can
          cancel, update your payment method, or manage your subscription at any
          time through the billing portal in Settings. Cancellation stops future
          renewals while preserving paid access through the end of the current
          paid billing period.
        </p>
        <p>
          Plan upgrades take effect immediately with proration handled by
          Paddle. Plan downgrades take effect at the start of your next billing
          period. If a renewal payment fails, a {legalInfo.renewalGraceDays}-day
          grace period applies before the shop reverts to the Free plan. See our{' '}
          <Link to="/refunds" className="text-brand-primary-active underline">
            Refund &amp; Cancellation Policy
          </Link>{' '}
          for refund details.
        </p>
      </Section>

      <Section heading="6. Acceptable Use">
        <p>
          You agree not to misuse {legalInfo.brandName}, attempt to bypass plan
          quotas or security controls, upload unlawful content, reverse-engineer
          the service, or interfere with other users&apos; access.
        </p>
      </Section>

      <Section heading="7. Customer Content and Intellectual Property">
        <p>
          You retain ownership of all recipes, receipts, ingredient lists, and
          order records you upload or create in {legalInfo.brandName}. You grant
          us a limited license to host, process, and display that content solely
          to provide and maintain the service. All software, branding, and
          interface elements of {legalInfo.brandName} remain our intellectual
          property.
        </p>
      </Section>

      <Section heading="8. AI/OCR Estimates and Disclaimer of Warranties">
        <p>
          {legalInfo.brandName} is provided &ldquo;as is&rdquo; and &ldquo;as
          available.&rdquo; Automated receipt parsing (OCR/AI), unit
          conversions, recipe cost calculations, and profit figures are
          operational estimates to assist your workflow. You are responsible for
          verifying numbers before relying on them for pricing, accounting, or
          tax reporting.
        </p>
      </Section>

      <Section heading="9. Limitation of Liability">
        <p>
          To the maximum extent permitted by applicable law,{' '}
          {legalInfo.operatorName} will not be liable for indirect, incidental,
          special, or consequential damages, or for lost profits or data. Our
          total aggregate liability arising out of these Terms will not exceed
          the subscription fees paid for the affected shop in the 12 months
          preceding the claim.
        </p>
      </Section>

      <Section heading="10. Governing Law and Contact">
        <p>
          These Terms are governed by the laws of the {legalInfo.governingLaw},
          and any disputes shall be subject to the exclusive jurisdiction of the{' '}
          {legalInfo.jurisdiction}. For product support or legal inquiries,
          contact{' '}
          <a
            href={`mailto:${legalInfo.supportEmail}`}
            className="text-brand-primary-active underline"
          >
            {legalInfo.supportEmail}
          </a>
          .
        </p>
      </Section>
    </LegalLayout>
  )
}

export const PrivacyPage: React.FC = () => {
  return (
    <LegalLayout eyebrow="Legal" title="Privacy Policy">
      <Section heading="1. Overview">
        <p>
          This Privacy Policy explains how {legalInfo.operatorName}{' '}
          (&ldquo;we,&rdquo; &ldquo;our,&rdquo; &ldquo;us&rdquo;) collects,
          uses, and protects information when you use {legalInfo.brandName} (
          {legalInfo.siteUrl}). For privacy questions or data requests, contact{' '}
          <a
            href={`mailto:${legalInfo.supportEmail}`}
            className="text-brand-primary-active underline"
          >
            {legalInfo.supportEmail}
          </a>
          .
        </p>
      </Section>

      <Section heading="2. Information We Collect">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Account &amp; Authentication Data:</strong> Email address,
            full name, avatar URL (if provided via Google sign-in), hashed
            password (Argon2), Google account identifier, and HTTP-only session
            cookies.
          </li>
          <li>
            <strong>Shop &amp; Business Data:</strong> Shop name, address,
            country, currency, timezone, labor/margin settings, recipes,
            ingredients, uploaded receipt images or PDFs, and order records
            (including customer names, delivery dates, destination addresses,
            and payment amounts you record).
          </li>
          <li>
            <strong>Subscription Metadata:</strong> Paddle customer,
            subscription, and transaction identifiers, plan tier, and billing
            period dates. We do <strong>not</strong> collect or store raw
            payment card numbers; Paddle processes payments directly as Merchant
            of Record.
          </li>
          <li>
            <strong>Technical &amp; Telemetry Data:</strong> Request logs, error
            reports, and performance telemetry used to keep the service reliable
            and secure.
          </li>
        </ul>
      </Section>

      <Section heading="3. How We Use Information">
        <p>We use your information solely to:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Authenticate you and operate your shops and team access.</li>
          <li>
            Extract line items from uploaded receipts/recipes and compute costs,
            inventory{isInventoryEnabled() ? '' : ' (in development)'}, and
            order margins.
          </li>
          <li>
            Enforce subscription entitlements, quotas, and billing status via
            Paddle.
          </li>
          <li>
            Monitor service health, prevent abuse, and respond to support
            requests.
          </li>
        </ul>
      </Section>

      <Section heading="4. Third-Party Service Providers">
        <p>
          We share data only with infrastructure and service providers needed to
          operate {legalInfo.brandName}:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Paddle (Paddle.com):</strong> Merchant of Record for
            subscription checkout, invoicing, tax calculation, and billing
            portal. See{' '}
            <a
              href={legalInfo.paddlePrivacyUrl}
              target="_blank"
              rel="noreferrer"
              className="text-brand-primary-active underline"
            >
              Paddle&apos;s Privacy Policy
            </a>
            .
          </li>
          <li>
            <strong>Google (Google OAuth &amp; Google Gemini):</strong> Optional
            Google sign-in authentication and AI/OCR parsing of uploaded receipt
            and recipe documents.
          </li>
          <li>
            <strong>Cloudflare R2:</strong> Encrypted object storage for
            uploaded receipt files.
          </li>
          <li>
            <strong>Neon &amp; Upstash:</strong> Managed PostgreSQL database and
            Redis job-queue infrastructure.
          </li>
          <li>
            <strong>Grafana Cloud:</strong> Application logging and frontend
            error/performance monitoring.
          </li>
        </ul>
      </Section>

      <Section heading="5. Retention, Security, and International Transfers">
        <p>
          We protect data in transit with TLS and use industry-standard access
          controls, hashed passwords, and HTTP-only session cookies. Active
          account and shop data is retained while your account is active. You
          may request deletion of your account and associated shop data by
          emailing{' '}
          <a
            href={`mailto:${legalInfo.supportEmail}`}
            className="text-brand-primary-active underline"
          >
            {legalInfo.supportEmail}
          </a>
          ; we delete active data within {legalInfo.deletionWindowDays} days,
          except where billing or legal records must be retained for tax or
          fraud-prevention compliance. Because our infrastructure providers
          operate globally, data may be processed outside your country with
          appropriate safeguards.
        </p>
      </Section>

      <Section heading="6. Your Rights">
        <p>
          Depending on your location (including Israel, the EEA/UK, or other
          jurisdictions), you may have the right to access, correct, export, or
          request deletion of your personal data. Contact{' '}
          <a
            href={`mailto:${legalInfo.supportEmail}`}
            className="text-brand-primary-active underline"
          >
            {legalInfo.supportEmail}
          </a>{' '}
          to submit a request.
        </p>
      </Section>
    </LegalLayout>
  )
}

export const RefundsPage: React.FC = () => {
  return (
    <LegalLayout eyebrow="Billing" title="Refund & Cancellation Policy">
      <Section heading="1. Merchant of Record">
        <p>
          All paid {legalInfo.brandName} subscriptions are sold and billed by{' '}
          <strong>Paddle.com</strong> as Merchant of Record. Paddle handles
          payment processing, tax collection, invoices, and refund execution.
          Refunds are processed in accordance with{' '}
          <a
            href={paddleRefundPolicyUrl}
            target="_blank"
            rel="noreferrer"
            className="text-brand-primary-active underline"
          >
            Paddle&apos;s Refund Policy
          </a>
          ,{' '}
          <a
            href={legalInfo.paddleBuyerTermsUrl}
            target="_blank"
            rel="noreferrer"
            className="text-brand-primary-active underline"
          >
            Paddle&apos;s Buyer Terms
          </a>
          , and mandatory consumer protection laws in your jurisdiction.
        </p>
      </Section>

      <Section heading="2. Canceling Your Subscription">
        <p>
          You can cancel your subscription at any time from{' '}
          <strong>Settings → Plan &amp; billing</strong> using the billing
          portal. Canceling stops future renewals immediately, and your shop
          retains paid plan access through the end of your current paid billing
          period. Canceling a future renewal does not automatically refund a
          payment already made for the current period.
        </p>
        <p>
          Paid plans are currently billed monthly. If you upgrade from Solo to
          Team, Paddle charges the prorated difference immediately. That upgrade
          charge is a separate transaction and follows the same{' '}
          {legalInfo.refundWindowDays}-day refund window from its transaction
          date. Downgrades take effect at the next renewal. If annual billing is
          offered later, each annual charge, including a renewal, will use the
          same {legalInfo.refundWindowDays}-day window from that transaction
          date, and any longer statutory rights will still apply.
        </p>
      </Section>

      <Section heading="3. Refund Eligibility">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>{legalInfo.refundWindowDays}-Day Refund Window:</strong> All
            paid subscriptions purchased through Paddle are eligible for a full
            refund if requested within {legalInfo.refundWindowDays} days of the
            transaction date, without usage restrictions, in accordance with{' '}
            <a
              href={paddleRefundPolicyUrl}
              target="_blank"
              rel="noreferrer"
              className="text-brand-primary-active underline"
            >
              Paddle&apos;s Refund Policy
            </a>{' '}
            and applicable statutory consumer rights, including EU, UK, and
            Israeli consumer protection laws.
          </li>
          <li>
            <strong>Duplicate Charges, Billing Errors &amp; Defects:</strong>{' '}
            Accidental duplicate charges, verified billing errors, or unresolved
            material technical defects are eligible for a full refund when
            reported promptly.
          </li>
          <li>
            <strong>
              After {legalInfo.refundWindowDays} Days &amp; Abuse Prevention:
            </strong>{' '}
            Requests submitted more than {legalInfo.refundWindowDays} days after
            the transaction date are generally non-refundable, except where
            required by applicable law. Consistent with Paddle&apos;s Refund
            Policy, refunds may be refused where there is evidence of fraud,
            refund abuse, or manipulative behavior.
          </li>
          <li>
            <strong>Processing Time:</strong> Approved refunds are issued by
            Paddle to the original payment method within{' '}
            {legalInfo.refundWindowDays} days of approval, typically appearing
            within 3–5 business days for cards and up to 48 hours for PayPal.
          </li>
        </ul>
      </Section>

      <Section heading="4. Effect of a Refund or Chargeback">
        <p>
          When a full refund or chargeback is approved for a billing period,
          paid plan access for that period is revoked and the shop reverts to
          the Free plan (or remains on an earlier unrefunded period if
          applicable). Existing shop data, including recipes, receipts, and
          orders, is preserved, subject to Free-plan limits.
        </p>
      </Section>

      <Section heading="5. How to Request a Refund">
        <p>
          For billing and refund requests, use{' '}
          <a
            href={legalInfo.paddleBuyerSupportUrl}
            target="_blank"
            rel="noreferrer"
            className="text-brand-primary-active underline"
          >
            Paddle Buyer Support
          </a>{' '}
          (using the link in your Paddle receipt email) or email{' '}
          <a
            href={`mailto:${legalInfo.supportEmail}`}
            className="text-brand-primary-active underline"
          >
            {legalInfo.supportEmail}
          </a>{' '}
          with your shop name and Paddle transaction/invoice ID.
        </p>
      </Section>
    </LegalLayout>
  )
}
