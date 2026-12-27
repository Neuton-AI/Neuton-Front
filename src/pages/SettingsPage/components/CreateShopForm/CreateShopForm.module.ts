import { useState } from 'react'
import type { FormField } from '@/components/FormFields/schema'
import { validateFields } from '@/components/FormFields/schema'
import type { CreateShopBody } from '@/features/shops/shopsApi'
import { countries } from './countries'

export function useCreateShopForm({
  busy,
  onSubmit,
}: {
  busy: boolean
  onSubmit: (body: CreateShopBody) => void
}) {
  const [name, setName] = useState('')
  const [countryCode, setCountryCode] = useState('US')

  const formValues = { name }
  const fields: readonly FormField<typeof formValues>[] = [
    {
      kind: 'input',
      name: 'name',
      id: 'new-shop',
      label: 'Shop name',
      dense: true,
      placeholder: 'Sunday Bakes',
      minLength: 2,
      maxLength: 120,
      required: true,
    },
  ]
  const canSubmit =
    name.trim().length >= 2 &&
    countries.some((country) => country.code === countryCode)
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (
      busy ||
      !canSubmit ||
      Object.keys(validateFields(fields, formValues)).length
    )
      return
    onSubmit({ name: name.trim(), countryCode })
  }
  return {
    handleSubmit,
    fields,
    formValues,
    setName,
    canSubmit,
    countryCode,
    setCountryCode,
  }
}
export type CreateShopFormModel = ReturnType<typeof useCreateShopForm>
