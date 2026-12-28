import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { analyticsHandlers } from './handlers/analytics.handlers'
import { catalogHandlers } from './handlers/catalog.handlers'
import { apiPath } from './handlers/context'
import { ordersHandlers } from './handlers/orders.handlers'
import { shopsHandlers } from './handlers/shops.handlers'
export const server = setupServer(
  http.post(apiPath('/auth/csrf'), () =>
    HttpResponse.json({ token: 'test-csrf' }),
  ),
  ...ordersHandlers,
  ...catalogHandlers,
  ...shopsHandlers,
  ...analyticsHandlers,
)
