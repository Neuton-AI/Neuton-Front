import { type ProxyContext, proxyApiRequest } from '../api-proxy'

export function onRequest(context: ProxyContext) {
  return proxyApiRequest(context)
}
