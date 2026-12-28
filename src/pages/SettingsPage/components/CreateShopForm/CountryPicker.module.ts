import type { FocusEvent, KeyboardEvent } from 'react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { type Country, countries } from './countries'

export interface CountryPickerProps {
  countryCode: string
  disabled: boolean
  onChange: (code: string) => void
}

function searchCountries(query: string) {
  const term = query.trim().toLowerCase()
  if (!term) return countries

  const exactCode = countries.find(({ code }) => code.toLowerCase() === term)
  const matchingNames = countries.filter(
    (country) =>
      country !== exactCode && country.name.toLowerCase().includes(term),
  )
  return exactCode ? [exactCode, ...matchingNames] : matchingNames
}

export function useCountryPicker({
  countryCode,
  disabled,
  onChange,
}: CountryPickerProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const root = useRef<HTMLFieldSetElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const listId = `${id}-list`
  const isOpen = open && !disabled
  const selected = countries.find(({ code }) => code === countryCode)
  const matches = isOpen ? searchCountries(query) : []
  const active = activeIndex === null ? undefined : matches[activeIndex]
  const optionId = (code: string) => `${listId}-${code}`
  const activeOptionId = active ? optionId(active.code) : undefined

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  useLayoutEffect(() => {
    if (!isOpen) return
    search.current?.focus()
    const element = panel.current
    if (typeof element?.scrollIntoView === 'function')
      element.scrollIntoView({ block: 'nearest' })
    function dismissOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !root.current?.contains(event.target)
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', dismissOutside, true)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true)
    }
  }, [isOpen])

  useLayoutEffect(() => {
    const results = list.current
    const option = activeOptionId
      ? document.getElementById(activeOptionId)
      : null
    if (!results || !option) return

    const top = option.offsetTop
    const bottom = top + option.offsetHeight
    if (top < results.scrollTop) {
      results.scrollTop = top
    } else if (bottom > results.scrollTop + results.clientHeight) {
      results.scrollTop = bottom - results.clientHeight
    }
  }, [activeOptionId, query])

  function openSearch(index: number | null) {
    setQuery('')
    setActiveIndex(index)
    setOpen(true)
  }

  function dismiss() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  function toggle() {
    if (disabled) return
    if (isOpen) {
      dismiss()
    } else {
      openSearch(null)
    }
  }

  function choose(country: Country) {
    if (disabled) return
    onChange(country.code)
    dismiss()
  }

  function handleTriggerKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (isOpen || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
    event.preventDefault()
    openSearch(event.key === 'ArrowDown' ? 0 : countries.length - 1)
  }

  function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      dismiss()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (active) choose(active)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (matches.length === 0) return

      const direction = event.key === 'ArrowDown' ? 1 : -1
      const lastIndex = matches.length - 1
      if (activeIndex === null) {
        setActiveIndex(direction === 1 ? 0 : lastIndex)
      } else {
        setActiveIndex(
          Math.max(0, Math.min(lastIndex, activeIndex + direction)),
        )
      }
    }
  }

  function changeQuery(value: string) {
    setQuery(value)
    setActiveIndex(0)
  }

  function handleBlur(event: FocusEvent<HTMLFieldSetElement>) {
    if (
      event.relatedTarget &&
      !event.currentTarget.contains(event.relatedTarget)
    ) {
      setOpen(false)
    }
  }

  return {
    root,
    trigger,
    search,
    panel,
    list,
    id,
    listId,
    isOpen,
    selected,
    matches,
    query,
    activeOptionId,
    optionId,
    changeQuery,
    toggle,
    choose,
    handleTriggerKey,
    handleSearchKey,
    handleBlur,
  }
}
