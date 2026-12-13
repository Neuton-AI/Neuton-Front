import type React from "react";
import { BottomNav } from "@/components/BottomNav/BottomNav";
import { InlineNotice } from "@/components/feedback";
import {
  IconCreditCard,
  IconEnvelope,
  IconLogout,
  IconShield,
  IconSliders,
  IconSmartphone,
  IconStore,
  IconUsers,
} from "@/components/icons";
import { Layout } from "@/components/Layout/Layout";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import type { CreateShopBody } from "@/features/shops/shopsApi";
import type { SessionShop, ShopMembership } from "@/features/shops/types";
import { CreateShopForm } from "./components/CreateShopForm/CreateShopForm";
import { SettingsRow } from "./components/SettingsRow";
import { SwitchShopSheet } from "./components/SwitchShopSheet";
import { buildShopSubtitle } from "./components/SwitchShopSheet.module";
import {
  useActiveShopSummaries,
  useSettingsHubPage,
  useTeamSummary,
} from "./SettingsHubPage.module";

interface TeamSummaryRowProps {
  userId: string;
  shopId: string;
  canViewInvitations: boolean;
}

const TeamSummaryRow: React.FC<TeamSummaryRowProps> = ({
  userId,
  shopId,
  canViewInvitations,
}) => {
  const summary = useTeamSummary({ userId, shopId, canViewInvitations });

  return (
    <SettingsRow
      to="/settings/team"
      icon={<IconUsers className="size-4.5" />}
      title="Team"
      summary={summary}
    />
  );
};

interface ActiveShopWorkspaceProps {
  userId: string;
  activeShopId: string;
  activeShop: SessionShop;
  activeMembership: ShopMembership;
  memberships: ShopMembership[];
  canViewSettings: boolean;
  canViewTeam: boolean;
  canViewInvitations: boolean;
  switchSheetOpen: boolean;
  creating: boolean;
  onOpenSwitchSheet: () => void;
  onCloseSwitchSheet: () => void;
  onSelectShop: (shopId: string, name: string) => void;
  onCreateShop: (body: CreateShopBody) => void;
}

const ActiveShopWorkspace: React.FC<ActiveShopWorkspaceProps> = ({
  userId,
  activeShopId,
  activeShop,
  activeMembership,
  memberships,
  canViewSettings,
  canViewTeam,
  canViewInvitations,
  switchSheetOpen,
  creating,
  onOpenSwitchSheet,
  onCloseSwitchSheet,
  onSelectShop,
  onCreateShop,
}) => {
  const { activePlanLabel, pricingSummary, planSummary } =
    useActiveShopSummaries({
      userId,
      shopId: activeShopId,
      canViewSettings,
    });

  const heroSubtitle = buildShopSubtitle(
    activeMembership,
    true,
    activePlanLabel,
  );

  return (
    <>
      <section
        aria-label="Active shop"
        className="flex items-center gap-3 rounded-card bg-surface-dark p-4 text-ink-on-dark"
      >
        <span
          aria-hidden="true"
          className="grid size-11 shrink-0 place-items-center rounded-input bg-surface-dark-elevated text-brand-primary"
        >
          <IconStore className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-22 font-semibold leading-tight text-ink-on-dark">
            {activeShop.name}
          </p>
          <p className="truncate text-label text-ink-on-dark-soft">
            {heroSubtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSwitchSheet}
          aria-haspopup="dialog"
          aria-expanded={switchSheetOpen}
          className="pressable inline-flex shrink-0 items-center gap-1 rounded-pill bg-surface-dark-elevated px-3.5 py-2 text-label font-semibold text-ink-on-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary"
        >
          <span>Switch</span>
          <span aria-hidden="true">▾</span>
        </button>
      </section>

      <section
        aria-labelledby="settings-shop-section"
        className="flex flex-col gap-2"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="settings-shop-section" className="eyebrow truncate">
            {activeShop.name}
          </h2>
          <span className="shrink-0 text-label text-ink-muted">
            Active shop
          </span>
        </div>
        <div className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline bg-surface-card">
          {canViewSettings ? (
            <SettingsRow
              to="/settings/shop"
              icon={<IconSliders className="size-4.5" />}
              title="Shop & pricing"
              summary={pricingSummary}
            />
          ) : null}
          {canViewTeam ? (
            <TeamSummaryRow
              userId={userId}
              shopId={activeShopId}
              canViewInvitations={canViewInvitations}
            />
          ) : null}
          <SettingsRow
            to="/settings/plan"
            icon={<IconCreditCard className="size-4.5" />}
            title="Plan & billing"
            summary={planSummary}
          />
        </div>
      </section>

      <SwitchShopSheet
        open={switchSheetOpen}
        memberships={memberships}
        activeShopId={activeShopId}
        activePlanLabel={activePlanLabel}
        creating={creating}
        onSelectShop={onSelectShop}
        onCreateShop={onCreateShop}
        onClose={onCloseSwitchSheet}
      />
    </>
  );
};

