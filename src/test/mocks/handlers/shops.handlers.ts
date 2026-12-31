import { HttpResponse, http } from 'msw'
import { buildShop } from '@/test/factories/shops.factory'
import { apiPath, requireContext } from './context'
export const shopsHandlers = [
  http.get(apiPath('/shop-invitations'), () =>
    HttpResponse.json({ invitations: [] }),
  ),
  http.get(
    apiPath('/shop'),
    ({ request }) =>
      requireContext(request) ?? HttpResponse.json({ shop: buildShop() }),
  ),
  http.post(
    apiPath('/shop/team/leave'),
    ({ request }) =>
      requireContext(request) ?? new HttpResponse(null, { status: 204 }),
  ),
]
