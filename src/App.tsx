import type React from 'react'
import { Route, Routes, useMatch } from 'react-router-dom'
import { googleCompletionPath } from '@/features/auth/google-return'
import { useAppChrome } from '@/features/pwa/useAppChrome'
import { SyncStatus } from '@/features/sync/SyncStatus'
import { AuthPage } from '@/pages/AuthPage/AuthPage'
import { GoogleCompletionPage } from '@/pages/AuthPage/GoogleCompletionPage'
import { ErrorPage } from '@/pages/ErrorPage/ErrorPage'
import { LandingPage } from '@/pages/LandingPage/LandingPage'
import {
  PrivacyPage,
  RefundsPage,
  TermsPage,
} from '@/pages/LegalPage/LegalPage'
import { RequireAuth, RootRedirect } from './AppGate'
import { AuthenticatedRoutes } from './AppRoutes'

export const App: React.FC = () => {
  useAppChrome()
  const completingGoogle = useMatch({
    path: googleCompletionPath,
    caseSensitive: true,
  })
  return (
    <>
      {!completingGoogle && <SyncStatus />}
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/landing" element={<LandingPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/refunds" element={<RefundsPage />} />
        <Route path="/signin" element={<AuthPage mode="signin" />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route
          path={googleCompletionPath}
          caseSensitive
          element={<GoogleCompletionPage />}
        />
        <Route path="/error" element={<ErrorPage />} />
        <Route
          path="/*"
          element={
            <RequireAuth>
              <AuthenticatedRoutes />
            </RequireAuth>
          }
        />
      </Routes>
    </>
  )
}
