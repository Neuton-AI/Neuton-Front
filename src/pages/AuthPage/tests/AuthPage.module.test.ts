import { act } from '@testing-library/react'
import type * as reactRouter from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { formEvent } from '@/test/formEvent'
import { renderHookWithProviders } from '@/test/render'
import { useAuthPage } from '../AuthPage.module'

const boundary = vi.hoisted(() => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
  navigate: vi.fn(),
}))
vi.mock('@/features/auth/auth', () => ({
  signIn: boundary.signIn,
  signUp: boundary.signUp,
  googleSignInAvailable: () => Promise.resolve(false),
  startGoogleSignIn: () => Promise.resolve(undefined),
  useAuth: () => ({ session: null, loading: false }),
}))
vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof reactRouter>()),
  useNavigate: () => boundary.navigate,
}))
const event = formEvent()
beforeEach(() => {
  boundary.signIn.mockReset().mockResolvedValue(undefined)
  boundary.signUp.mockReset().mockResolvedValue(undefined)
  boundary.navigate.mockReset()
})
it('rejects invalid credentials before calling authentication', async () => {
  const { result } = renderHookWithProviders(() =>
    useAuthPage({ mode: 'signin' }),
  )
  await act(() => result.current.submit(event))
  expect(result.current.error).toBe('Email is required.')
  expect(boundary.signIn).not.toHaveBeenCalled()
})
it('reports failed authentication and resets errors when the route mode changes', async () => {
  boundary.signIn.mockRejectedValue(new Error('Wrong password'))
  const { result, rerender } = renderHookWithProviders(
    ({ mode }: { mode: 'signin' | 'signup' }) => useAuthPage({ mode }),
    {
      initialProps: { mode: 'signin' },
    },
  )
  act(() => {
    result.current.handleFieldChange('email', 'testtest@gmail.com')
    result.current.handleFieldChange('password', 'test-test-test-pass')
  })
  await act(() => result.current.submit(event))
  expect(result.current.error).toBe('Wrong password')
  expect(result.current.busy).toBe(false)
  rerender({ mode: 'signup' })
  expect(result.current.error).toBeNull()
  expect(result.current.isSignIn).toBe(false)
})
it('navigates after signup without a confirmation step', async () => {
  const { result } = renderHookWithProviders(() =>
    useAuthPage({ mode: 'signup' }),
  )
  act(() => {
    result.current.handleFieldChange('email', 'testtest@gmail.com')
    result.current.handleFieldChange('password', 'test-test-test-pass')
    result.current.handleFieldChange('fullName', 'Test User')
  })
  await act(() => result.current.submit(event))
  expect(boundary.navigate).toHaveBeenCalledWith('/dashboard', {
    replace: true,
  })
})
