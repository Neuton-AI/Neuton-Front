import type React from "react";
import { BottomNav } from "@/components/BottomNav/BottomNav";
import { InlineNotice } from "@/components/feedback";
import { IconChevronRight, IconLogout } from "@/components/icons";
import { Layout } from "@/components/Layout/Layout";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { InstallAppButton } from "@/features/pwa/InstallApp";
import { MeTab } from "./components/MeTab/MeTab";
import { useProfilePage } from "./ProfilePage.module";
import { ShopTab } from "./components/ShopTab/ShopTab";
import { ShopTeam } from "./components/ShopTeam/ShopTeam";
import { SessionDevices } from './components/SessionDevices';
import { Link } from "react-router-dom";
import { PlanUsage } from "./components/PlanUsage";
import { planUsagePath } from "@/features/billing/usage";

export const ProfilePage: React.FC = () => {
  const {
    role,
    handleSelectShop,
    handleSaved,
    user,
    userId,
    memberships,
    activeShopId,
    activeShop,
    tab,
    unreadInvites,
    teamOpen,
    planOpen,
    canArchiveRecipes,
    canViewTeam,
    canViewSettings,
    canEditSettings,
    setTab,
    notice,
    sessionNotice,
    setNotice,
    signOut,
    createShop,
    createShopPending,
  } = useProfilePage();
  if (teamOpen && canViewTeam && userId && activeShopId && activeShop) {
    return (
      <Layout
        mainContent={<ShopTeam key={`${userId}/${activeShopId}/${role}`} userId={userId} shopId={activeShopId} shopName={activeShop.name} />}
        footer={<BottomNav />}
      />
    );
  }
  return (
    <Layout
      className="shell"
      mainContent={
        <div className="flex-1 px-4 pb-32">
          <PageHeader
            className="screen-header -mx-4 px-4"
            eyebrow="Account & shop"
            title="Profile"
            action={
              tab === "me" ? (
                <div className="pt-5">
                  <InstallAppButton />
                </div>
              ) : undefined
            }
          />

          <div
            role="tablist"
            aria-label="Profile section"
            className="mt-3 flex gap-1 rounded-card border border-hairline bg-surface-soft p-1"
          >
            {(["me", "shop"] as const).map((key) => (
              <button
                key={key}
                role="tab"
                type="button"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`flex-1 rounded-input px-3.5 py-2 text-body font-medium capitalize transition-colors duration-200 ${
                  tab === key ? "bg-surface-card text-ink" : "text-ink-muted"
                }`}
              >
                {key}
              </button>
            ))}
          </div>

          <div className="mt-3">
            {tab === "me" ? (
              <MeTab
                email={user?.email ?? "—"}
                memberships={memberships}
                activeShopId={activeShopId}
                unreadInvites={unreadInvites}
                creating={createShopPending}
                onSelectShop={handleSelectShop}
                onCreateShop={(name) => void createShop(name)}
              />
            ) : planOpen && activeShopId && userId && role ? (
              <PlanUsage userId={userId} shopId={activeShopId} timezone={activeShop?.timezone}
                canArchive={canArchiveRecipes} email={user?.email ?? undefined} />
            ) : (
              <div className="flex flex-col gap-4">
                {activeShopId && userId && role && (
                  <Link to={planUsagePath}
                    className="pressable flex min-h-11 items-center justify-between rounded-card border border-hairline px-3 py-2 text-body font-semibold text-ink hover:bg-surface-soft">
                    Plan &amp; usage
                    <IconChevronRight className="h-5 w-5 shrink-0 text-ink-muted" />
                  </Link>
                )}
                {canViewTeam && (
                  <Link
                    to="?tab=shop&view=team"
                    className="pressable flex min-h-11 items-center justify-between rounded-card border border-hairline px-3 py-2 text-body font-semibold text-ink hover:bg-surface-soft"
                  >
                    Team
                    <IconChevronRight className="h-5 w-5 shrink-0 text-ink-muted" />
                  </Link>
                )}
                {!activeShopId && <p className="text-body text-ink-muted">Create a shop to configure its settings.</p>}
                {canViewSettings && userId && activeShopId && (
                  <ShopTab
                    key={`${userId}/${activeShopId}`}
                    userId={userId}
                    shopId={activeShopId}
                    role={role}
                    canEdit={canEditSettings}
                    onSaved={handleSaved}
                    onNotice={setNotice}
                  />
                )}
              </div>
            )}
          </div>

          {notice ? <InlineNotice tone="success">{notice}</InlineNotice> : null}
          {sessionNotice && <InlineNotice tone="error">{sessionNotice}</InlineNotice>}
          {tab === 'me' && <SessionDevices signOutEverywhere={() => signOut(true)} />}

          <button
            type="button"
            onClick={() => void signOut()}
            className="pressable mt-5 flex w-full items-center justify-center gap-2 rounded-pill border border-hairline py-3 text-body font-medium text-ink"
          >
            <IconLogout className="h-5 w-5" />
            Sign out
          </button>
        </div>
      }
      footer={<BottomNav />}
    />
  );
};
