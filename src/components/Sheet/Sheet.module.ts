import { type ReactNode, useCallback, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { MOTION_EXIT_MS } from '@/lib/motion'
import { usePresence } from '@/lib/usePresence'
import { useSheetDrag } from './useSheetDrag'

type Props = {
  open: boolean
  onClose: () => void
  label: string
  children: ReactNode
}
export function useSheet({ open, onClose }: Props) {
  const sheetRef = useRef<HTMLDivElement>(null)
  const closeAction = useRef(onClose)
  useEffect(() => {
    closeAction.current = onClose
  }, [onClose])
  const { rendered, exiting, requestClose, finishExit } = usePresence(
    open,
    MOTION_EXIT_MS.sheet,
  )
  const close = useCallback(() => {
    requestClose(() => {
      closeAction.current()
    })
  }, [requestClose])
  const active = open && rendered && !exiting
  useSheetDrag(sheetRef, active, close)

  useEffect(() => {
    if (!active) return

    const trigger = document.activeElement
    sheetRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest('dialog[open]')
      )
        return
      if (event.key === 'Escape') {
        close()
        return
      }
      if (event.key !== 'Tab' || !sheetRef.current) return
      const focusable = Array.from(
        sheetRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), textarea, select, [tabindex]:not([tabindex="-1"])',
        ),
      )
      const first = focusable.at(0)
      const last = focusable.at(-1)
      const active = document.activeElement
      if (!first || !last) {
        if (active === sheetRef.current) event.preventDefault()
        return
      }
      if (!sheetRef.current.contains(active)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      } else if (
        event.shiftKey &&
        (active === first || active === sheetRef.current)
      ) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    const scrollY = window.scrollY
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.scrollTo(0, scrollY)

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    }
  }, [active, close])
  return { sheetRef, rendered, exiting, requestClose: close, finishExit }
}

export function useSheetClose(fallback: string) {
  const navigate = useNavigate()
  return useCallback(() => {
    const state: unknown = window.history.state
    const idx =
      state &&
      typeof state === 'object' &&
      'idx' in state &&
      typeof state.idx === 'number'
        ? state.idx
        : undefined
    if (typeof idx === 'number' && idx > 0) navigate(-1)
    else navigate(fallback, { replace: true })
  }, [navigate, fallback])
}
