import type React from 'react'
import { runInBackground } from '@/lib/runInBackground'
import { useInstallApp } from './installContext'

interface IInstallIcon {
  className: string
}

const InstallIcon: React.FC<IInstallIcon> = ({ className }) => {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 2.5V11.5M5.25 8L9 11.75L12.75 8M3 14.5H15" />
    </svg>
  )
}

export const InstallAppButton: React.FC = () => {
  const state = useInstallApp()
  if (!state?.canInstall) return null
  return (
    <button
      type="button"
      disabled={state.busy}
      onClick={() => {
        runInBackground(state.install())
      }}
      className="pressable flex h-9 items-center gap-1.75 rounded-device bg-surface-card px-3.5 text-14 font-medium leading-5 text-brand-primary-active disabled:opacity-60"
    >
      <InstallIcon className="h-4 w-4" />
      Install app
    </button>
  )
}

export const InstallAppPopover: React.FC = () => {
  const state = useInstallApp()
  if (!state?.showPopover) return null
  return (
    <aside
      aria-label="Install Neuton"
      className="fixed inset-x-4 bottom-[calc(max(var(--safe-bottom),12px)+88px)] z-35 mx-auto flex max-w-popover flex-col gap-4.5 rounded-sheet bg-surface-dark p-5 shadow-popover"
    >
      <div className="flex items-center gap-3.5">
        <span
          aria-hidden="true"
          className="flex h-13 w-13 shrink-0 items-center justify-center rounded-panel bg-brand-primary font-display text-34 leading-34 tracking-heading text-white"
        >
          N
        </span>
        <div className="min-w-0 space-y-0.75">
          <h2 className="font-display text-26 leading-7 tracking-heading-xs text-ink-on-dark">
            Install Neuton
          </h2>
          <p className="text-13 font-medium leading-18 text-ink-on-dark-soft">
            Quick access from your home screen, even offline.
          </p>
        </div>
      </div>
      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={state.dismiss}
          className="pressable h-11.5 w-29 shrink-0 rounded-panel bg-surface-dark-elevated text-15 font-medium text-ink-on-dark"
        >
          Not now
        </button>
        <button
          type="button"
          disabled={state.busy}
          onClick={() => {
            runInBackground(state.install())
          }}
          className="pressable flex h-11.5 flex-1 items-center justify-center gap-2 rounded-panel bg-brand-primary text-15 font-semibold text-white disabled:opacity-60"
        >
          <InstallIcon className="h-4.5 w-4.5" />
          Install
        </button>
      </div>
    </aside>
  )
}
