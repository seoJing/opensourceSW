import { useEffect, useRef, useState } from 'react'
import type { AccountSettings, Cafe, LibraryCollection, Menu } from '../api/demoApi'
import { distanceLabel, distanceMeters, type Coordinates } from '../model/geo'
import { defaultSettings, sortCafes, type Library, type Sort, type Theme } from '../model/library'
import { Glyph, type IconName } from './Icons'
import { MenuImage } from './MenuImage'

type Tab = 'viewed' | 'favorites' | 'recentMenus' | 'recentCafes' | 'settings'
const tabs: Record<Tab, string> = {
  viewed: '조회한 카페', favorites: '즐겨찾기', recentMenus: '최근 본 메뉴', recentCafes: '최근 본 카페', settings: '사용자 설정',
}
export type LibraryEdit = { kind: 'settings'; value: Partial<AccountSettings> } |
  { kind: 'delete'; collection: LibraryCollection; id?: string }

type Props = {
  library: Library
  update: (change: (current: Library) => Library, edit?: LibraryEdit) => void
  server?: boolean
  saving?: boolean
  location: Coordinates | null
  locate: () => void
  locating: boolean
  locationError: string
  feedback: string
  openCafe: (cafe: Cafe, menu?: Menu) => void
  toggleFavorite: (cafe: Cafe, menu?: Menu) => void
  close: () => void
}

const sorts: Record<Sort, string> = { recent: '최근 조회순', name: '이름순', distance: '가까운 순' }
const themes: Record<Theme, string> = { 'light-only': '라이트', 'dark-only': '다크', system: '시스템 설정 따르기' }

const tabIcons: Record<Tab, IconName> = { viewed: 'pin', favorites: 'heart', recentMenus: 'cup', recentCafes: 'clock', settings: 'settings' }
const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })

function ViewedTime({ at }: { at: number }) {
  const date = new Date(at)
  return Number.isFinite(date.getTime()) && <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time>
}

function LibraryImage({ menu }: { menu?: Menu }) {
  return <span className="library-thumbnail"><MenuImage key={menu?.imageUrl} url={menu?.imageUrl ?? null} alt="" /></span>
}

