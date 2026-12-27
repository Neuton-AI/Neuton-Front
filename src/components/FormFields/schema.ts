import type { InputHTMLAttributes } from 'react'

export type FormValues = Record<string, string | undefined>
export type ControlField<V extends FormValues> = {
  kind: 'input' | 'textarea'
  name: keyof V & string
  id: string
  label: string
  hint?: string
  dense?: boolean
  rows?: number
  inputClassName?: string
  className?: string
  visible?: (values: V) => boolean
} & Pick<
  InputHTMLAttributes<HTMLInputElement>,
  | 'type'
  | 'required'
  | 'minLength'
  | 'maxLength'
  | 'min'
  | 'max'
  | 'step'
  | 'inputMode'
  | 'autoComplete'
  | 'placeholder'
>

export type FormField<V extends FormValues> =
  | ControlField<V>
  | {
      kind: 'group'
      name: string
      className: string
      legend?: string
      fields: readonly FormField<V>[]
    }
  | {
      kind: 'custom'
      name: string
    }

function controlError<V extends FormValues>(
  field: ControlField<V>,
  value: string,
): string | undefined {
  const requiredValue = field.type === 'password' ? value : value.trim()
  if (field.required && !requiredValue) {
    return `${field.label} is required.`
  }
  if (
    value &&
    field.minLength !== undefined &&
    value.length < field.minLength
  ) {
    return `${field.label} is too short.`
  }
  if (field.maxLength !== undefined && value.length > field.maxLength) {
    return `${field.label} is too long.`
  }
  if (
    field.type === 'email' &&
    value &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  ) {
    return 'Enter a valid email.'
  }
  if (field.type === 'number' && value) {
    const number = Number(value)
    if (
      !Number.isFinite(number) ||
      (field.min !== undefined && number < Number(field.min)) ||
      (field.max !== undefined && number > Number(field.max))
    ) {
      return `${field.label} is outside the allowed range.`
    }
  }
  return undefined
}

export function validateFields<V extends FormValues>(
  fields: readonly FormField<V>[],
  values: V,
): Partial<Record<keyof V, string>> {
  const errors: Partial<Record<keyof V, string>> = {}
  for (const field of fields) {
    if (field.kind === 'group') {
      Object.assign(errors, validateFields(field.fields, values))
      continue
    }
    if (field.kind === 'custom' || field.visible?.(values) === false) continue
    const message = controlError(field, values[field.name] ?? '')
    if (message !== undefined) errors[field.name] = message
  }
  return errors
}
