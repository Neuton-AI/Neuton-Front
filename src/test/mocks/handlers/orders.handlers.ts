import { HttpResponse, http } from 'msw'
import { buildOrder } from '@/test/factories/order.factory'
import { requireTestValue } from '@/test/requireTestValue'
import { apiPath, requireContext } from './context'

export const ordersHandlers = [
  http.get(
    apiPath('/orders'),
    ({ request }) =>
      requireContext(request) ?? HttpResponse.json({ orders: [], total: 0 }),
  ),
  http.get(
    apiPath('/orders/:id'),
    ({ request, params }) =>
      requireContext(request) ??
      HttpResponse.json({
        order: {
          ...buildOrder({
            id: String(params.id),
            shopId: requireTestValue(request.headers.get('x-shop-id')),
          }),
          items: [],
        },
      }),
  ),
  http.post(
    apiPath('/orders'),
    ({ request }) =>
      requireContext(request) ??
      HttpResponse.json({
        order: buildOrder({ id: 'new-order' }),
        totals: { netProfit: 6 },
      }),
  ),
]
