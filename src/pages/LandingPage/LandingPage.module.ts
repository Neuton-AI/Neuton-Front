import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'

export function useLandingPage() {
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()
  const { hash } = location
  const state: unknown = location.state
  const returnTo =
    state &&
    typeof state === 'object' &&
    'from' in state &&
    typeof state.from === 'string'
      ? state.from
      : undefined
  useEffect(() => {
    if (!hash) return
    const target = document.getElementById(hash.slice(1))
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView()
    }
  }, [hash])
  return {
    menuOpen,
    returnTo,
    handleToggleMenu: () => {
      setMenuOpen((open) => !open)
    },
    handleCloseMenu: () => {
      setMenuOpen(false)
    },
  }
}
