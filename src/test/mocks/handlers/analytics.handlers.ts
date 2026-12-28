import { HttpResponse, http } from 'msw'
import { buildDashboard } from '@/test/factories/analytics.factory'
import { apiPath, requireContext } from './context'
export const analyticsHandlers = [
  http.get(
    apiPath('/analytics/dashboard'),
    ({ request }) =>
      requireContext(request) ?? HttpResponse.json(buildDashboard()),
  ),
  http.get(
    apiPath('/analytics/low-stock'),
    ({ request }) =>
      requireContext(request) ?? HttpResponse.json({ lowStock: [] }),
  ),
  http.get(
    apiPath('/analytics/recent-orders'),
    ({ request }) =>
      requireContext(request) ?? HttpResponse.json({ orders: [] }),
  ),
]
