import type { AccountIdentity } from '@/features/shops/shopTeamApi'

export function TeamAccountIdentity({ account }: { account: AccountIdentity }) {
  const name = account.fullName?.trim()
  if (!name) {
    return (
      <span className="min-w-0">
        <span className="block break-all text-body font-semibold text-ink">
          {account.email}
        </span>
      </span>
    )
  }
  return (
    <span className="min-w-0">
      <span className="block break-words text-body font-semibold text-ink">
        {name}
      </span>
      <span className="block break-all text-13 text-ink-muted">
        {account.email}
      </span>
    </span>
  )
}
