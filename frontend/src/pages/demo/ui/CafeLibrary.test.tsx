import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createDemoApi, type Cafe, type DemoApi, type LibrarySnapshot, type Menu } from '../api/demoApi'
import { emptyLibrary, libraryKey, persistLibrary, readLibrary } from '../model/library'
import { MapExperience } from './MapExperience'

vi.mock('./DemoMap', () => ({ DemoMap: () => <div aria-label="행궁동 카페 지도" /> }))
const cafe: Cafe = { id: 'cafe', name: '테스트 카페', roadAddress: '행궁로', location: { latitude: 37.27, longitude: 127.01 }, directionsUrl: null }
const first: Menu = { id: 'one', cafeId: cafe.id, cafe, name: '테스트 메뉴', description: '', imageUrl: null, imageAlt: '테스트 메뉴', isDemo: false }
const next = vi.fn()

beforeEach(() => {
  localStorage.clear()
  next.mockClear()
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true, value(this: HTMLDialogElement) { this.open = true },
  })
})
afterEach(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  vi.restoreAllMocks()
})

function page(id: string, mock = false, libraryApi?: DemoApi) {
  return <MapExperience key={id} user={{ id, displayName: id }} mock={mock} libraryApi={libraryApi}
    history={[first]} error="" empty={false} busy={false} onNext={next} onReset={vi.fn()} onResurvey={vi.fn()} onLogout={vi.fn()} />
}

function serverLibrary(importState: LibrarySnapshot['importState'] = 'closed'): LibrarySnapshot {
  return { ...emptyLibrary(), settings: { record: true, sort: 'recent' }, importState }
}

it('asks before importing and only writes the initial recommendation after a decision', async () => {
  const key = libraryKey('member', false)
  const favorite = { cafe, menus: [first], seenAt: 1 }
  persistLibrary(key, { ...emptyLibrary(), favorites: [favorite], settings: { theme: 'dark-only', record: true, sort: 'name' } })
  const transport = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(serverLibrary('eligible')))
    .mockResolvedValueOnce(Response.json({ ...serverLibrary('imported'), favorites: [favorite] }))
    .mockResolvedValueOnce(Response.json({ ...serverLibrary('imported'), favorites: [favorite] }))
  render(page('member', false, createDemoApi(transport)))
  await screen.findByRole('button', { name: '데이터 옮기기' })
  expect(transport).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: '추천 카페 즐겨찾기' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: '데이터 옮기기' }))
  await waitFor(() => expect(transport).toHaveBeenCalledTimes(3))
  expect(transport.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/me/library', '/api/v1/me/library/import', '/api/v1/me/library/visits/cafe',
  ])
  const [, request] = transport.mock.calls[1]
  expect(new Headers(request?.headers).get('X-Expected-User')).toBe('member')
  expect(JSON.parse(String(request?.body))).toMatchObject({ favorites: [{ id: 'cafe', menuIds: ['one'] }], settings: { sort: 'name' } })
  expect(String(request?.body)).not.toContain('dark-only')
  expect(readLibrary(key).favorites).toHaveLength(1)
})

it('shows an explicit load error and retries without disabling the recommendation', async () => {
  const transport = vi.fn<typeof fetch>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json(serverLibrary()))
    .mockResolvedValueOnce(Response.json(serverLibrary()))
  render(page('member', false, createDemoApi(transport)))
  await waitFor(() => expect(transport).toHaveBeenCalledOnce())
  fireEvent.click(screen.getByRole('button', { name: '내 카페' }))
  await screen.findByText('내 카페 데이터를 불러오지 못했어요.')
  expect(screen.queryByText('조회한 카페 목록이 비어 있어요.')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /자세히 보기/ })).toBeEnabled()
  const retry = screen.getByRole('button', { name: '다시 불러오기' })
  await waitFor(() => expect(retry).toBeEnabled())
  fireEvent.click(retry)
  expect(await screen.findByRole('dialog', { name: '내 카페' })).toBeInTheDocument()
})

