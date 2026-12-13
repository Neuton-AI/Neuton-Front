import { BottomNav } from '@/components/BottomNav/BottomNav';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { InlineNotice, Skeleton } from '@/components/feedback';
import { IconLock, IconMonitor, IconSmartphone } from '@/components/icons';
import { Layout } from '@/components/Layout/Layout';
import { Button } from '@/components/ui';
import { PasswordChangeForm } from './PasswordChangeForm';
import {
  isMobileDeviceLabel,
  useSecuritySettingsPage,
} from './SecuritySettingsPage.module';
import { SettingsSubpageHeader } from './SettingsSubpageHeader';

function passwordActionLabel(open: boolean, hasPassword: boolean): string {
  if (open) return 'Cancel';
  if (hasPassword) return 'Change';
  return 'Add';
}

function sessionCountLabel(count: number): string {
  if (count === 1) return '1 session';
  return `${count} sessions`;
}

export function SecuritySettingsPage() {
  const {
    email,
    headingRef,
    sessionNotice,
    notice,
    hasPassword,
    passwordFormOpen,
    togglePasswordForm,
    handlePasswordSuccess,
    googleLinked,
    showGoogleActions,
    googleUnavailable,
    googlePending,
    confirmingUnlink,
    setConfirmingUnlink,
    retryAvailability,
    startGoogleLink,
    confirmUnlinkGoogle,
    devices,
    devicesLoading,
    endingSessionId,
    devicesError,
    refreshDevices,
    endDeviceSession,
    signingOutAll,
    signOutAllDevices,
  } = useSecuritySettingsPage();

  return (
    <Layout
      className="shell"
      mainContent={
        <main className="flex flex-1 flex-col gap-5 px-4 pb-28 pt-[calc(var(--safe-top)+26px)]">
          <SettingsSubpageHeader
            title="Sign-in & security"
            subtitle={email}
            headingRef={headingRef}
          />

          {sessionNotice ? (
            <InlineNotice tone="error">{sessionNotice}</InlineNotice>
          ) : null}
          {notice ? (
            <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice>
          ) : null}

          <section aria-labelledby="security-sign-in-methods" className="flex flex-col gap-2">
            <h2 id="security-sign-in-methods" className="eyebrow">
              Sign-in methods
            </h2>

            <div className="divide-y divide-hairline rounded-card border border-hairline bg-surface-card">
              <div className="flex flex-col gap-3 px-3.5 py-3">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-9 shrink-0 place-items-center rounded-input bg-surface-cream-strong text-brand-primary-active"
                  >
                    <IconLock className="size-4.5" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-body font-semibold text-ink">Password</span>
                    <span className="text-label text-ink-muted">
                      {hasPassword ? 'Password set' : 'No password set'}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    radius="input"
                    aria-expanded={passwordFormOpen}
                    onClick={togglePasswordForm}
                  >
                    {passwordActionLabel(passwordFormOpen, hasPassword)}
                  </Button>
                </div>

                {passwordFormOpen ? (
                  <PasswordChangeForm
                    email={email}
                    hasPassword={hasPassword}
                    embedded
                    onSuccess={handlePasswordSuccess}
                  />
                ) : null}
              </div>

              <div className="flex flex-col gap-2.5 px-3.5 py-3">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-9 shrink-0 place-items-center rounded-input border border-hairline bg-surface-canvas"
                  >
                    <img src="/icons/google.svg" alt="" className="size-4.5" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-body font-semibold text-ink">
                      Google sign-in
                    </span>
                    <span
                      className={`text-label ${
                        googleLinked
                          ? 'font-medium text-semantic-success-strong'
                          : 'text-ink-muted'
                      }`}
                    >
                      {googleLinked ? 'Connected' : 'Not connected'}
                    </span>
                  </div>
                  {showGoogleActions && !googleLinked ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      radius="input"
                      loading={googlePending === 'link'}
                      disabled={googlePending !== null}
                      onClick={() => void startGoogleLink()}
                    >
                      Link
                    </Button>
                  ) : null}
                  {showGoogleActions && googleLinked && hasPassword ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      radius="input"
                      loading={googlePending === 'unlink'}
                      disabled={googlePending !== null}
                      onClick={() => setConfirmingUnlink(true)}
                    >
                      Unlink
                    </Button>
                  ) : null}
                </div>

                {googleLinked && !hasPassword ? (
                  <p className="text-label text-ink-muted">
                    Add a password before unlinking Google so you can still sign in.
                  </p>
                ) : null}

                {googleUnavailable ? (
                  <div className="flex flex-col gap-2">
                    <InlineNotice tone="error">
                      Google sign-in status could not be checked.
                    </InlineNotice>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      radius="input"
                      className="w-fit"
                      onClick={retryAvailability}
                    >
                      Check again
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          <section
            aria-labelledby="security-active-devices"
            aria-busy={devicesLoading || endingSessionId !== null}
            className="flex flex-col gap-2"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="security-active-devices" className="eyebrow">
                Active devices
              </h2>
              {!devicesLoading && !devicesError ? (
                <span className="text-label text-ink-muted">
                  {sessionCountLabel(devices.length)}
                </span>
              ) : null}
            </div>

            <div className="rounded-card border border-hairline bg-surface-card">
              {devicesLoading && devices.length === 0 ? (
                <div role="status" className="p-3.5">
                  <span className="sr-only">Loading active devices…</span>
                  <Skeleton className="h-12" />
                </div>
              ) : null}

              {devicesError ? (
                <div className="flex flex-col gap-2 p-3.5">
                  <InlineNotice tone="error">{devicesError}</InlineNotice>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    radius="input"
                    className="w-fit"
                    onClick={refreshDevices}
                  >
                    Try again
                  </Button>
                </div>
              ) : null}

              {!devicesLoading && !devicesError && devices.length === 0 ? (
                <p className="p-3.5 text-label text-ink-muted">No active sessions.</p>
              ) : null}

              {devices.length > 0 ? (
                <ul aria-label="Active devices" className="divide-y divide-hairline">
                  {devices.map((device) => {
                    const label = device.deviceLabel || 'Unknown';
                    const isMobile = isMobileDeviceLabel(device.deviceLabel);
                    const isEnding = endingSessionId === device.id;

                    return (
                      <li
                        key={device.id}
                        className="flex items-center gap-3 px-3.5 py-3"
                      >
                        <span
                          aria-hidden="true"
                          className="grid size-9 shrink-0 place-items-center rounded-input bg-surface-cream-strong text-brand-primary-active"
                        >
                          {isMobile ? (
                            <IconSmartphone className="size-4.5" />
                          ) : (
                            <IconMonitor className="size-4.5" />
                          )}
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate text-body font-semibold text-ink">
                            {label}
                          </span>
                          {device.current ? (
                            <span className="text-label font-medium text-semantic-success-strong">
                              This device · Active now
                            </span>
                          ) : (
                            <span className="text-label text-ink-muted">
                              Last seen {new Date(device.lastActivityAt).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          radius="input"
                          loading={isEnding}
                          disabled={endingSessionId !== null || signingOutAll}
                          onClick={() => void endDeviceSession(device.id)}
                        >
                          End
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          </section>

          <Button
            type="button"
            variant="danger"
            radius="pill"
            block
            loading={signingOutAll}
            disabled={endingSessionId !== null || googlePending !== null}
            onClick={() => void signOutAllDevices()}
          >
            Sign out of all devices
          </Button>

          <ConfirmDialog
            open={confirmingUnlink && showGoogleActions && googleLinked && hasPassword}
            title="Unlink Google?"
            description="Other sessions signed in with Google will be signed out. This session and your password sessions will stay signed in."
            confirmLabel="Unlink Google"
            onCancel={() => setConfirmingUnlink(false)}
            onConfirm={() => void confirmUnlinkGoogle()}
          />
        </main>
      }
      footer={<BottomNav />}
    />
  );
}
