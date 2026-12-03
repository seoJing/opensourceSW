import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Cafe, DemoApi, Menu, Session } from '../api/demoApi'
import { demoMap, mockCafes, mockMenus } from '../mock'
import { directionsUrl } from '../model/demo'
import { exclusionLimit } from '../model/preferences'
import { Glyph } from './Icons'
import { Brand } from './Onboarding'
import { DemoMap } from './DemoMap'
import { CafeSheet } from './CafeSheet'
import { CafeLibrary, type LibraryEdit } from './CafeLibrary'
import { MenuImage } from './MenuImage'
import { distanceLabel, distanceMeters, validCoordinates, withinMap, type Coordinates } from '../model/geo'
import { cafeSnapshot, emptyLibrary, favoriteLimit, libraryKey, persistLibrary, readLibrary, remember, type Library } from '../model/library'
import { importPayload, liveTheme, useRemoteLibrary } from '../model/remoteLibrary'

type Props = {
  user: NonNullable<Session['user']>
  mock: boolean
  libraryApi?: DemoApi | Promise<DemoApi>
  history: Menu[]
  empty: boolean
  busy: boolean
  error: string
  onNext: () => void
  onReset: () => void
  onResurvey: () => void
  onLogout: () => void
}

export function MapExperience({ user, mock, libraryApi, history, empty, busy, error, onNext, onReset, onResurvey, onLogout }: Props) {
  const [query, setQuery] = useState('')
  const [exploring, setExploring] = useState(true)
  const [pastIndex, setPastIndex] = useState<number>()
  const [selected, setSelected] = useState<{ cafe: Cafe; menu?: Menu }>()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [location, setLocation] = useState<Coordinates | null>(null)
  const [locationError, setLocationError] = useState('')
  const [locating, setLocating] = useState(false)
  const key = libraryKey(user.id, mock)
  const [legacy, setLibrary] = useState(() => readLibrary(key))
  const [theme, setTheme] = useState(() => liveTheme(key, legacy.settings.theme))
  const savedLibrary = useRef(legacy)
  const lastVisit = useRef<Menu | undefined>(undefined)
  const locationRequest = useRef<object | null>(null)
  const libraryOpener = useRef<HTMLButtonElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const account = useRef<HTMLDetailsElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const activeIndex = Math.min(pastIndex ?? history.length - 1, history.length - 1)
  const activeMenu = history[activeIndex]
  const normalizedQuery = query.trim().toLocaleLowerCase('ko-KR')
  const cafes = useMemo(() => {
    if (!mock) return [...new Map(history.map(menu => [menu.cafeId, menu.cafe])).values()]
    return mockCafes.filter(cafe => cafe.name.toLocaleLowerCase('ko-KR').includes(normalizedQuery)
      || mockMenus.some(menu => menu.cafeId === cafe.id && menu.name.toLocaleLowerCase('ko-KR').includes(normalizedQuery)))
      .map(cafe => ({ ...cafe, directionsUrl: directionsUrl('naver', cafe) }))
  }, [history, mock, normalizedQuery])
  const notify = useCallback((message: string) => {
    clearTimeout(timer.current)
    setToast(message)
    timer.current = setTimeout(() => setToast(''), 5000)
  }, [])
  const remote = useRemoteLibrary(libraryApi, user.id, legacy, notify)
  const { request: libraryRequest, loading: libraryLoading } = remote
  const recordVisits = remote.snapshot?.settings.record
  const library: Library = libraryApi
    ? { ...emptyLibrary(), ...remote.snapshot, settings: { ...emptyLibrary().settings, ...remote.snapshot?.settings, theme } }
    : legacy
  const ready = !libraryApi || (!!remote.snapshot && !remote.error && !remote.needsImport)

  useEffect(() => {
    if (libraryApi) {
      document.documentElement.dataset.seedColorMode = theme
      return
    }
    if (savedLibrary.current === legacy) return
    savedLibrary.current = legacy
    document.documentElement.dataset.seedColorMode = legacy.settings.theme
    const saved = persistLibrary(key, legacy)
    if (saved) return
    const timer = setTimeout(() => notify('브라우저에 저장하지 못했어요. 이 화면에서 계속 이용할 수 있어요.'), 0)
    return () => clearTimeout(timer)
  }, [key, legacy, libraryApi, notify, theme])
  useEffect(() => {
    if (!activeMenu || !exploring) {
      lastVisit.current = undefined
      return
    }
    if (!ready || (libraryApi && libraryLoading) || lastVisit.current === activeMenu) return
    const timer = setTimeout(() => {
      lastVisit.current = activeMenu
      if (!libraryApi) setLibrary(current => remember(current, activeMenu.cafe, activeMenu))
      else if (recordVisits) {
        void libraryRequest((client, signal) => client.saveVisit(user.id, signal, activeMenu.cafeId, activeMenu.id))
      }
    }, 0)
    return () => clearTimeout(timer)
  }, [activeMenu, exploring, libraryApi, ready, libraryLoading, libraryRequest, recordVisits, user.id])
  const openCafe = useCallback((cafe: Cafe, menu?: Menu) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setSelected({ cafe, menu })
    setSheetOpen(true)
    if (!libraryApi) setLibrary(current => remember(current, cafe, menu))
    else if (ready && recordVisits) {
      void libraryRequest((client, signal) => client.saveVisit(user.id, signal, cafe.id, menu?.id), menu?.id ?? cafe.id)
    }
  }, [libraryApi, ready, libraryRequest, recordVisits, user.id])
  const selectCafe = useCallback((id: string) => {
    const cafe = cafes.find(item => item.id === id)
    if (cafe) openCafe(cafe, activeMenu?.cafeId === id ? activeMenu : history.find(menu => menu.cafeId === id))
  }, [activeMenu, cafes, history, openCafe])

  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !account.current?.contains(event.target) && account.current) account.current.open = false
    }
    document.addEventListener('pointerdown', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      clearTimeout(timer.current)
      locationRequest.current = null
    }
  }, [])

  function locate() {
    if (locationRequest.current) return
    if (!navigator.geolocation || !window.isSecureContext) {
      setLocationError('보안 연결이 지원되는 브라우저에서 위치를 확인할 수 있어요.')
      return
    }
    const request = {}
    locationRequest.current = request
    setLocating(true)
    setLocationError('')
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (locationRequest.current !== request) return
      locationRequest.current = null
      setLocating(false)
      setLocation(validCoordinates(coords) ? { latitude: coords.latitude, longitude: coords.longitude } : null)
      if (!validCoordinates(coords)) setLocationError('유효한 위치를 받지 못했어요.')
    }, error => {
      if (locationRequest.current !== request) return
      locationRequest.current = null
      setLocating(false)
      setLocationError(error.code === 1 ? '위치 권한이 꺼져 있어요.' : error.code === 3 ? '위치 조회 시간이 초과됐어요.' : '위치를 확인하지 못했어요.')
    }, { timeout: 10000 })
  }

  const favorite = (cafe: Cafe) => library.favorites.some(row => row.cafe.id === cafe.id)
  function updateLibrary(change: (current: Library) => Library, edit?: LibraryEdit) {
    if (!libraryApi) { setLibrary(change); return }
    if (!ready || remote.loading) return
    const nextTheme = change(library).settings.theme
    if (nextTheme !== theme) {
      setTheme(nextTheme)
      try { localStorage.setItem(key + ':theme', nextTheme) }
      catch { notify('이 기기에 화면 테마를 저장하지 못했어요.') }
    }
    if (edit?.kind === 'settings') {
      void remote.request((client, signal) => client.patchLibrarySettings(user.id, signal, edit.value))
    } else if (edit?.kind === 'delete') {
      void remote.request((client, signal) => client.deleteLibrary(user.id, signal, edit.collection, edit.id))
    }
  }

  function toggleFavorite(cafe: Cafe, menu?: Menu) {
    if (libraryApi) {
      if (!ready || remote.loading) { notify('내 카페 데이터를 확인한 뒤 다시 시도해 주세요.'); return }
      void remote.request((client, signal) => favorite(cafe)
        ? client.deleteLibrary(user.id, signal, 'favorites', cafe.id)
        : client.putFavorite(user.id, signal, cafe.id, menu?.id))
      return
    }
    if (!favorite(cafe) && library.favorites.length >= favoriteLimit) {
      notify('즐겨찾기는 최대 100곳까지 저장할 수 있어요.')
      return
    }
    setLibrary(current => ({ ...current, favorites: current.favorites.some(row => row.cafe.id === cafe.id)
      ? current.favorites.filter(row => row.cafe.id !== cafe.id)
      : [cafeSnapshot(cafe, menu, current.viewed.find(row => row.cafe.id === cafe.id)), ...current.favorites].slice(0, favoriteLimit) }))
  }

  const activeCafe = selected?.cafe ?? (exploring ? activeMenu?.cafe : undefined)
  const locationNotice = activeCafe && (validCoordinates(activeCafe.location)
    ? !withinMap(activeCafe.location, demoMap.bounds) && '현재 지도 범위 밖의 카페예요. 주소와 길찾기를 확인할 수 있어요.'
    : '이 카페의 지도 위치를 확인할 수 없어요.')

  const limitReached = history.length >= exclusionLimit
  const canAdvance = activeIndex < history.length - 1
  return <main className={`map-experience${exploring ? ' exploring' : ''}${selected ? ' has-sheet' : ''}`}>
    <DemoMap cafes={cafes} activeCafeId={activeCafe?.id ?? null} exploring={exploring} onSelect={selectCafe}
      location={location} locating={locating} locate={locate} />
    <div className="map-wordmark"><Brand /></div>
    <header className="map-topbar">
      {exploring && <button type="button" className="map-top-button" aria-label="지도 메인으로 돌아가기" onClick={() => setExploring(false)}><Glyph name="back" /></button>}
      {mock && <div className="map-search"><Glyph name="search" size={21} /><input type="search" aria-label="카페 또는 메뉴 검색" placeholder="카페 또는 메뉴 검색" value={query} onChange={event => setQuery(event.target.value)} />{query && <button type="button" className="icon-button" aria-label="검색어 지우기" onClick={() => setQuery('')}><Glyph name="close" size={17} /></button>}</div>}
      <button ref={libraryOpener} type="button" className="map-top-button library-launch" onClick={() => { setLibraryOpen(true); if (libraryApi) void remote.request() }}>내 카페</button>
      <details className="account-menu" ref={account} onKeyDown={event => { if (event.key === 'Escape' && account.current) { account.current.open = false; account.current.querySelector('summary')?.focus() } }}>
        <summary aria-label="마이페이지"><Glyph name="user" size={23} /></summary>
        <div className="account-popover"><p><strong>{user.displayName}님</strong></p><button type="button" disabled={busy} onClick={onResurvey}><Glyph name="reset" size={19} />설문 다시하기<Glyph name="chevron" size={16} /></button><button type="button" disabled={busy} onClick={onLogout}><Glyph name="logout" size={19} />로그아웃</button></div>
      </details>
    </header>
    <div className="map-area-label"><span className="area-dot" />행궁동{mock && ' · 시연 데이터'}</div>
    {locationError && !libraryOpen && <p className="map-location-feedback" role="status">{locationError}</p>}
    {mock && !cafes.length && <div className="map-no-results"><Glyph name="search" size={25} /><strong>찾는 카페가 없어요</strong><button type="button" className="text-button" onClick={() => setQuery('')}>전체 카페 보기</button></div>}
    {exploring ? <section className="menu-explorer" aria-label="메뉴 탐색">
      {activeMenu && <div className="menu-carousel">
        <button type="button" className="menu-card is-active" aria-label={`${activeMenu.name} 자세히 보기`} onClick={() => openCafe(activeMenu.cafe, activeMenu)}>
          <div className={`menu-card-art menu-art art-${activeMenu.id}`}><MenuImage key={activeMenu.imageUrl} url={activeMenu.imageUrl} alt={activeMenu.imageAlt} /></div>
          <div className="menu-card-copy"><span className="menu-cafe-name">{activeMenu.cafe.name}{activeMenu.isDemo && ' · 시연'}</span>
            <div><h2>{activeMenu.name}</h2><Glyph name="chevron" size={18} /></div>
            {activeMenu.description.trim() && <p>{activeMenu.description}</p>}
            {location && <span>{distanceLabel(distanceMeters(location, activeMenu.cafe.location))}</span>}</div>
        </button>
        <button type="button" className="card-favorite" aria-pressed={favorite(activeMenu.cafe)} aria-label="추천 카페 즐겨찾기" disabled={!!libraryApi && (!ready || remote.loading)}
          onClick={() => toggleFavorite(activeMenu.cafe, activeMenu)}>{favorite(activeMenu.cafe) ? '★' : '☆'}</button>
      </div>}
      {locationNotice && <p className="map-cafe-notice" role="status">{locationNotice}</p>}
      {activeMenu && <div className="carousel-navigation">
        <button type="button" aria-label="이전 메뉴" disabled={busy || activeIndex <= 0} onClick={() => setPastIndex(activeIndex - 1)}><Glyph name="back" size={18} /></button>
        <span className="menu-position" aria-live="polite">{activeIndex + 1}<span> / {history.length}</span></span>
        <button type="button" aria-label="다른 메뉴 보기" disabled={busy || (!canAdvance && (empty || limitReached))}
          onClick={() => {
            if (canAdvance) setPastIndex(activeIndex + 1)
            else { setPastIndex(undefined); onNext() }
          }}><Glyph name="arrow" size={18} /></button>
      </div>}
      {busy && <p className="empty-menu-card" role="status">서버 응답을 기다리고 있어요…</p>}
      {error && <p className="empty-menu-card" role="alert">{error}
        {!activeMenu && <button type="button" className="text-button" disabled={busy} onClick={onNext}>추천 다시 요청</button>}
      </p>}
      {(empty || limitReached) && <div className="empty-menu-card" role="status">
        {empty ? '더 추천할 메뉴가 없어요.' : '메뉴 100개를 모두 확인했어요.'}
        <button type="button" className="text-button" disabled={busy} onClick={() => { setPastIndex(undefined); onReset() }}>추천 목록 초기화</button>
      </div>}
    </section> : <div className="explore-launch"><button type="button" className="explore-orb" aria-label="메뉴 탐색 시작" onClick={() => setExploring(true)}><Glyph name="cup" size={30} /><span className="orb-arrow"><Glyph name="arrow" size={13} /></span></button><span className="explore-label">메뉴 탐색</span></div>}
    <CafeSheet cafe={selected?.cafe} menu={selected?.menu} demoCafe={mock ? mockCafes.find(cafe => cafe.id === selected?.cafe.id) : undefined}
      favorite={!!selected && favorite(selected.cafe)} onFavorite={() => { if (selected) toggleFavorite(selected.cafe, selected.menu) }}
      locationNotice={locationNotice && sheetOpen ? locationNotice : undefined}
      open={sheetOpen} onClose={() => setSheetOpen(false)} onExited={() => {
        setSelected(undefined)
        if (opener.current?.isConnected && opener.current !== document.body) opener.current.focus()
        else libraryOpener.current?.focus()
      }} notify={notify} />
    {libraryApi && remote.needsImport && <section className="library-sync-prompt" aria-label="기존 내 카페 데이터 이전">
      <p>이 브라우저에 저장된 내 카페 데이터를 계정으로 옮길까요?</p>
      <button type="button" disabled={remote.loading} onClick={() => void remote.request((client, signal) => client.importLibrary(user.id, signal, importPayload(legacy)))}>데이터 옮기기</button>
      <button type="button" disabled={remote.loading} onClick={() => void remote.request((client, signal) => client.importLibrary(user.id, signal, { decline: true }))}>옮기지 않기</button>
    </section>}
    {libraryOpen && libraryApi && !ready && <section className="library-sync-prompt" aria-label="내 카페 동기화">
      <p role="status">{remote.needsImport ? '이전 여부를 선택해 주세요.' : remote.error || '계정의 내 카페 데이터를 불러오는 중이에요.'}</p>
      {remote.error && <button type="button" disabled={remote.loading} onClick={() => void remote.request()}>다시 불러오기</button>}
      <button type="button" onClick={() => setLibraryOpen(false)}>닫기</button>
    </section>}
    {libraryOpen && ready && <CafeLibrary server={!!libraryApi} saving={libraryLoading} library={library} update={updateLibrary} location={location} locate={locate} locating={locating} locationError={locationError} feedback={toast}
      openCafe={openCafe} toggleFavorite={toggleFavorite} close={() => { setLibraryOpen(false); libraryOpener.current?.focus() }} />}
    <div className={`demo-toast${toast && (!libraryOpen || !ready) ? ' visible' : ''}`} role="status" aria-live="polite">{libraryOpen && ready ? '' : toast}</div>
  </main>
}
