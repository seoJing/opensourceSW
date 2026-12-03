import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, type DemoApi, type LibraryImport, type LibrarySnapshot } from '../api/demoApi'
import { defaultSettings, type Library, type Theme } from './library'

export function liveTheme(key: string, fallback: Theme) {
  try {
    const value = localStorage.getItem(key + ':theme')
    return value === 'light-only' || value === 'dark-only' || value === 'system' ? value : fallback
  } catch {
    return fallback
  }
}

export function importPayload(legacy: Library): LibraryImport {
  const cafes = (rows: Library['favorites']) => rows.map(row => ({
    id: row.cafe.id, menuIds: row.menus.map(menu => menu.id),
  }))
  return {
    decline: false,
    settings: { record: legacy.settings.record, sort: legacy.settings.sort },
    favorites: cafes(legacy.favorites), viewed: cafes(legacy.viewed),
    recentCafes: cafes(legacy.recentCafes), recentMenus: legacy.recentMenus.map(row => ({ id: row.menu.id })),
  }
}

type Request = (client: DemoApi, signal: AbortSignal) => Promise<LibrarySnapshot>

export function useRemoteLibrary(api: DemoApi | Promise<DemoApi> | undefined, userId: string, legacy: Library,
  notify: (message: string) => void) {
  const [snapshot, setSnapshot] = useState<LibrarySnapshot>()
  const [loading, setLoading] = useState(!!api)
  const [error, setError] = useState('')
  const controller = useRef<AbortController>(null)
  const pending = useRef(false)
  const queuedVisits = useRef(new Map<string, Request>())
  const refreshQueued = useRef(false)
  const hasLegacy = !!(legacy.favorites.length || legacy.recentMenus.length || legacy.recentCafes.length ||
    legacy.viewed.length || legacy.settings.sort !== defaultSettings.sort || legacy.settings.record !== defaultSettings.record)
  const needsImport = snapshot?.importState === 'eligible' && hasLegacy

  const request = useCallback(async function perform(action?: Request, visitKey?: string): Promise<boolean> {
    const signal = controller.current?.signal
    if (!api || !signal || signal.aborted) return false
    if (pending.current) {
      if (!action) refreshQueued.current = true
      if (action && visitKey && queuedVisits.current.size < 100) {
        queuedVisits.current.delete(visitKey)
        queuedVisits.current.set(visitKey, action)
      }
      return false
    }
    pending.current = true
    setLoading(true)
    if (!action) setError('')
    try {
      const client = await api
      if (signal.aborted) return false
      const next = await (action ? action(client, signal) : client.getLibrary(userId, signal))
      if (signal.aborted) return false
      setSnapshot(next)
      setError('')
      return true
    } catch (problem) {
      if (signal.aborted) return false
      if (problem instanceof ApiError && ['AUTHENTICATION_REQUIRED', 'SESSION_CHANGED', 'CSRF_INVALID'].includes(problem.code)) {
        queuedVisits.current.clear()
        // Re-establish the session through the normal page bootstrap. Never replay a write.
        window.location.reload()
        return false
      }
      if (action) notify(problem instanceof ApiError ? problem.message : '개인 정보를 저장하지 못했어요. 다시 시도해 주세요.')
      else setError('내 카페 데이터를 불러오지 못했어요.')
      return false
    } finally {
      if (!signal.aborted) {
        pending.current = false
        setLoading(false)
        const next = queuedVisits.current.entries().next().value
        if (next) {
          queuedVisits.current.delete(next[0])
          void perform(next[1], next[0])
        } else if (refreshQueued.current) {
          refreshQueued.current = false
          void perform()
        }
      }
    }
  }, [api, userId, notify])

  useEffect(() => {
    if (!api) return
    const current = new AbortController()
    const visits = queuedVisits.current
    controller.current = current
    pending.current = false
    const initial = setTimeout(() => void request(), 0)
    const resume = () => { void request() }
    window.addEventListener('focus', resume)
    return () => {
      current.abort()
      visits.clear()
      refreshQueued.current = false
      clearTimeout(initial)
      window.removeEventListener('focus', resume)
    }
  }, [api, request])

  return { snapshot, loading, error, request, needsImport }
}
