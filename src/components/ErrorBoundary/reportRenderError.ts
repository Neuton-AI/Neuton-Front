import {
  type EventEvent,
  faro,
  type TransportItem,
  TransportItemType,
} from '@grafana/faro-web-sdk'
import { matchPath } from 'react-router-dom'

const renderErrorType = 'ReactRenderError'
const routes = [
  '/',
  '/landing',
  '/signin',
  '/signup',
  '/auth/complete',
  '/error',
  '/dashboard',
  '/catalog',
  '/orders',
  '/orders/new',
  '/orders/:id',
  '/catalog/recipes/:id',
  '/catalog/recipes/:id/edit',
  '/catalog/receipts/:id',
  '/settings',
  '/settings/shop',
  '/settings/team',
  '/settings/plan',
  '/settings/invites',
  '/settings/security',
  '/capture',
]

function getRoutePattern(pathname: string): string {
  return routes.find((route) => matchPath(route, pathname)) ?? '/unmatched'
}

export function reportRenderError(
  pathname: string,
  componentStack: string | null | undefined,
) {
  const api: typeof faro.api | undefined = Object.hasOwn(faro, 'api')
    ? faro.api
    : undefined
  const frames = componentStack?.match(/^\s*at [\w.$<>-]+(?=\s|$)/gm) ?? []

  api?.pushError(new Error('React render failed'), {
    type: renderErrorType,
    stackFrames: [],
    context: {
      componentStack: frames.map((frame) => frame.trim()).join('\n'),
      route: getRoutePattern(pathname),
      environment: import.meta.env.MODE,
      version: import.meta.env.VITE_APP_VERSION || 'dev',
    },
  })
}

function redactFaroPageUrl(item: TransportItem): TransportItem {
  const page = item.meta.page
  if (!page?.url) return item

  const { origin, pathname } = new URL(page.url)
  const route = getRoutePattern(pathname)

  return {
    ...item,
    meta: { ...item.meta, page: { ...page, url: origin + route } },
  }
}

function isSuccessfulApiResource(
  attributes: EventEvent['attributes'],
): boolean {
  if (!attributes?.name) return false
  const status: unknown = Reflect.get(attributes, 'responseStatus')
  if (typeof status !== 'string' || !/^2\d{2}$/.test(status)) return false

  try {
    const url = new URL(attributes.name)
    return (
      url.origin === window.location.origin &&
      url.pathname.startsWith('/api/v1/')
    )
  } catch {
    return false
  }
}

export function prepareFaroItem(item: TransportItem): TransportItem | null {
  if (item.type === TransportItemType.EVENT) {
    const { payload } = item
    if (!('name' in payload)) return redactFaroPageUrl(item)
    const { name } = payload
    if (name === 'faro.tracing.fetch') return null
    if (
      name === 'faro.performance.resource' &&
      isSuccessfulApiResource(
        'attributes' in payload ? payload.attributes : undefined,
      )
    )
      return null
  }

  return redactFaroPageUrl(item)
}