export function CafeLibrary({ library, update, location, locate, locating, locationError, feedback, openCafe, toggleFavorite, close, server = false, saving = false }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const confirmButton = useRef<HTMLButtonElement>(null)
  const [tab, setTab] = useState<Tab>('viewed')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState(library.settings.sort)
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [confirmation, setConfirmation] = useState<{ label: string; action: (current: Library) => Library; edit: LibraryEdit }>()
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal() }, [])
  useEffect(() => { if (confirmation) confirmButton.current?.focus() }, [confirmation])

  const favoriteIds = new Set(library.favorites.map(row => row.cafe.id))
  const rows = tab === 'recentMenus' || tab === 'settings' ? [] : sortCafes(
    library[tab].filter(row => tab !== 'viewed' || !favoritesOnly || favoriteIds.has(row.cafe.id)),
    tab === 'viewed' ? query : '', tab === 'recentCafes' ? 'recent' : sort, location)
  const open = (cafe: Cafe, menu?: Menu) => {
    dialog.current?.close()
    close()
    openCafe(cafe, menu)
  }
  const settings = (change: Partial<Library['settings']>) => {
    const { record, sort } = change
    update(current => ({ ...current, settings: { ...current.settings, ...change } }),
      record !== undefined || sort !== undefined ? { kind: 'settings', value: { record, sort } } : undefined)
  }

  return <dialog ref={dialog} className="cafe-library" aria-labelledby="cafe-library-title" onCancel={close} onClose={close}>
    <header><h2 id="cafe-library-title">내 카페</h2><button type="button" className="library-icon" aria-label="닫기" onClick={close}><Glyph name="close" /></button></header>
    <nav aria-label="내 카페 메뉴" className="library-tabs">
      {(Object.keys(tabs) as Tab[]).map(id => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}><Glyph name={tabIcons[id]} size={18} />{tabs[id]}</button>)}
    </nav>
    <div className="library-body">
    <div className="library-announcement" role="status">{feedback || (saving ? '내 카페 동기화 중…' : '')}</div>
    {tab === 'settings' ? <section className="library-settings" aria-label="사용자 설정">
      <p>{server ? '목록과 기본 설정은 계정에 저장돼요. 화면 테마는 이 브라우저에만 저장돼요.' : '설정과 목록은 이 브라우저의 계정별 저장값이며, 조회 당시의 정보가 표시됩니다.'}</p>
      <fieldset><legend>화면 설정</legend>
      <label>화면 테마 <select disabled={saving} value={library.settings.theme} onChange={e => settings({ theme: e.target.value as Theme })}>
        {Object.entries(themes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      </fieldset><fieldset><legend>카페 탐색</legend>
      <label>카페 기본 정렬 <select disabled={saving} value={library.settings.sort} onChange={e => {
        const value = e.target.value as Sort
        setSort(value)
        settings({ sort: value })
      }}>{Object.entries(sorts).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <p>거리순은 위치를 확인한 후 직선거리로 정렬해요.</p></fieldset>
      <fieldset><legend>조회 기록</legend>
      <label className="library-switch"><input type="checkbox" role="switch" disabled={saving} checked={library.settings.record} onChange={e => settings({ record: e.target.checked })} /> 최근 조회 기록 저장</label>
      {!library.settings.record && <p>저장된 기록은 아래에서 삭제할 수 있어요.</p>}
      {([
        ['recentMenus', '최근 본 메뉴'], ['recentCafes', '최근 본 카페'],
      ] as const).map(([key, name]) => <button className="library-danger" key={key} type="button"
        onClick={() => setConfirmation({ label: `${name} 전체 삭제`, action: current => ({ ...current, [key]: [] }), edit: { kind: 'delete', collection: key } })}>{name} 전체 삭제</button>)}
      </fieldset><fieldset><legend>데이터 관리</legend>
      {([['favorites', '즐겨찾기'], ['viewed', '조회한 카페']] as const).map(([key, name]) =>
        <button className="library-danger" key={key} type="button" onClick={() => setConfirmation({
          label: `${name} 전체 삭제`, action: current => ({ ...current, [key]: [] }), edit: { kind: 'delete', collection: key },
        })}>{name} 전체 삭제</button>)}
      <button type="button" className="library-danger" onClick={() => setConfirmation({
        label: server ? '설정 초기화' : '로컬 설정 초기화', action: current => ({ ...current, settings: defaultSettings }),
        edit: { kind: 'settings', value: { sort: defaultSettings.sort, record: defaultSettings.record } },
      })}>{server ? '설정 초기화' : '로컬 설정 초기화'}</button></fieldset>
    </section> : <>
      {tab === 'viewed' && <div className="library-filters">
        <div className="library-search"><Glyph name="search" size={20} /><input aria-label="조회한 카페 내 검색" placeholder="조회한 카페 내 검색" type="search" value={query} onChange={e => setQuery(e.target.value)} />
          {query && <button type="button" className="library-icon" aria-label="검색어 초기화" onClick={() => setQuery('')}><Glyph name="close" size={18} /></button>}</div>
        <label><input type="checkbox" checked={favoritesOnly} onChange={e => setFavoritesOnly(e.target.checked)} /> 즐겨찾기만 보기</label>
      </div>}
      {(tab === 'viewed' || tab === 'favorites') && <div className="library-filters">
        <label>카페 정렬 <select value={sort === 'distance' && !location ? 'recent' : sort} onChange={e => setSort(e.target.value as Sort)}>
          {Object.entries(sorts).map(([id, label]) => <option key={id} value={id} disabled={id === 'distance' && !location}>{label}</option>)}
        </select></label>
        {!location && <button type="button" className="library-chip" disabled={locating} onClick={locate}><Glyph name="location" size={18} />{locating ? '위치 확인 중' : '현재 위치 확인'}</button>}
        {location && <span className="library-location"><Glyph name="check" size={16} />위치 확인 완료 · 직선거리</span>}
        {locationError && <p className="library-feedback" role="status"><Glyph name="location" size={18} />{locationError}</p>}
      </div>}
      <p className="library-result" role="status">{tab === 'recentMenus' ? library.recentMenus.length : rows.length}개</p>
      {tab === 'recentMenus' ? <ul className="library-list">
        {library.recentMenus.map(({ menu, seenAt }) => <li key={menu.id}>
          <button type="button" className="library-card-link" onClick={() => open(menu.cafe, menu)}><LibraryImage menu={menu} /><span className="library-card-copy"><strong>{menu.name}</strong><span>{menu.cafe.name}</span><ViewedTime at={seenAt} /></span><Glyph name="chevron" size={18} /></button>
          <button type="button" disabled={saving} className="library-icon library-danger" onClick={() => update(current => ({ ...current, recentMenus: current.recentMenus.filter(row => row.menu.id !== menu.id) }), { kind: 'delete', collection: 'recentMenus', id: menu.id })} aria-label={`${menu.name} 기록 삭제`}><Glyph name="trash" size={18} /></button>
        </li>)}
      </ul> : <ul className="library-list">
        {rows.map(({ cafe, menus, seenAt }) => <li key={cafe.id}>
          <button type="button" className="library-card-link" onClick={() => open(cafe, menus[0])}>
            <LibraryImage menu={menus[0]} /><span className="library-card-copy">
            <strong>{cafe.name}</strong><span>{cafe.roadAddress}</span>
            {menus.length > 0 && <span>조회한 메뉴 · {menus.map(menu => menu.name).join(', ')}</span>}
            {location && <span className="library-distance">{distanceLabel(distanceMeters(location, cafe.location)) || '거리 확인 불가'}</span>}
            {tab === 'recentCafes' && <ViewedTime at={seenAt} />}
            </span><Glyph name="chevron" size={18} />
          </button>
          <button type="button" disabled={saving} className="library-icon" aria-label={`${cafe.name} 즐겨찾기`} aria-pressed={favoriteIds.has(cafe.id)}
            onClick={() => toggleFavorite(cafe, menus[0])}><Glyph name={favoriteIds.has(cafe.id) ? 'heartFilled' : 'heart'} size={20} /></button>
          {tab === 'recentCafes' && <button type="button" disabled={saving} className="library-icon library-danger" aria-label={`${cafe.name} 기록 삭제`}
            onClick={() => update(current => ({ ...current, recentCafes: current.recentCafes.filter(row => row.cafe.id !== cafe.id) }), { kind: 'delete', collection: 'recentCafes', id: cafe.id })}><Glyph name="trash" size={18} /></button>}
        </li>)}
      </ul>}
      {(tab === 'recentMenus' ? !library.recentMenus.length : !rows.length) && <div className="library-empty"><Glyph name={query && tab === 'viewed' ? 'search' : tabIcons[tab]} size={26} /><strong>{query && tab === 'viewed' ? '검색 결과가 없어요.' : `${tabs[tab]} 목록이 비어 있어요.`}</strong><p>{query && tab === 'viewed' ? '다른 이름, 주소 또는 메뉴로 검색해 보세요.' : '추천 화면에서 카페와 메뉴를 둘러보세요.'}</p></div>}
    </>}
    {confirmation && <section className="library-confirm" aria-label="변경 확인">
      <strong>{confirmation.label}을 진행할까요?</strong>
      <button type="button" disabled={saving} className="text-button" onClick={() => { update(confirmation.action, confirmation.edit); setConfirmation(undefined) }}>확인</button>
      <button ref={confirmButton} type="button" className="text-button" onClick={() => setConfirmation(undefined)}>취소</button>
    </section>}
    </div>
  </dialog>
}
