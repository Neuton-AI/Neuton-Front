import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { RUNTIME_PALETTE } from '@/design/palette'
import { CANONICAL_ORIGIN, canonicalUrl, useAppChrome } from './useAppChrome'

afterEach(() => {
  document.querySelector('meta[name="theme-color"]')?.remove()
  document.querySelector('link[rel="canonical"]')?.remove()
})

describe('app chrome', () => {
  it('pins the runtime palette to its global tokens', () => {
    expect(RUNTIME_PALETTE.canvas).toEqual({
      hex: '#FAF9F5',
      variable: '--color-surface-canvas',
    })
    expect(RUNTIME_PALETTE.capture).toEqual({
      hex: '#181715',
      variable: '--color-surface-dark',
    })
  })

  it('follows Capture entry, background return and exit, then restores document hints', () => {
    const theme = document.createElement('meta')
    theme.name = 'theme-color'
    theme.content = RUNTIME_PALETTE.canvas.hex
    document.head.append(theme)
    const { result, unmount } = renderHook(
      () => {
        useAppChrome()
        return useNavigate()
      },
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <MemoryRouter initialEntries={['/dashboard']}>
            {children}
          </MemoryRouter>
        ),
      },
    )

    expect(theme.content).toBe(RUNTIME_PALETTE.canvas.hex)
    act(() => {
      result.current('/capture?source=camera')
    })
    expect(theme.content).toBe(RUNTIME_PALETTE.capture.hex)
    expect(document.documentElement.style.colorScheme).toBe('dark')
    expect(
      document.documentElement.style.getPropertyValue('--app-background'),
    ).toBe(RUNTIME_PALETTE.capture.hex)

    theme.content = '#FFFFFF'
    act(() => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(theme.content).toBe(RUNTIME_PALETTE.capture.hex)
    theme.content = '#FFFFFF'
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(theme.content).toBe(RUNTIME_PALETTE.capture.hex)

    act(() => {
      result.current('/catalog')
    })
    expect(theme.content).toBe(RUNTIME_PALETTE.canvas.hex)
    expect(document.documentElement.style.colorScheme).toBe('light')
    unmount()
    expect(
      document.documentElement.style.getPropertyValue('--app-background'),
    ).toBe('')
    expect(document.documentElement.style.colorScheme).toBe('')
  })

  it('points index.html and route canonical links to https://neuton.food', () => {
    expect(CANONICAL_ORIGIN).toBe('https://neuton.food')
    expect(canonicalUrl('/')).toBe('https://neuton.food/')
    expect(canonicalUrl('/landing')).toBe('https://neuton.food/')
    expect(canonicalUrl('/signin/')).toBe('https://neuton.food/signin')
    expect(canonicalUrl('/signup')).toBe('https://neuton.food/signup')

    const indexHtml = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    const html = new DOMParser().parseFromString(indexHtml, 'text/html')
    const staticCanonical = html.querySelector('link[rel="canonical"]')
    expect(staticCanonical?.getAttribute('href')).toBe('https://neuton.food/')

    const canonical = document.createElement('link')
    canonical.rel = 'canonical'
    canonical.href = 'https://neuton.food/'
    document.head.append(canonical)

    const { result, unmount } = renderHook(
      () => {
        useAppChrome()
        return useNavigate()
      },
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <MemoryRouter initialEntries={['/signin']}>{children}</MemoryRouter>
        ),
      },
    )

    expect(canonical.getAttribute('href')).toBe('https://neuton.food/signin')
    act(() => {
      result.current('/signup')
    })
    expect(canonical.getAttribute('href')).toBe('https://neuton.food/signup')
    act(() => {
      result.current('/landing')
    })
    expect(canonical.getAttribute('href')).toBe('https://neuton.food/')

    unmount()
    expect(canonical.getAttribute('href')).toBe('https://neuton.food/')
  })
})