it('aborts a previous account load and ignores its late favorite data', async () => {
  let finishFirst!: (value: Response) => void
  const transport = vi.fn<typeof fetch>()
    .mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve }))
    .mockResolvedValueOnce(Response.json(serverLibrary()))
    .mockResolvedValueOnce(Response.json(serverLibrary()))
  const client = createDemoApi(transport)
  const { rerender } = render(page('old', false, client))
  await waitFor(() => expect(transport).toHaveBeenCalledOnce())
  const oldSignal = transport.mock.calls[0][1]?.signal
  rerender(page('new', false, client))
  await waitFor(() => expect(transport).toHaveBeenCalledTimes(3))
  expect(oldSignal?.aborted).toBe(true)
  await act(async () => finishFirst(Response.json({ ...serverLibrary(), favorites: [{ cafe, menus: [first], seenAt: 1 }] })))
  expect(screen.getByRole('button', { name: '추천 카페 즐겨찾기' })).toHaveAttribute('aria-pressed', 'false')
})

it('keeps a favorite across remounts, filters viewed cafes, and isolates account data', async () => {
  const { rerender } = render(page('one'))
  expect(screen.getByText(/현재 지도 범위 밖/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '추천 카페 즐겨찾기' }))
  await waitFor(() => expect(readLibrary(libraryKey('one', false)).viewed).toHaveLength(1))
  expect(readLibrary(libraryKey('one', false)).favorites).toHaveLength(1)
  rerender(page('other'))
  expect(screen.getByRole('button', { name: '추천 카페 즐겨찾기' })).toHaveAttribute('aria-pressed', 'false')
  rerender(page('one'))
  expect(screen.getByRole('button', { name: '추천 카페 즐겨찾기' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: '내 카페' }))
  const dialog = screen.getByRole('dialog', { name: '내 카페' })
  fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: '없는 이름' } })
  expect(within(dialog).getByText('검색 결과가 없어요.')).toBeVisible()
  fireEvent.click(within(dialog).getByRole('button', { name: '검색어 초기화' }))
  expect(within(dialog).getByText(cafe.name)).toBeVisible()
  expect(next).not.toHaveBeenCalled()
})

it('applies theme and requires confirmation before clearing favorites', async () => {
  render(page('member'))
  fireEvent.click(screen.getByRole('button', { name: '추천 카페 즐겨찾기' }))
  fireEvent.click(screen.getByRole('button', { name: '내 카페' }))
  const dialog = within(screen.getByRole('dialog', { name: '내 카페' }))
  fireEvent.click(dialog.getByRole('button', { name: '사용자 설정' }))
  fireEvent.change(dialog.getByLabelText('화면 테마'), { target: { value: 'dark-only' } })
  await waitFor(() => expect(readLibrary(libraryKey('member', false)).settings.theme).toBe('dark-only'))
  fireEvent.click(dialog.getByRole('button', { name: '즐겨찾기 전체 삭제' }))
  expect(readLibrary(libraryKey('member', false)).favorites).toHaveLength(1)
  fireEvent.click(dialog.getByRole('button', { name: '확인' }))
  await waitFor(() => expect(readLibrary(libraryKey('member', false)).favorites).toHaveLength(0))
})

it('shows the saved visit time and removes only the selected history entry', async () => {
  render(page('reader'))
  await waitFor(() => expect(readLibrary(libraryKey('reader', false)).recentMenus).toHaveLength(1))
  const [entry] = readLibrary(libraryKey('reader', false)).recentMenus
  fireEvent.click(screen.getByRole('button', { name: '내 카페' }))
  const dialog = within(screen.getByRole('dialog', { name: '내 카페' }))
  const tab = dialog.getByRole('button', { name: '최근 본 메뉴' })
  fireEvent.click(tab)
  expect(tab).toHaveAttribute('aria-pressed', 'true')
  expect(dialog.getByRole('time')).toHaveAttribute('datetime', new Date(entry.seenAt).toISOString())
  fireEvent.click(dialog.getByRole('button', { name: `${first.name} 기록 삭제` }))
  expect(dialog.getByText('최근 본 메뉴 목록이 비어 있어요.')).toBeVisible()
  expect(readLibrary(libraryKey('reader', false)).recentCafes).toHaveLength(1)
})
