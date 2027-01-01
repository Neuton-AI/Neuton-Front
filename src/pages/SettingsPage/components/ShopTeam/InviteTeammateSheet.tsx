import { InlineNotice } from '@/components/feedback'
import { IconClose } from '@/components/icons'
import { Sheet } from '@/components/Sheet/Sheet'
import { Button } from '@/components/ui'
import {
  type InviteTeammateSheetProps,
  useInviteTeammateSheet,
} from './InviteTeammateSheet.module'

const roleLabels = { member: 'Member', admin: 'Admin' }

export function InviteTeammateSheet(props: InviteTeammateSheetProps) {
  return (
    <ScopedInviteTeammateSheet
      key={`${props.userId}/${props.shopId}`}
      {...props}
    />
  )
}

function ScopedInviteTeammateSheet(props: InviteTeammateSheetProps) {
  const { shopName, allowedRoles } = props
  const {
    email,
    changeEmail,
    role,
    setRole,
    emailRef,
    close,
    submit,
    inviting,
    inviteError,
  } = useInviteTeammateSheet(props)

  return (
    <Sheet open label="Invite teammate" onClose={close}>
      <div className="min-h-0 overflow-y-auto px-4">
        <header className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-30 font-semibold leading-9 text-ink">
            Invite teammate
          </h2>
          <button
            type="button"
            aria-label="Close invite teammate"
            disabled={inviting}
            onClick={close}
            className="pressable grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-card text-ink"
          >
            <IconClose className="h-5 w-5" />
          </button>
        </header>

        <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
          <p className="text-body text-ink-muted">Invite to {shopName}</p>
          <label className="flex flex-col gap-1.5 text-body font-semibold text-ink">
            Email address
            <input
              ref={emailRef}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="teammate@example.com"
              value={email}
              maxLength={254}
              disabled={inviting}
              onChange={(event) => {
                changeEmail(event.currentTarget.value)
              }}
              className="h-11 w-full rounded-input border border-hairline bg-white px-3 text-body font-normal text-ink placeholder:text-ink-muted focus:border-brand-primary"
            />
          </label>
          <fieldset disabled={inviting}>
            <legend className="mb-2 text-body font-semibold text-ink">
              Role
            </legend>
            <div
              className={`grid gap-1 rounded-input bg-surface-soft p-1 ${allowedRoles.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}
            >
              {allowedRoles.map((option) => (
                <label key={option} className="relative">
                  <input
                    type="radio"
                    name="shop-invite-role"
                    value={option}
                    checked={role === option}
                    onChange={() => {
                      setRole(option)
                    }}
                    className="peer sr-only"
                  />
                  <span className="grid min-h-11 cursor-pointer place-items-center rounded-input text-body font-medium text-ink peer-checked:bg-white peer-checked:shadow-sm peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-brand-primary">
                    {roleLabels[option]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {inviteError && (
            <InlineNotice tone="error">{inviteError}</InlineNotice>
          )}
          <Button
            type="submit"
            loading={inviting}
            disabled={!role || !email.trim()}
            block
          >
            Send invite
          </Button>
        </form>
      </div>
    </Sheet>
  )
}