export const SettingsHubPage: React.FC = () => {
  const {
    email,
    userId,
    memberships,
    activeShopId,
    activeShop,
    activeMembership,
    canViewSettings,
    canViewTeam,
    canViewInvitations,
    invitesSummary,
    securitySummary,
    installApp,
    switchSheetOpen,
    openSwitchSheet,
    closeSwitchSheet,
    handleSelectShop,
    handleCreateShop,
    createShopPending,
    notice,
    sessionNotice,
    signingOut,
    handleSignOut,
  } = useSettingsHubPage();

  const hasActiveShop = Boolean(
    memberships.length > 0 &&
      userId &&
      activeShopId &&
      activeShop &&
      activeMembership,
  );

  return (
    <Layout
      className="shell"
      mainContent={
        <main className="flex flex-1 flex-col gap-5 px-4 pb-32">
          <PageHeader
            className="screen-header -mx-4 px-4"
            eyebrow="Workspace & account"
            title="Settings"
          />

          {sessionNotice ? (
            <InlineNotice tone="error">{sessionNotice}</InlineNotice>
          ) : null}
          {notice ? (
            <InlineNotice tone={notice.tone}>{notice.message}</InlineNotice>
          ) : null}

          {hasActiveShop && userId && activeShopId && activeShop && activeMembership ? (
            <ActiveShopWorkspace
              userId={userId}
              activeShopId={activeShopId}
              activeShop={activeShop}
              activeMembership={activeMembership}
              memberships={memberships}
              canViewSettings={canViewSettings}
              canViewTeam={canViewTeam}
              canViewInvitations={canViewInvitations}
              switchSheetOpen={switchSheetOpen}
              creating={createShopPending}
              onOpenSwitchSheet={openSwitchSheet}
              onCloseSwitchSheet={closeSwitchSheet}
              onSelectShop={handleSelectShop}
              onCreateShop={(body) => void handleCreateShop(body)}
            />
          ) : (
            <section
              aria-labelledby="create-first-shop-heading"
              className="flex flex-col gap-2"
            >
              <h2 id="create-first-shop-heading" className="eyebrow">
                Create your first shop
              </h2>
              <CreateShopForm
                busy={createShopPending}
                onSubmit={(body) => void handleCreateShop(body)}
              />
            </section>
          )}

          <section
            aria-labelledby="settings-account-section"
            className="flex flex-col gap-2"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="settings-account-section" className="eyebrow shrink-0">
                ACCOUNT
              </h2>
              <span className="truncate text-label text-ink-muted">
                {email}
              </span>
            </div>
            <div className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline bg-surface-card">
              <SettingsRow
                to="/settings/invites"
                icon={<IconEnvelope className="size-4.5" />}
                title="Shop invitations"
                summary={invitesSummary.summary}
                highlightSummary={invitesSummary.highlightSummary}
                showDot={invitesSummary.showDot}
              />
              <SettingsRow
                to="/settings/security"
                icon={<IconShield className="size-4.5" />}
                title="Sign-in & security"
                summary={securitySummary}
              />
              {installApp?.canInstall ? (
                <SettingsRow
                  icon={<IconSmartphone className="size-4.5" />}
                  title="Install app"
                  summary="Add Neuton to your home screen"
                  disabled={installApp.busy}
                  onClick={() => void installApp.install()}
                />
              ) : null}
            </div>
          </section>

          <button
            type="button"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
            className="pressable mt-1 flex w-full items-center justify-center gap-2 rounded-pill border border-hairline bg-surface-card py-3 text-body font-medium text-ink disabled:opacity-50"
          >
            <IconLogout className="size-4.5" />
            <span>Sign out</span>
          </button>
        </main>
      }
      footer={<BottomNav />}
    />
  );
};
