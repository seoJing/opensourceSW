import { describe, expect, it, vi } from 'vitest'
import { createDemoApi } from './demoApi'

it('posts registration with the guest CSRF token and accepts a 201 response', async () => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ authenticated: false, user: null, csrfToken: 'guest' }))
    .mockResolvedValueOnce(Response.json({ id: 'account:test', loginId: 'reader', displayName: 'Reader' }, { status: 201 }))
  const api = createDemoApi(fetcher)
  await api.getSession()
  const input = { loginId: 'Reader', password: 'fixture-password', displayName: 'Reader' }
  await expect(api.register(input)).resolves.toMatchObject({ loginId: 'reader' })
  const [url, init] = fetcher.mock.calls[1]
  expect(url).toBe('/api/v1/auth/register')
  expect(init?.method).toBe('POST')
  expect(new Headers(init?.headers).get('X-CSRF-TOKEN')).toBe('guest')
  expect(JSON.parse(String(init?.body))).toEqual(input)
})

describe('demo API', () => {
  it('uses a same-origin cookie and rotates CSRF tokens across login and logout', async () => {
    const guest = { authenticated: false, user: null }
    const user = { authenticated: true, user: { id: 'member', displayName: '회원' } }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ ...guest, csrfToken: 'before' }))
      .mockResolvedValueOnce(Response.json({ ...user, csrfToken: 'after' }))
      .mockResolvedValueOnce(Response.json({ menu: null }))
      .mockResolvedValueOnce(Response.json({ ...guest, csrfToken: 'guest' }))
    const api = createDemoApi(fetcher)
    await api.getSession()
    await api.login({ loginId: 'member', password: 'test-password' })
    await api.recommend(['previous'])
    await api.logout()
    expect(fetcher.mock.calls.map(([url, init]) => [url, init?.method, init?.credentials, new Headers(init?.headers).get('X-CSRF-TOKEN')])).toEqual([
      ['/api/v1/auth/session', 'GET', 'same-origin', null],
      ['/api/v1/auth/session', 'POST', 'same-origin', 'before'],
      ['/api/v1/menu-recommendations', 'POST', 'same-origin', 'after'],
      ['/api/v1/auth/session', 'DELETE', 'same-origin', 'after'],
    ])
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({ loginId: 'member', password: 'test-password' })
    expect(JSON.parse(String(fetcher.mock.calls[2][1]?.body))).toEqual({ excludedMenuIds: ['previous'] })
  })

  it('rejects SPA HTML and exposes structured HTTP errors and Retry-After', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }))
      .mockResolvedValueOnce(Response.json({ code: 'TOO_MANY_ATTEMPTS', message: '제한', errors: [] }, {
        status: 429, headers: { 'Retry-After': '12' },
      }))
    const api = createDemoApi(fetcher)
    await expect(api.getSession()).rejects.toMatchObject({ status: 200, code: 'INVALID_RESPONSE' })
    await expect(api.login({ loginId: 'member', password: 'test-password' })).rejects.toMatchObject({
      status: 429, code: 'TOO_MANY_ATTEMPTS', retryAfter: 12,
    })
  })

  it('preserves the status of malformed JSON and rejects invalid session payloads', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{', { status: 503, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(Response.json({ authenticated: true, user: null, csrfToken: 'test-token' }))
    const api = createDemoApi(fetcher)
    await expect(api.getSession()).rejects.toMatchObject({ status: 503, code: 'INVALID_RESPONSE' })
    await expect(api.getSession()).rejects.toMatchObject({ status: 200, code: 'INVALID_RESPONSE' })
  })

  it('requires a saved response for the version that was submitted', async () => {
    const saved = { saved: true, questionnaireVersion: 'v0.1.0', answers: [], updatedAt: '2026-12-01T00:00:00Z' }
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ saved: false, questionnaireVersion: null, answers: [], updatedAt: null }))
      .mockResolvedValueOnce(Response.json({ ...saved, questionnaireVersion: 'old' }))
      .mockResolvedValueOnce(Response.json(saved))
    const api = createDemoApi(fetcher)
    const body = { questionnaireVersion: 'v0.1.0', answers: [] }
    await expect(api.savePreferences(body)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    await expect(api.savePreferences(body)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    await expect(api.savePreferences(body)).resolves.toEqual(saved)
  })

  it('keeps a valid recommendation card when the cafe coordinates are invalid', async () => {
    const cafe = { id: 'cafe', name: '카페', roadAddress: '수원', location: { latitude: 110, longitude: 127 }, directionsUrl: null }
    const menu = { id: 'menu', cafeId: cafe.id, name: '메뉴', description: '', imageUrl: null, imageAlt: '', isDemo: false, cafe }
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ menu }))
    await expect(createDemoApi(fetcher).recommend([])).resolves.toEqual({ menu: { ...menu, cafe: { ...cafe, location: null } } })
  })
})
