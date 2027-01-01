import { IconChevronRight } from '@/components/icons'
import { Field } from '@/components/ui'
import {
  type CountryPickerProps,
  useCountryPicker,
} from './CountryPicker.module'
import { type Country, countryFlagUrl } from './countries'

function CountryLabel({
  country,
  lazy = false,
}: {
  country: Country
  lazy?: boolean
}) {
  return (
    <>
      <img
        src={countryFlagUrl(country.code)}
        width={20}
        height={15}
        alt=""
        loading={lazy ? 'lazy' : undefined}
        className="w-5 shrink-0 rounded-sm object-cover"
      />
      <span>{country.name}</span>
    </>
  )
}

export function CountryPicker(props: CountryPickerProps) {
  const picker = useCountryPicker(props)
  const triggerId = `${picker.id}-trigger`
  const valueId = `${picker.id}-value`
  const panelId = `${picker.id}-panel`
  const countryCount = picker.matches.length
  let status = 'No countries found'
  if (countryCount === 1) {
    status = '1 country found'
  } else if (countryCount > 1) {
    status = `${countryCount} countries found`
  }

  return (
    <fieldset className="min-w-0" ref={picker.root} onBlur={picker.handleBlur}>
      <Field label="Country" htmlFor={triggerId}>
        <button
          ref={picker.trigger}
          id={triggerId}
          type="button"
          aria-describedby={valueId}
          aria-expanded={picker.isOpen}
          aria-controls={picker.isOpen ? panelId : undefined}
          tabIndex={picker.isOpen ? -1 : undefined}
          disabled={props.disabled}
          onClick={picker.toggle}
          onKeyDown={picker.handleTriggerKey}
          className="flex min-h-10 w-full items-center justify-between gap-2 rounded-input border border-hairline bg-surface-canvas px-3 py-1.5 text-left text-body text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary-active disabled:opacity-50"
        >
          <span id={valueId} className="flex min-w-0 items-center gap-2">
            {picker.selected ? (
              <CountryLabel country={picker.selected} />
            ) : (
              'Select a country'
            )}
          </span>
          <IconChevronRight
            className={`size-4 shrink-0 text-ink-muted ${picker.isOpen ? '-rotate-90' : 'rotate-90'}`}
          />
        </button>
        {picker.isOpen && (
          <div
            ref={picker.panel}
            id={panelId}
            className="scroll-mb-nav rounded-control border border-hairline bg-surface-canvas p-1.5 shadow-lg"
          >
            <input
              ref={picker.search}
              type="text"
              role="combobox"
              aria-label="Search countries"
              aria-expanded="true"
              aria-controls={picker.listId}
              aria-autocomplete="list"
              aria-activedescendant={picker.activeOptionId}
              autoComplete="off"
              placeholder="Search countries"
              maxLength={120}
              value={picker.query}
              onChange={(event) => {
                picker.changeQuery(event.target.value)
              }}
              onKeyDown={picker.handleSearchKey}
              className="h-10 w-full rounded-input border border-hairline bg-surface-canvas px-3 text-base text-ink placeholder:text-ink-muted-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary-active"
            />
            <div
              ref={picker.list}
              id={picker.listId}
              role="listbox"
              aria-label="Countries"
              tabIndex={-1}
              className="relative mt-1 max-h-56 overflow-y-auto overscroll-contain"
            >
              {picker.matches.map((country) => {
                const selected = country.code === props.countryCode
                const id = picker.optionId(country.code)
                const active = id === picker.activeOptionId
                const background = active
                  ? 'bg-surface-cream-strong'
                  : 'hover:bg-surface-soft'
                return (
                  <div
                    key={country.code}
                    id={id}
                    role="option"
                    tabIndex={-1}
                    aria-selected={selected}
                    onMouseDown={(event) => {
                      event.preventDefault()
                    }}
                    onClick={() => {
                      picker.choose(country)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        picker.choose(country)
                      }
                    }}
                    className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-3 py-1.5 text-body text-ink aria-selected:font-semibold aria-selected:text-brand-primary-active ${background}`}
                  >
                    <CountryLabel country={country} lazy />
                    {selected && (
                      <span aria-hidden="true" className="ml-auto">
                        ✓
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
            <p
              role="status"
              className={
                countryCount === 0
                  ? 'px-3 py-2 text-body text-ink-muted'
                  : 'sr-only'
              }
            >
              {status}
            </p>
          </div>
        )}
      </Field>
    </fieldset>
  )
}
