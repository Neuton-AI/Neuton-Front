import { BottomNav } from '@/components/BottomNav/BottomNav'
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog'
import { InlineNotice, Skeleton } from '@/components/feedback'
import { IconLock, IconMonitor, IconSmartphone } from '@/components/icons'
import { Layout } from '@/components/Layout/Layout'
import { Button } from '@/components/ui'
import { runInBackground } from '@/lib/runInBackground'
import { PasswordChangeForm } from './PasswordChangeForm'
import {
  isMobileDeviceLabel,
  useSecuritySettingsPage,
} from './SecuritySettingsPage.module'
import { SettingsSubpageHeader } from './SettingsSubpageHeader'

function passwordActionLabel(open: boolean, hasPassword: boolean): string {
  if (open) return 'Cancel'
  if (hasPassword) return 'Change'
  return 'Add'
}

function sessionCountLabel(count: number): string {
  if (count === 1) return '1 session'
  return `${count} sessions`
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
  } = useSecuritySettingsPage()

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

          <section
            aria-labelledby="security-sign-in-methods"
            className="flex flex-col gap-1.5"
          >
            <h2
              id="security-sign-in-methods"
              className="px-0.5 text-11 font-semibold uppercase tracking-caps text-ink-muted"
            >
              Sign-in methods
            </h2>

            <div className="divide-y divide-hairline-soft rounded-input border border-hairline bg-surface-canvas">
              <div className="flex flex-col gap-3 px-3.5 py-3">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-8 shrink-0 place-items-center rounded-chip bg-surface-card text-brand-primary-active"
                  >
                    <IconLock className="size-4" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-15 font-medium leading-20 text-ink">
                      Password
                    </span>
                    <span className="text-12 leading-16 text-ink-muted">
                      {hasPassword ? 'Password set' : 'No password set'}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-expanded={passwordFormOpen}
                    onClick={togglePasswordForm}
                    className="pressable shrink-0 rounded-chip px-1.5 py-1 text-13 font-medium text-brand-primary-active focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary-active"
                  >
                    {passwordActionLabel(passwordFormOpen, hasPassword)}
                  </button>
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
                    className="grid size-8 shrink-0 place-items-center rounded-chip border border-hairline bg-ink-on-primary"
                  >
                    <img src="/icons/google.svg" alt="" className="size-4.5" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-15 font-medium leading-20 text-ink">
                      Google sign-in
                    </span>
                    <span
                      className={`text-12 leading-16 ${
                        googleLinked
                          ? 'text-semantic-success-strong'
                          : 'text-ink-muted'
                      }`}
                    >
                      {googleLinked ? 'Connected' : 'Not connected'}
                    </span>
                  </div>
                  {showGoogleActions && !googleLinked ? (
                    <button
                      type="button"
                      disabled={googlePending !== null}
                      onClick={() => {
                        runInBackground(startGoogleLink())
                      }}
                      className="pressable shrink-0 rounded-chip px-1.5 py-1 text-13 font-medium text-brand-primary-active disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary-active"
                    >
                      {googlePending === 'link' ? 'Linking…' : 'Link'}
                    </button>
                  ) : null}
                  {showGoogleActions && googleLinked && hasPassword ? (
                    <button
                      type="button"
                      disabled={googlePending !== null}
                      onClick={() => {
                        setConfirmingUnlink(true)
                      }}
                      className="pressable shrink-0 rounded-chip px-1.5 py-1 text-13 font-medium text-ink-muted disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary-active"
                    >
                      {googlePending === 'unlink' ? 'Unlinking…' : 'Unlink'}
                    </button>
                  ) : null}
                </div>

                {googleLinked && !hasPassword ? (
                  <p className="text-label text-ink-muted">
                    Add a password before unlinking Google so you can still sign
                    in.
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
            className="flex flex-col gap-1.5"
          >
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2
                id="security-active-devices"
                className="text-11 font-semibold uppercase tracking-caps text-ink-muted"
              >
                Active devices
              </h2>
              {!devicesLoading && !devicesError ? (
                <span className="text-12 text-ink-muted">
                  {sessionCountLabel(devices.length)}
                </span>
              ) : null}
            </div>

            <div className="rounded-input border border-hairline bg-surface-canvas">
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
                <p className="p-3.5 text-label text-ink-muted">
                  No active sessions.
                </p>
              ) : null}

              {devices.length > 0 ? (
                <ul
                  aria-label="Active devices"
                  className="divide-y divide-hairline-soft"
                >
                  {devices.map((device) => {
                    const label = device.deviceLabel || 'Unknown'
                    const isMobile = isMobileDeviceLabel(device.deviceLabel)
                    const isEnding = endingSessionId === device.id

                    return (
                      <li
                        key={device.id}
                        className="flex items-center gap-3 px-3.5 py-3"
                      >
                        <span
                          aria-hidden="true"
                          className={`grid size-8 shrink-0 place-items-center rounded-chip ${
                            device.current
                              ? 'bg-semantic-success-soft text-semantic-success-strong'
                              : 'bg-surface-card text-ink-muted'
                          }`}
                        >
                          {isMobile ? (
                            <IconSmartphone className="size-4" />
                          ) : (
                            <IconMonitor className="size-4" />
                          )}
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate text-15 font-medium leading-20 text-ink">
                            {label}
                          </span>
                          {device.current ? (
                            <span className="text-12 leading-16 text-semantic-success-strong">
                              This device · Active now
                            </span>
                          ) : (
                            <span className="text-12 leading-16 text-ink-muted">
                              Last seen{' '}
                              {new Date(device.lastActivityAt).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={endingSessionId !== null || signingOutAll}
                          onClick={() => {
                            runInBackground(endDeviceSession(device.id))
                          }}
                          className="pressable shrink-0 rounded-chip border border-hairline bg-surface-canvas px-2.5 py-1.25 text-12 font-medium text-ink disabled:opacity-50"
                        >
                          {isEnding ? 'Ending…' : 'End'}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              ) : null}
            </div>
          </section>

          <button
            type="button"
            disabled={
              signingOutAll ||
              endingSessionId !== null ||
              googlePending !== null
            }
            onClick={() => {
              runInBackground(signOutAllDevices())
            }}
            className="pressable flex h-11 w-full items-center justify-center rounded-control border border-hairline bg-surface-canvas text-14 font-medium text-semantic-error disabled:opacity-50"
          >
            {signingOutAll ? 'Signing out…' : 'Sign out of all devices'}
          </button>

          <ConfirmDialog
            open={
              confirmingUnlink &&
              showGoogleActions &&
              googleLinked &&
              hasPassword
            }
            title="Unlink Google?"
            description="Other sessions signed in with Google will be signed out. This session and your password sessions will stay signed in."
            confirmLabel="Unlink Google"
            onCancel={() => {
              setConfirmingUnlink(false)
            }}
            onConfirm={() => {
              runInBackground(confirmUnlinkGoogle())
            }}
          />
        </main>
      }
      footer={<BottomNav />}
    />
  )
}
