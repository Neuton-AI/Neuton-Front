import { IconChevronRight } from "@/components/icons";
import { Field } from "@/components/ui";
import { countryFlagUrl, type Country } from "./countries";
import { useCountryPicker, type CountryPickerProps } from "./CountryPicker.module";

function CountryLabel({ country, lazy = false }: { country: Country; lazy?: boolean }) {
  return (
    <>
      <img
        src={countryFlagUrl(country.code)}
        width={20}
        height={15}
        alt=""
        loading={lazy ? "lazy" : undefined}
        className="h-3.75 w-5 shrink-0 rounded-sm object-cover"
      />
      <span>{country.name}</span>
    </>
  );
}

export function CountryPicker(props: CountryPickerProps) {
  const picker = useCountryPicker(props);
  const triggerId = `${picker.id}-trigger`;
  const valueId = `${picker.id}-value`;
  const panelId = `${picker.id}-panel`;
  const listId = `${picker.id}-list`;

  return (
    <div ref={picker.root}>
      <Field label="Country" htmlFor={triggerId}>
        <button
          ref={picker.trigger}
          id={triggerId}
          type="button"
          aria-describedby={valueId}
          aria-expanded={picker.isOpen}
          aria-controls={picker.isOpen ? panelId : undefined}
          disabled={props.disabled}
          onClick={picker.toggle}
          className="flex min-h-10 w-full items-center justify-between gap-2 rounded-input border border-hairline bg-surface-canvas px-3 py-1.5 text-left text-body text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary-active disabled:opacity-50"
        >
          <span id={valueId} className="flex min-w-0 items-center gap-2">
            {picker.selected ? <CountryLabel country={picker.selected} /> : "Select a country"}
          </span>
          <IconChevronRight
            className={`size-4 shrink-0 text-ink-muted ${picker.isOpen ? "-rotate-90" : "rotate-90"}`}
          />
        </button>
        {picker.isOpen && (
          <div id={panelId} className="rounded-control border border-hairline bg-surface-canvas p-1.5 shadow-lg">
            <input
              ref={picker.search}
              type="text"
              role="combobox"
              aria-label="Search countries"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              autoComplete="off"
              placeholder="Search countries"
              value={picker.query}
              onChange={(event) => picker.setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
              className="h-10 w-full rounded-input border border-hairline bg-surface-canvas px-3 text-base text-ink placeholder:text-ink-muted-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary-active"
            />
            <ul
              id={listId}
              role="listbox"
              aria-label="Countries"
              className="mt-1 max-h-56 overflow-y-auto overscroll-contain"
            >
              {picker.matches.map((country) => {
                const selected = country.code === props.countryCode;
                return (
                  <li
                    key={country.code}
                    role="option"
                    aria-selected={selected}
                    onClick={() => picker.choose(country)}
                    className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-3 py-1.5 text-body text-ink hover:bg-surface-soft aria-selected:font-semibold aria-selected:text-brand-primary-active"
                  >
                    <CountryLabel country={country} lazy />
                    {selected && <span aria-hidden="true" className="ml-auto">✓</span>}
                  </li>
                );
              })}
            </ul>
            {picker.matches.length === 0 && (
              <p role="status" className="px-3 py-2 text-body text-ink-muted">No countries found</p>
            )}
          </div>
        )}
      </Field>
    </div>
  );
}
