import type React from 'react'
import { IconClose, IconSearch } from '@/components/icons'
import type { useAllergenPicker } from '../AllergenPicker.module'

type Picker = ReturnType<typeof useAllergenPicker>

interface IAllergenSuggestions {
  picker: Picker
}

export const AllergenSuggestions: React.FC<IAllergenSuggestions> = ({
  picker,
}) => {
  if (!picker.rendered) return null
  return (
    <dialog
      ref={picker.dialogRef}
      aria-label="Add allergen"
      aria-modal="true"
      aria-hidden={picker.exiting || undefined}
      data-exiting={picker.exiting ? 'true' : undefined}
      onCancel={(event) => {
        event.preventDefault()
        picker.dismiss()
      }}
      onClose={() => {
        if (!picker.exiting) picker.dismiss()
      }}
      onClick={picker.onBackdropClick}
      onTransitionEnd={picker.finishExit}
      className="allergen-popover fixed m-0 max-w-none overflow-auto rounded-panel border border-hairline bg-white p-3 text-ink shadow-menu"
    >
      <div className="flex h-11 shrink-0 items-center gap-2.5 rounded-input border-1.5 border-brand-primary pl-3.5 pr-3">
        <IconSearch className="h-4.5 w-4.5 shrink-0 text-ink-muted" />
        <input
          ref={picker.inputRef}
          role="combobox"
          aria-label="Search allergens"
          aria-autocomplete="list"
          aria-expanded={picker.open}
          aria-controls={picker.listId}
          tabIndex={picker.exiting ? -1 : undefined}
          aria-activedescendant={
            picker.suggestions.length
              ? `${picker.listId}-${picker.activeIndex}`
              : undefined
          }
          autoComplete="off"
          placeholder="Search allergens"
          maxLength={40}
          value={picker.query}
          onChange={(event) => {
            picker.changeQuery(event.target.value)
          }}
          onKeyDown={picker.onKeyDown}
          className="min-w-0 flex-1 bg-transparent text-base leading-5"
        />
        {picker.query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={picker.clear}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-pill bg-surface-card text-ink-body"
          >
            <IconClose className="h-2.5 w-2.5" />
          </button>
        ) : null}
      </div>
      <div
        id={picker.listId}
        role="listbox"
        aria-label="Allergen suggestions"
        className="mt-2 max-h-40 overflow-y-auto"
      >
        {picker.suggestions.map((name, index) => (
          <button
            key={name}
            id={`${picker.listId}-${index}`}
            role="option"
            type="button"
            tabIndex={-1}
            aria-label={name}
            aria-selected={index === picker.activeIndex}
            onClick={() => {
              picker.choose(name)
            }}
            onMouseDown={(event) => {
              event.preventDefault()
            }}
            onPointerMove={() => {
              picker.setActiveIndex(index)
            }}
            className={`flex h-10 w-full shrink-0 items-center rounded-input px-3 text-left text-body leading-5 text-ink-body ${index === picker.activeIndex ? 'bg-surface-soft' : ''}`}
          >
            <span>
              <strong className="font-bold text-ink">
                {name.slice(0, picker.search.length)}
              </strong>
              {name.slice(picker.search.length)}
            </span>
          </button>
        ))}
      </div>
      {picker.suggestions.length === 0 ? (
        <p role="status" className="px-3 py-2 text-sm text-ink-muted">
          No matching allergens
        </p>
      ) : null}
    </dialog>
  )
}
