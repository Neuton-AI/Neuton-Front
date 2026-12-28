import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { apiFetchNoContent } from './apiResponse'

const path = '/shop/team/members/member-1'

function removeMember() {
  return apiFetchNoContent(path, {
    method: 'DELETE',
    userId: 'user-1',
    shopId: 'shop-1',
  })
}

describe('no-content API responses', () => {
  it('accepts the 204 returned by a team removal', async () => {
    server.use(
      http.delete(apiPath(path), () => new HttpResponse(null, { status: 204 })),
    )
    await expect(removeMember()).resolves.toBeUndefined()
  })

  it.each([
    { body: null, status: 200 },
    { body: '{"ok":true}', status: 200 },
  ])(
    'rejects a successful response outside the endpoint contract',
    async (response) => {
      server.use(
        http.delete(
          apiPath(path),
          () => new HttpResponse(response.body, { status: response.status }),
        ),
      )
      await expect(removeMember()).rejects.toThrow(
        'The server returned an invalid response.',
      )
    },
  )

  it('passes through authorization errors', async () => {
    server.use(
      http.delete(apiPath(path), () =>
        HttpResponse.json(
          { error: { code: 'FORBIDDEN', message: 'Access denied' } },
          { status: 403 },
        ),
      ),
    )
    await expect(removeMember()).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: 'Access denied',
      status: 403,
    })
  })
})
