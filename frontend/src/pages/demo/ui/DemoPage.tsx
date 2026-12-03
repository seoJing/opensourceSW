import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ApiError, createDemoApi, type AnswerError, type DemoApi, type Login, type Registration, type Menu, type Questionnaire, type Session } from '../api/demoApi'
import type { Answers } from '../model/demo'
import { exclusionLimit, submission } from '../model/preferences'
import { EntryFlow, Survey } from './Onboarding'
import { RegistrationForm } from './RegistrationForm'
import { libraryKey, readLibrary } from '../model/library'
import { liveTheme } from '../model/remoteLibrary'
import './demo.css'

const MapExperience = lazy(() => import('./MapExperience').then(module => ({ default: module.MapExperience })))
const devMock = import.meta.env.DEV && import.meta.env.VITE_DEMO_API_MOCK === 'true'
const defaultApi = devMock
  ? import('../mock/mockApi').then(({ createMockApi }) => createMockApi())
  : Promise.resolve(createDemoApi())
const noErrors: AnswerError[] = []
const accountChangeKey = 'cafe-map-session-change'
type Phase = 'cover' | 'register' | 'login' | 'welcome' | 'survey' | 'map'
type AuthAction = 'login' | 'register'

export default function DemoPage({ api = defaultApi, mock = devMock }: { api?: DemoApi | Promise<DemoApi>; mock?: boolean }) {
  const [phase, setPhase] = useState<Phase>('cover')
  const [registeredLoginId, setRegisteredLoginId] = useState<string>()
  const [session, setSession] = useState<Session>()
  const [questionnaire, setQuestionnaire] = useState<Questionnaire>()
  const [answers, setAnswers] = useState<Answers>({})
  const [editing, setEditing] = useState(false)
  const [history, setHistory] = useState<Menu[]>([])
  const [empty, setEmpty] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [errors, setErrors] = useState(noErrors)
  const [authErrors, setAuthErrors] = useState<Partial<Record<AuthAction, string>>>({})
  const [retryUntil, setRetryUntil] = useState<Partial<Record<AuthAction, number>>>({})
  const pending = useRef(true)
  const needsSessionRefresh = useRef(false)
  const retryTimers = useRef<Partial<Record<AuthAction, ReturnType<typeof setTimeout>>>>({})
  const lifetime = useRef<AbortSignal | undefined>(undefined)
  const userId = session?.user?.id

  useEffect(() => {
    const timers = retryTimers.current
    return () => Object.values(timers).forEach(timer => clearTimeout(timer))
  }, [])

  useEffect(() => {
    if (mock) return
    function reloadForAccountChange(event: StorageEvent) {
      if (event.key === accountChangeKey) window.location.reload()
    }
    window.addEventListener('storage', reloadForAccountChange)
    return () => window.removeEventListener('storage', reloadForAccountChange)
  }, [mock])

  function announceAccountChange() {
    if (mock) return
    try { localStorage.setItem(accountChangeKey, crypto.randomUUID()) } catch { /* Server-side account checks still apply. */ }
  }

  useEffect(() => {
    const root = document.documentElement
    const system = window.matchMedia?.('(prefers-color-scheme: dark)')
    const updateScheme = () => { root.dataset.seedUserColorScheme = system?.matches ? 'dark' : 'light' }
    const key = userId && libraryKey(userId, mock)
    const previousTheme = key ? readLibrary(key).settings.theme : 'system'
    root.dataset.seedColorMode = key && !mock ? liveTheme(key, previousTheme) : previousTheme
    updateScheme()
    system?.addEventListener('change', updateScheme)
    return () => {
      system?.removeEventListener('change', updateScheme)
      root.dataset.seedColorMode = 'light-only'
    }
  }, [userId, mock])

  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller.signal
    async function start() {
      let current: Session | undefined
      try {
        const client = await api
        if (controller.signal.aborted) return
        current = await client.getSession(controller.signal)
        if (controller.signal.aborted) return
        setSession(current)
        if (current.authenticated) {
          setPhase('welcome')
          const setup = await loadPreferences(client)
          if (controller.signal.aborted) return
          setQuestionnaire(setup.definition)
          setAnswers(setup.answers)
          setPhase(setup.restored ? 'map' : 'welcome')
          if (setup.stale) setError('설문이 변경됐어요. 새 설문에 응답해 주세요.')
          if (setup.restored) {
            const result = await client.recommend([])
            if (controller.signal.aborted) return
            setHistory(result.menu ? [result.menu] : [])
            setEmpty(!result.menu)
          }
        }
      } catch (problem) {
        if (!controller.signal.aborted) {
          if (problem instanceof ApiError && problem.code === 'AUTHENTICATION_REQUIRED') {
            setSession(undefined); setQuestionnaire(undefined); setAnswers({}); setPhase('login')
          }
          if (problem instanceof ApiError && ['CSRF_INVALID', 'SESSION_CHANGED'].includes(problem.code)) {
            needsSessionRefresh.current = true
            setError(sessionRefreshMessage)
            return
          }
          if (problem instanceof ApiError && problem.code === 'PREFERENCES_REQUIRED') {
            setQuestionnaire(undefined)
            setAnswers({})
            setPhase('welcome')
            try {
              const definition = await (await api).getQuestionnaire()
              if (!controller.signal.aborted) setQuestionnaire(definition)
            } catch (refreshError) {
              if (controller.signal.aborted) return
              if (refreshError instanceof ApiError && refreshError.code === 'AUTHENTICATION_REQUIRED') {
                setSession(undefined)
                setPhase('login')
              }
              setError(messageFor(refreshError))
              return
            }
          }
          if (!controller.signal.aborted) setError(messageFor(problem))
        }
      } finally {
        if (!controller.signal.aborted) { pending.current = false; setBusy(false) }
      }
    }
    void start()
    return () => controller.abort()
  }, [api])

  function clearPersonal() {
    setQuestionnaire(undefined)
    setAnswers({})
    setHistory([])
    setEmpty(false)
    setEditing(false)
  }

  async function syncPreferences(client: DemoApi, enterSurvey = false) {
    const setup = await loadPreferences(client)
    setQuestionnaire(setup.definition)
    setAnswers(setup.answers)
    setPhase(setup.restored ? 'map' : enterSurvey ? 'survey' : 'welcome')
    if (setup.stale) setError('설문이 변경됐어요. 새 설문에 응답해 주세요.')
    if (setup.restored) await recommend(client, [])
  }

  async function recommend(client: DemoApi, previous: Menu[]) {
    if (previous.length >= exclusionLimit) return
    const { menu } = await client.recommend(previous.map(item => item.id))
    if (menu && previous.some(item => item.id === menu.id)) throw new Error('Repeated menu')
    setHistory(menu ? [...previous, menu] : previous)
    setEmpty(!menu)
  }

  async function run(action: (client: DemoApi, signal?: AbortSignal) => Promise<void>, authAction?: AuthAction) {
    const signal = lifetime.current
    if (signal?.aborted || pending.current || (authAction && retryUntil[authAction])) return
    pending.current = true
    setBusy(true)
    setError('')
    if (authAction) setAuthErrors(current => ({ ...current, [authAction]: undefined }))
    setErrors(noErrors)
    let client: DemoApi | undefined
    try {
      client = await api
      if (signal?.aborted || (needsSessionRefresh.current && !await refreshSession(client, signal))) return
      if (!signal?.aborted) await action(client, signal)
    } catch (problem) {
      if (signal?.aborted) return
      const message = authAction === 'register' && problem instanceof ApiError && problem.code === 'LOGIN_ID_UNAVAILABLE'
        ? '사용할 수 없는 아이디예요. 다른 아이디를 입력해 주세요.'
        : authAction === 'register' && problem instanceof ApiError && problem.code === 'TOO_MANY_ATTEMPTS' && problem.retryAfter
        ? `${problem.retryAfter}초 후에 다시 가입해 주세요.` : messageFor(problem)
      if (authAction) setAuthErrors(current => ({ ...current, [authAction]: message }))
      else setError(message)
      if (problem instanceof ApiError) {
        switch (problem.code) {
          case 'AUTHENTICATION_REQUIRED':
            needsSessionRefresh.current = false
            clearPersonal()
            setSession(undefined)
            setPhase('login')
            break
          case 'SESSION_CHANGED':
          case 'CSRF_INVALID':
            needsSessionRefresh.current = true
            if (client) await refreshSession(client, signal)
            break
          case 'QUESTIONNAIRE_VERSION_MISMATCH':
          case 'PREFERENCES_REQUIRED':
            clearPersonal()
            setPhase('welcome')
            try {
              setQuestionnaire(await (await api).getQuestionnaire())
            } catch (refreshError) {
              if (refreshError instanceof ApiError && refreshError.code === 'AUTHENTICATION_REQUIRED') {
                setSession(undefined)
                setPhase('login')
              }
              setError(messageFor(refreshError))
            }
            break
          case 'INVALID_ANSWERS':
            setErrors(problem.errors)
            break
          case 'TOO_MANY_ATTEMPTS':
            if (authAction && problem.retryAfter) {
              const delay = Math.min(problem.retryAfter * 1000, 2147483647)
              const expiresAt = Date.now() + delay
              setRetryUntil(current => ({ ...current, [authAction]: expiresAt }))
              clearTimeout(retryTimers.current[authAction])
              retryTimers.current[authAction] = setTimeout(() => {
                setRetryUntil(current => ({ ...current, [authAction]: undefined }))
                setAuthErrors(current => current[authAction] === message ? { ...current, [authAction]: undefined } : current)
              }, delay)
            }
            break
        }
      }
    } finally {
      if (!signal?.aborted) {
        pending.current = false
        setBusy(false)
      }
    }
  }

  async function refreshSession(client: DemoApi, signal?: AbortSignal) {
    try {
      const current = await client.getSession(signal)
      if (signal?.aborted) return false
      needsSessionRefresh.current = false
      setSession(current)
      if (current.user?.id === session?.user?.id) return true

      clearPersonal()
      setPhase(current.authenticated ? 'welcome' : 'login')
      setError(current.authenticated ? '다른 계정으로 연결됐어요. 설문을 다시 확인해 주세요.' : '로그인이 만료됐어요. 다시 로그인해 주세요.')
      return false
    } catch {
      if (!signal?.aborted) setError(sessionRefreshMessage)
      return false
    }
  }

  function login(input: Login) {
    void run(async (client, signal) => {
      if (!session) await client.getSession(signal)
      if (signal?.aborted) return
      const current = await client.login(input, signal)
      if (signal?.aborted) return
      announceAccountChange()
      clearPersonal()
      setSession(current)
      setRegisteredLoginId(undefined)
      setPhase('welcome')
      await syncPreferences(client)
    }, 'login')
  }

  function register(input: Registration) {
    void run(async (client, signal) => {
      const current = await client.getSession(signal)
      if (signal?.aborted) return
      setSession(current)
      if (current.authenticated) {
        clearPersonal()
        setPhase('welcome')
        await syncPreferences(client)
        return
      }
      try {
        const account = await client.register(input, signal)
        if (signal?.aborted) return
        setRegisteredLoginId(account.loginId)
        setPhase('login')
      } catch (problem) {
        if (problem instanceof ApiError && !['INVALID_RESPONSE', 'INTERNAL_ERROR', 'SERVICE_UNAVAILABLE'].includes(problem.code)) throw problem
        if (!signal?.aborted) setAuthErrors(current => ({ ...current, register: '가입 결과를 확인하지 못했어요. 입력한 아이디로 로그인해 확인해 주세요.' }))
      }
    }, 'register')
  }

  function logout() {
    void run(async client => {
      setSession(await client.logout())
      announceAccountChange()
      clearPersonal()
      setPhase('cover')
    })
  }

  if (phase === 'map' && session?.user) return <Suspense fallback={<main className="demo-loading" role="status">행궁동 지도를 펼치고 있어요…</main>}>
    <MapExperience key={libraryKey(session.user.id, mock)} user={session.user} mock={mock} libraryApi={mock ? undefined : api} history={history} empty={empty} busy={busy} error={error}
      onNext={() => void run(client => recommend(client, history))}
      onReset={() => void run(async client => {
        const { menu } = await client.recommend([])
        setHistory(menu ? [menu] : [])
        setEmpty(!menu)
      })}
      onResurvey={() => { setEditing(true); setPhase('survey'); setError(''); setErrors(noErrors) }}
      onLogout={logout} />
  </Suspense>

  if (phase === 'survey' && questionnaire) return <Survey key={questionnaire.version} questionnaire={questionnaire}
    initialAnswers={answers} editing={editing} busy={busy} error={error} errors={errors}
    onComplete={draft => void run(async client => {
      const saved = await client.savePreferences(submission(questionnaire, draft))
      setAnswers(toAnswers(saved.answers))
      setEditing(false)
      setHistory([])
      setEmpty(false)
      setPhase('map')
      await recommend(client, [])
    })}
    onCancel={() => { setErrors(noErrors); setError(''); setPhase(editing ? 'map' : 'welcome') }} />

  if (phase === 'register') return <RegistrationForm submit={register} busy={busy} blocked={!!retryUntil.register} error={authErrors.register || error}
    back={() => { setError(''); setPhase('login') }} />

  return <EntryFlow key={registeredLoginId} registeredLoginId={registeredLoginId}
    registration={!mock ? () => { setError(''); setPhase('register') } : undefined} connected mock={mock} stage={phase === 'survey' || phase === 'map' ? 'welcome' : phase}
    busy={busy} blocked={!!retryUntil.login} error={phase === 'login' ? authErrors.login || error : error} questionCount={questionnaire?.questions.length}
    onStage={next => { if (!pending.current) { setError(''); setPhase(next) } }}
    onLogin={login}
    onStart={() => questionnaire ? setPhase('survey') : void run(client => syncPreferences(client, true))}
    onBack={session?.authenticated ? logout : undefined}
    onRetry={error && !session && phase === 'cover' ? () => void run(async client => {
      const current = await client.getSession()
      setSession(current)
      if (current.authenticated) { setPhase('welcome'); await syncPreferences(client) }
    }) : undefined} />
}

function toAnswers(answers: { questionId: string; optionIds: string[] }[]) {
  return Object.fromEntries(answers.map(({ questionId, optionIds }) => [questionId, optionIds]))
}

async function loadPreferences(client: DemoApi) {
  const [definition, saved] = await Promise.all([client.getQuestionnaire(), client.getPreferences()])
  const restored = saved.saved && saved.questionnaireVersion === definition.version
  return { definition, restored, stale: saved.saved && !restored, answers: restored ? toAnswers(saved.answers) : {} }
}

const sessionRefreshMessage = '세션을 확인하지 못했어요. 다음 요청 전에 세션을 다시 확인할게요.'

function messageFor(problem: unknown) {
  if (!(problem instanceof ApiError)) return '요청을 처리하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
  if (problem.code === 'TOO_MANY_ATTEMPTS' && problem.retryAfter) return `${problem.retryAfter}초 후에 다시 로그인해 주세요.`
  if (problem.code === 'CSRF_INVALID') return '세션을 다시 확인했어요. 요청을 다시 시도해 주세요.'
  return problem.message
}
