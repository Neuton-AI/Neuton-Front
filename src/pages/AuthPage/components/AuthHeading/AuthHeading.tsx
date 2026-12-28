import type React from 'react'

interface IAuthHeading {
  isSignIn: boolean
}

export const AuthHeading: React.FC<IAuthHeading> = ({ isSignIn }) => {
  return (
    <>
      <div className="mb-6 flex items-center justify-center">
        <div
          className="flex items-center justify-center rounded-full bg-brand-primary"
          style={{ width: '40px', height: '40px' }}
        >
          <span className="font-display text-28 leading-none text-ink-on-primary">
            Neuton
          </span>
        </div>
      </div>
      <h1 className="text-center font-display text-48 leading-1.2 tracking-tight text-ink">
        {isSignIn ? 'Welcome back' : 'Create your account'}
      </h1>
      <p className="mt-2 text-center text-body text-ink-muted">
        {isSignIn
          ? 'Sign in to manage costs, margins and orders.'
          : 'Track costs, price your menu and know your real profit.'}
      </p>
    </>
  )
}

interface IAuthModeTabs {
  isSignIn: boolean
  onSelect: (mode: 'signin' | 'signup') => void
}

export const AuthModeTabs: React.FC<IAuthModeTabs> = ({
  isSignIn,
  onSelect,
}) => {
  const onKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let next: number
    if (event.key === 'ArrowRight') next = index === 0 ? 1 : 0
    else if (event.key === 'ArrowLeft') next = index === 0 ? 1 : 0
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = 1
    else return

    event.preventDefault()
    onSelect(next === 0 ? 'signin' : 'signup')
    const tabs =
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
        '[role="tab"]',
      )
    tabs?.[next]?.focus()
  }

  return (
    <div
      className="mt-6 flex h-10 rounded-control bg-surface-soft"
      role="tablist"
      aria-label="Authentication mode"
    >
      <button
        id="auth-tab-signin"
        type="button"
        role="tab"
        aria-selected={isSignIn}
        aria-controls="auth-panel"
        tabIndex={isSignIn ? 0 : -1}
        onClick={() => {
          onSelect('signin')
        }}
        onKeyDown={(event) => {
          onKeyDown(event, 0)
        }}
        className={`flex flex-1 items-center justify-center rounded-input text-label font-medium transition-colors ${
          isSignIn
            ? 'bg-surface-card text-ink'
            : 'text-ink-muted hover:text-ink'
        }`}
      >
        Sign In
      </button>
      <button
        id="auth-tab-signup"
        type="button"
        role="tab"
        aria-selected={!isSignIn}
        aria-controls="auth-panel"
        tabIndex={!isSignIn ? 0 : -1}
        onClick={() => {
          onSelect('signup')
        }}
        onKeyDown={(event) => {
          onKeyDown(event, 1)
        }}
        className={`flex flex-1 items-center justify-center rounded-input text-label font-medium transition-colors ${
          !isSignIn
            ? 'bg-surface-card text-ink'
            : 'text-ink-muted hover:text-ink'
        }`}
      >
        Create Account
      </button>
    </div>
  )
}
