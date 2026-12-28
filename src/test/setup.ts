import '@testing-library/jest-dom/vitest'
import { transferableAbortController } from 'node:util'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import { server } from './mocks/server'

const transferable = transferableAbortController()
Object.assign(globalThis, {
  AbortController: transferable.constructor,
  AbortSignal: transferable.signal.constructor,
})

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
})
afterEach(() => {
  server.resetHandlers()
})
afterAll(() => {
  server.close()
})

afterEach(() => {
  cleanup()
})

const urlApi: {
  createObjectURL?: (blob: Blob | MediaSource) => string
  revokeObjectURL?: (url: string) => void
} = URL
if (!urlApi.createObjectURL) urlApi.createObjectURL = () => 'blob:mock'
if (!urlApi.revokeObjectURL) urlApi.revokeObjectURL = () => undefined

window.scrollTo = () => undefined

if (!('idx' in (window.history.state ?? {}))) {
  window.history.replaceState({ idx: 0 }, '')
}

let previousHistory: { state: unknown; url: string }
beforeEach(() => {
  previousHistory = { state: window.history.state, url: window.location.href }
})
afterEach(() => {
  window.history.replaceState(previousHistory.state, '', previousHistory.url)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
