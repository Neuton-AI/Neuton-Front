import type React from 'react'
import { FormFields } from '@/components/FormFields/FormFields'
import { Button } from '@/components/ui'
import type { CreateShopBody } from '@/features/shops/shopsApi'
import { CountryPicker } from './CountryPicker'
import { useCreateShopForm } from './CreateShopForm.module'

interface ICreateShopForm {
  busy: boolean
  onSubmit: (body: CreateShopBody) => void
  description?: string | null
}

const DEFAULT_DESCRIPTION =
  'You are not a member of any shop yet. Create one to start tracking.'

export const CreateShopForm: React.FC<ICreateShopForm> = ({
  busy,
  onSubmit,
  description = DEFAULT_DESCRIPTION,
}) => {
  const {
    handleSubmit,
    fields,
    formValues,
    setName,
    canSubmit,
    countryCode,
    setCountryCode,
  } = useCreateShopForm({
    busy,
    onSubmit,
  })
  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-card bg-surface-card p-4"
    >
      {description ? (
        <p className="text-body text-ink-muted">{description}</p>
      ) : null}
      <FormFields
        fields={fields}
        values={formValues}
        onChange={(_field, value) => {
          setName(value)
        }}
      />
      <CountryPicker
        countryCode={countryCode}
        disabled={busy}
        onChange={setCountryCode}
      />
      <Button
        type="submit"
        variant="primary"
        size="md"
        block
        loading={busy}
        disabled={!canSubmit}
      >
        Create shop
      </Button>
    </form>
  )
}
