import { useId } from 'react'
import { InlineNotice } from '@/components/feedback'
import { Button, Field, Input } from '@/components/ui'
import { runInBackground } from '@/lib/runInBackground'
import { usePasswordChangeForm } from './PasswordChangeForm.module'

export interface PasswordChangeFormProps {
  email: string
  hasPassword: boolean
  embedded?: boolean
  onSuccess?: (message: string) => void
}

export function PasswordChangeForm({
  email,
  hasPassword,
  embedded = false,
  onSuccess,
}: PasswordChangeFormProps) {
  const id = useId()
  const {
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    pending,
    notice,
    submit,
  } = usePasswordChangeForm(hasPassword, onSuccess)

  const formClassName = embedded
    ? 'flex flex-col gap-3 border-t border-hairline pt-3'
    : 'flex flex-col gap-3 rounded-card bg-surface-card p-4'

  return (
    <form
      onSubmit={(event) => {
        runInBackground(submit(event))
      }}
      aria-labelledby={embedded ? undefined : `${id}-heading`}
      aria-label={embedded ? 'Password' : undefined}
      aria-busy={pending}
      className={formClassName}
    >
      {!embedded ? (
        <h2 id={`${id}-heading`} className="eyebrow">
          Password
        </h2>
      ) : null}
      <input
        hidden
        readOnly
        name="username"
        autoComplete="username"
        value={email}
      />
      {hasPassword ? (
        <Field label="Current password" htmlFor={`${id}-current`}>
          <Input
            id={`${id}-current`}
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
            disabled={pending}
            value={currentPassword}
            onChange={(event) => {
              setCurrentPassword(event.target.value)
            }}
          />
        </Field>
      ) : null}
      <Field label="New password" htmlFor={`${id}-new`}>
        <Input
          id={`${id}-new`}
          name="newPassword"
          type="password"
          autoComplete="new-password"
          aria-describedby={`${id}-requirements`}
          required
          minLength={10}
          maxLength={128}
          disabled={pending}
          value={newPassword}
          onChange={(event) => {
            setNewPassword(event.target.value)
          }}
        />
        <p id={`${id}-requirements`} className="text-label text-ink-muted">
          Use 10 to 128 characters.
        </p>
      </Field>
      <Button type="submit" loading={pending}>
        {hasPassword ? 'Change password' : 'Add a password'}
      </Button>
      {notice ? (
        <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice>
      ) : null}
    </form>
  )
}
