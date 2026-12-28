import type React from 'react'
import { IconProductLink } from '@/components/icons'
import type { RecipeUsageContext } from '@/features/recipes/measurementUnits'
import {
  type ProductDetails,
  packageUnits,
  useManualProductForm,
} from './ManualProductForm.module'

export type { ProductDetails }

const fieldClass =
  'h-11 min-w-0 rounded-lg border border-hairline bg-transparent px-3.5 text-base text-ink focus:border-brand-primary'
const labelClass =
  'flex min-w-0 flex-col gap-1.5 text-xs font-medium tracking-caps text-ink-muted'

function focusProductName(input: HTMLInputElement | null) {
  input?.focus()
}

interface IManualProductForm {
  onSave: (details: ProductDetails) => void
  busy: boolean
  error?: string | null
  currency: string
  ingredient?: { rawMaterialName: string } & RecipeUsageContext
}

export const ManualProductForm: React.FC<IManualProductForm> = ({
  onSave,
  busy,
  error,
  currency,
  ingredient,
}) => {
  const form = useManualProductForm({ onSave, busy, currency, ingredient })
  return (
    <form
      onSubmit={form.submit}
      className="flex w-full max-w-stage flex-1 flex-col"
    >
      <fieldset
        disabled={busy}
        className="flex min-w-0 flex-1 flex-col gap-5.5 px-4 pt-1"
      >
        {ingredient ? (
          <div className="flex items-center gap-2.5 rounded-xl bg-surface-card px-3.5 py-2.5">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-soft text-brand-primary-active"
            >
              <IconProductLink />
            </span>
            <div>
              <p className="text-xs font-medium tracking-caps text-ink-muted">
                LINKING TO INGREDIENT
              </p>
              <p className="text-15 font-medium leading-5">
                {ingredient.rawMaterialName} · {ingredient.quantity}{' '}
                {ingredient.rawSrcUnit} in this recipe
              </p>
            </div>
          </div>
        ) : null}
        <label className={labelClass}>
          PRODUCT NAME
          <input
            ref={focusProductName}
            aria-label="Product name"
            required
            maxLength={160}
            value={form.name}
            onChange={(event) => {
              form.setName(event.target.value)
            }}
            placeholder="e.g. Président unsalted butter"
            className={fieldClass}
          />
        </label>
        <ManualPriceRow form={form} />
        <p className="-mt-3 text-13 leading-18 text-ink-muted">
          What one pack contains, e.g. 250 g or 12 pcs.
        </p>
        <ManualUsage form={form} />
        {form.validation || error ? (
          <p role="alert" className="text-sm text-brand-primary-active">
            {form.validation ?? error}
          </p>
        ) : null}
      </fieldset>
      <footer className="mt-6 border-t border-hairline px-4 pb-[max(var(--safe-bottom)+28px,28px)] pt-3">
        <button
          type="submit"
          disabled={busy}
          className="h-12 w-full rounded-lg bg-brand-primary text-sm font-medium text-white disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save & link'}
        </button>
      </footer>
    </form>
  )
}

interface IManualPriceRow {
  form: ReturnType<typeof useManualProductForm>
}

const ManualPriceRow: React.FC<IManualPriceRow> = ({ form }) => {
  return (
    <div className="flex gap-3">
      <label className={`${labelClass} flex-1`}>
        PRICE
        <div className="flex h-11 items-center gap-1.5 rounded-lg border border-hairline px-3.5 focus-within:border-brand-primary">
          <span className="shrink-0 text-sm tracking-normal">
            {form.currencySymbol}
          </span>
          <input
            aria-label="Price"
            required
            type="number"
            inputMode="decimal"
            min="0"
            max="99999999.99"
            step="0.01"
            value={form.price}
            onChange={(event) => {
              form.setPrice(event.target.value)
            }}
            placeholder="4.50"
            className="h-full w-0 min-w-0 flex-1 bg-transparent text-base tracking-normal text-ink"
          />
        </div>
      </label>
      <div className={`${labelClass} relative flex-1`}>
        <label htmlFor="manual-package-size">PACKAGE SIZE</label>
        <div className="flex h-11 items-center rounded-lg border border-hairline pr-1 focus-within:border-brand-primary">
          <input
            id="manual-package-size"
            aria-label="Package size"
            required
            type="number"
            inputMode="decimal"
            min="0.001"
            max="999999999.999"
            step="0.001"
            value={form.size}
            onChange={(event) => {
              form.setSize(event.target.value)
            }}
            placeholder="250"
            className="h-full w-0 min-w-0 flex-1 bg-transparent pl-3.5 text-base tracking-normal text-ink"
          />
          <button
            type="button"
            aria-label="Package unit"
            aria-expanded={form.open}
            aria-controls="manual-package-units"
            onClick={() => {
              form.setOpen(!form.open)
            }}
            className={`flex h-8.5 shrink-0 items-center gap-2 rounded-md border bg-surface-soft pl-3 pr-2.5 text-15 font-medium tracking-normal text-ink ${form.open ? 'border-brand-primary' : 'border-hairline'}`}
          >
            {form.unit}
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              className={`shrink-0 text-ink-muted ${form.open ? 'rotate-180' : ''}`}
            >
              <path
                d="m6 9 6 6 6-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
        {form.open ? (
          <fieldset
            id="manual-package-units"
            aria-label="Package units"
            className="absolute right-0 top-18 z-10 w-43 rounded-control border border-hairline bg-surface-canvas p-1.25 shadow-lg"
          >
            {packageUnits.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={form.unit === value}
                onClick={() => {
                  form.changePackageUnit(value)
                }}
                className={`flex h-11 w-full items-center gap-2.5 rounded-md px-2.5 text-left tracking-normal ${form.unit === value ? 'bg-surface-card text-brand-primary-active' : 'text-ink'}`}
              >
                <span className="w-7.5 shrink-0 text-15">{value}</span>
                <span className="flex-1 text-sm">{label}</span>
                {form.unit === value ? <span aria-hidden="true">✓</span> : null}
              </button>
            ))}
          </fieldset>
        ) : null}
      </div>
    </div>
  )
}

interface IManualUsage {
  form: ReturnType<typeof useManualProductForm>
}

const ManualUsage: React.FC<IManualUsage> = ({ form }) => {
  return (
    <div className={labelClass}>
      <label htmlFor="manual-recipe-amount">AMOUNT USED IN THIS RECIPE</label>
      <div className="flex gap-3">
        <input
          id="manual-recipe-amount"
          aria-label="Amount used in this recipe"
          aria-describedby="manual-recipe-amount-help"
          required
          type="number"
          inputMode="decimal"
          min="0"
          max="999999999.999"
          step="any"
          value={form.usageAmount}
          onChange={(event) => {
            form.setUsageAmount(event.target.value)
          }}
          placeholder="Enter recipe amount"
          className={`${fieldClass} flex-1`}
        />
        <select
          aria-label="Recipe amount unit"
          value={form.usageUnit}
          onChange={(event) => {
            form.changeUsageUnit(event.target.value)
          }}
          className={`${fieldClass} w-33 shrink-0 tracking-normal`}
        >
          {form.usageUnits.map(({ unit, label }) => (
            <option key={unit} value={unit}>
              {unit} · {label}
            </option>
          ))}
        </select>
      </div>
      <p
        id="manual-recipe-amount-help"
        className="text-13 font-normal leading-18 tracking-normal"
      >
        How much this recipe uses, separate from the package size.
      </p>
    </div>
  )
}
