import type React from 'react'
import { BottomNav } from '@/components/BottomNav/BottomNav'
import { InlineNotice } from '@/components/feedback'
import {
  IconCreditCard,
  IconEnvelope,
  IconLogout,
  IconShield,
  IconSliders,
  IconSmartphone,
  IconStore,
  IconUsers,
} from '@/components/icons'
import { Layout } from '@/components/Layout/Layout'
import { PageHeader } from '@/components/PageHeader/PageHeader'
import type { CreateShopBody } from '@/features/shops/shopsApi'
import type { SessionShop, ShopMembership } from '@/features/shops/types'
import { runInBackground } from '@/lib/runInBackground'
import { CreateShopForm } from './components/CreateShopForm/CreateShopForm'
import { SettingsRow } from './components/SettingsRow'
import { SwitchShopSheet } from './components/SwitchShopSheet'
import { buildShopSubtitle } from './components/SwitchShopSheet.module'
import {
  useActiveShopSummaries,
  useSettingsHubPage,
  useTeamSummary,
} from './SettingsHubPage.module'

interface TeamSummaryRowProps {
  userId: string
  shopId: string
  canViewInvitations: boolean
}

const TeamSummaryRow: React.FC<TeamSummaryRowProps> = ({
  userId,
  shopId,
  canViewInvitations,
}) => {
  const summary = useTeamSummary({ userId, shopId, canViewInvitations })

  return (
    <SettingsRow
      to="/settings/team"
      icon={<IconUsers className="size-4" />}
      title="Team"
      summary={summary}
    />
  )
}

interface ActiveShopWorkspaceProps {
  userId: string
  activeShopId: string
  activeShop: SessionShop
  activeMembership: ShopMembership
  memberships: ShopMembership[]
  canViewSettings: boolean
  canViewTeam: boolean
  canViewInvitations: boolean
  switchSheetOpen: boolean
  creating: boolean
  onOpenSwitchSheet: () => void
  onCloseSwitchSheet: () => void
  onSelectShop: (shopId: string, name: string) => void
  onCreateShop: (body: CreateShopBody) => void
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
    })

  const heroSubtitle = buildShopSubtitle(
    activeMembership,
    true,
    activePlanLabel,
  )

  return (
    <>
      <section
        aria-label="Active shop"
        className="flex items-center gap-3 rounded-panel bg-surface-dark px-4 py-3.5 text-ink-on-dark"
      >
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-control bg-surface-dark-elevated text-brand-primary"
        >
          <IconStore className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-22 font-semibold leading-24 tracking-display-xs text-ink-on-dark">
            {activeShop.name}
          </p>
          <p className="truncate text-12 leading-16 text-ink-on-dark-soft">
            {heroSubtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSwitchSheet}
          aria-haspopup="dialog"
          aria-expanded={switchSheetOpen}
          className="pressable inline-flex shrink-0 items-center gap-1 rounded-pill border border-ink-on-dark/15 bg-surface-dark-elevated px-2.5 py-1.5 text-12 font-medium text-ink-on-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary"
        >
          <span>Switch</span>
          <span aria-hidden="true" className="text-ink-on-dark-soft">
            ▾
          </span>
        </button>
      </section>

      <section
        aria-labelledby="settings-shop-section"
        className="flex flex-col gap-1.5"
      >
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2
            id="settings-shop-section"
            className="truncate text-11 font-semibold uppercase tracking-caps text-ink-muted"
          >
            {activeShop.name}
          </h2>
          <span className="shrink-0 text-11 font-medium text-ink-muted-soft">
            Active shop
          </span>
        </div>
        <div className="divide-y divide-hairline-soft overflow-hidden rounded-input border border-hairline bg-surface-canvas">
          {canViewSettings ? (
            <SettingsRow
              to="/settings/shop"
              icon={<IconSliders className="size-4" />}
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
            icon={<IconCreditCard className="size-4" />}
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
  )
}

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
  } = useSettingsHubPage()

  const hasActiveShop = Boolean(
    memberships.length > 0 &&
      userId &&
      activeShopId &&
      activeShop &&
      activeMembership,
  )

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

          {hasActiveShop &&
          userId &&
          activeShopId &&
          activeShop &&
          activeMembership ? (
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
              onCreateShop={(body) => {
                runInBackground(handleCreateShop(body))
              }}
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
                onSubmit={(body) => {
                  runInBackground(handleCreateShop(body))
                }}
              />
            </section>
          )}

          <section
            aria-labelledby="settings-account-section"
            className="flex flex-col gap-1.5"
          >
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2
                id="settings-account-section"
                className="shrink-0 text-11 font-semibold uppercase tracking-caps text-ink-muted"
              >
                ACCOUNT
              </h2>
              <span className="truncate text-12 text-ink-muted">{email}</span>
            </div>
            <div className="divide-y divide-hairline-soft overflow-hidden rounded-input border border-hairline bg-surface-canvas">
              <SettingsRow
                to="/settings/invites"
                icon={<IconEnvelope className="size-4" />}
                title="Shop invitations"
                summary={invitesSummary.summary}
                highlightSummary={invitesSummary.highlightSummary}
                showDot={invitesSummary.showDot}
              />
              <SettingsRow
                to="/settings/security"
                icon={<IconShield className="size-4" />}
                title="Sign-in & security"
                summary={securitySummary}
              />
              {installApp?.canInstall ? (
                <SettingsRow
                  icon={<IconSmartphone className="size-4" />}
                  title="Install app"
                  summary="Add Neuton to your home screen"
                  disabled={installApp.busy}
                  onClick={() => {
                    runInBackground(installApp.install())
                  }}
                />
              ) : null}
            </div>
          </section>

          <button
            type="button"
            disabled={signingOut}
            onClick={() => {
              runInBackground(handleSignOut())
            }}
            className="pressable mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-control border border-hairline bg-surface-canvas text-14 font-medium text-semantic-error disabled:opacity-50"
          >
            <IconLogout className="size-4" />
            <span>Sign out</span>
          </button>
        </main>
      }
      footer={<BottomNav />}
    />
  )
}
