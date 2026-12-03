import { validCoordinates } from '../model/geo'
import type { Library } from '../model/library'

export type Session = {
  authenticated: boolean
  user: { id: string; displayName: string } | null
  csrfToken: string
}

export type Registration = { loginId: string; password: string; displayName: string }
export type RegisteredUser = { id: string; loginId: string; displayName: string }

export type Login = { loginId: string; password: string }
export type Question = {
  id: string
  label: string
  type: 'single' | 'multiple'
  minSelections: number
  maxSelections: number
  options: { id: string; label: string }[]
}
export type Questionnaire = { version: string; questions: Question[] }
export type Answer = { questionId: string; optionIds: string[] }
export type Submission = { questionnaireVersion: string; answers: Answer[] }
export type Preferences = {
  saved: boolean
  questionnaireVersion: string | null
  answers: Answer[]
  updatedAt: string | null
}
export type Cafe = {
  id: string
  name: string
  roadAddress: string
  location: { latitude: number; longitude: number } | null
  directionsUrl: string | null
}
export type Menu = {
  id: string
  cafeId: string
  name: string
  description: string
  imageUrl: string | null
  imageAlt: string
  isDemo: boolean
  cafe: Cafe
}
export type Recommendation = { menu: Menu | null }
export type LibraryCollection = 'favorites' | 'recentMenus' | 'recentCafes' | 'viewed'
export type AccountSettings = Pick<Library['settings'], 'record' | 'sort'>
type ImportEntry = { id: string; menuIds?: string[] }
export type LibraryImport = { decline: true } | ({ decline: false; settings: AccountSettings } & Record<LibraryCollection, ImportEntry[]>)
export type LibrarySnapshot = Pick<Library, LibraryCollection> & {
  settings: AccountSettings
  importState: 'eligible' | 'imported' | 'declined' | 'closed'
}
const libraryPaths: Record<LibraryCollection, string> = {
  favorites: '/me/favorites', recentMenus: '/me/history/menus', recentCafes: '/me/history/cafes', viewed: '/me/visited-cafes',
}
export type AnswerError = { field: string; questionId: string | null; reason: string; message: string }

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly errors: AnswerError[] = [],
    readonly retryAfter = 0,
  ) {
    super(message)
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown): value is string {
  return typeof value === 'string'
}

function isSession(value: unknown): value is Session {
  return record(value) && typeof value.authenticated === 'boolean' && isText(value.csrfToken) && value.csrfToken.length > 0 &&
    (value.authenticated
      ? record(value.user) && isText(value.user.id) && isText(value.user.displayName)
      : value.user === null)
}

function isAnswerError(value: unknown): value is AnswerError {
  return record(value) && isText(value.field) && (value.questionId === null || isText(value.questionId)) &&
    isText(value.reason) && isText(value.message)
}

function isQuestionnaire(value: unknown): value is Questionnaire {
  return record(value) && isText(value.version) && Array.isArray(value.questions) && value.questions.length > 0 &&
    value.questions.every(question => record(question) && isText(question.id) && isText(question.label) &&
      (question.type === 'single' || question.type === 'multiple') &&
      typeof question.minSelections === 'number' && Number.isInteger(question.minSelections) && question.minSelections >= 0 &&
      typeof question.maxSelections === 'number' && Number.isInteger(question.maxSelections) && question.maxSelections >= question.minSelections &&
      (question.type === 'multiple' || question.maxSelections <= 1) &&
      Array.isArray(question.options) && question.options.length >= Math.max(1, question.maxSelections) &&
      question.options.every(option => record(option) && isText(option.id) && isText(option.label)))
}

function isPreferences(value: unknown): value is Preferences {
  return record(value) && typeof value.saved === 'boolean' &&
    (value.questionnaireVersion === null || isText(value.questionnaireVersion)) &&
    (value.updatedAt === null || isText(value.updatedAt)) && Array.isArray(value.answers) &&
    value.answers.every(answer => record(answer) && isText(answer.questionId) && Array.isArray(answer.optionIds) && answer.optionIds.every(isText))
}

function isRecommendation(value: unknown): value is Recommendation {
  if (!record(value)) return false
  const menu = value.menu
  if (menu === null) return true
  if (!record(menu) || !record(menu.cafe)) return false
  const { cafe } = menu
  return [menu.id, menu.cafeId, menu.name, menu.description, menu.imageAlt, cafe.id, cafe.name, cafe.roadAddress].every(isText) &&
    menu.cafeId === cafe.id && (menu.imageUrl === null || isText(menu.imageUrl)) && typeof menu.isDemo === 'boolean' &&
    (cafe.directionsUrl === null || (isText(cafe.directionsUrl) && /^https?:\/\//i.test(cafe.directionsUrl))) &&
    (cafe.location === null || validCoordinates(cafe.location))
}

function normalizeRecommendation(value: unknown) {
  if (!record(value) || !record(value.menu) || !record(value.menu.cafe)) return value
  const { menu } = value
  const cafe = menu.cafe
  if (!record(cafe) || !Object.hasOwn(cafe, 'location') || validCoordinates(cafe.location)) return value
  return { ...value, menu: { ...menu, cafe: { ...cafe, location: null } } }
}

function isLibrary(value: unknown): value is LibrarySnapshot {
  if (!record(value) || !record(value.settings) || typeof value.settings.record !== 'boolean' ||
    !['recent', 'name', 'distance'].includes(String(value.settings.sort)) ||
    !['eligible', 'imported', 'declined', 'closed'].includes(String(value.importState))) return false

  const isCafe = (cafe: unknown) => record(cafe) && [cafe.id, cafe.name, cafe.roadAddress].every(isText) &&
    (cafe.location === null || validCoordinates(cafe.location)) &&
    (cafe.directionsUrl === null || (isText(cafe.directionsUrl) && /^https?:\/\//i.test(cafe.directionsUrl)))
  const isMenu = (menu: unknown) => record(menu) && isRecommendation({ menu })
  const seen = (row: unknown): row is Record<string, unknown> => record(row) && Number.isSafeInteger(row.seenAt)
  const cafeRows = (rows: unknown) => Array.isArray(rows) && rows.every(row =>
    seen(row) && isCafe(row.cafe) && Array.isArray(row.menus) && row.menus.every(isMenu))
  return cafeRows(value.favorites) && cafeRows(value.recentCafes) && cafeRows(value.viewed) &&
    Array.isArray(value.recentMenus) && value.recentMenus.every(row => seen(row) && isMenu(row.menu))
}

function checked<T>(value: unknown, validate: (value: unknown) => value is T): T {
  if (!validate(value)) throw new ApiError(200, 'INVALID_RESPONSE', '서버 응답 형식을 확인해 주세요.')
  return value
}

export function createDemoApi(transport: typeof fetch = (...args) => fetch(...args)) {
  let csrfToken = ''
  let userId: string | undefined
  async function request(path: string, method = 'GET', body?: unknown, signal?: AbortSignal, expectedStatus = 200, expectedUser?: string): Promise<unknown> {
    const headers = new Headers({ Accept: 'application/json' })
    if (method !== 'GET') headers.set('X-CSRF-TOKEN', csrfToken)
    if (expectedUser) headers.set('X-Expected-User', encodeURIComponent(expectedUser))
    else if (userId && (path === '/me/preferences' || path === '/menu-recommendations')) {
      headers.set('X-Expected-User', encodeURIComponent(userId))
    }
    if (body !== undefined) headers.set('Content-Type', 'application/json')
    const timeout = AbortSignal.timeout(15000)
    const response = await transport('/api/v1' + path, {
      method, headers, credentials: 'same-origin', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const retryAfter = Number(response.headers.get('Retry-After'))
    if (response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      throw new ApiError(response.status, 'INVALID_RESPONSE', '서버에서 JSON 응답을 받지 못했어요.')
    }
    const data: unknown = await response.json().catch(() => {
      throw new ApiError(response.status, 'INVALID_RESPONSE', '서버 응답 형식을 확인해 주세요.')
    })
    if (!record(data)) {
      throw new ApiError(response.status, 'INVALID_RESPONSE', '서버 응답 형식을 확인해 주세요.')
    }
    if (response.status !== expectedStatus) {
      throw new ApiError(response.status, isText(data.code) ? data.code : 'HTTP_ERROR',
        isText(data.message) ? data.message : '요청을 처리하지 못했어요.',
        Array.isArray(data.errors) ? data.errors.filter(isAnswerError) : [],
        Number.isSafeInteger(retryAfter) && retryAfter > 0 ? retryAfter : 0)
    }
    return data
  }

  async function session(method: string, body?: Login, signal?: AbortSignal) {
    const value = checked(await request('/auth/session', method, body, signal), isSession)
    if (signal?.aborted) throw new DOMException('Request aborted', 'AbortError')
    csrfToken = value.csrfToken
    userId = value.user?.id
    return value
  }

  const library = async (user: string, signal: AbortSignal, path: string, method = 'GET', body?: unknown) =>
    checked(await request(path, method, body, signal, 200, user), isLibrary)

  return {
    getLibrary: (user: string, signal: AbortSignal) => library(user, signal, '/me/library'),
    putFavorite: (user: string, signal: AbortSignal, cafeId: string, menuId?: string) =>
      library(user, signal, `/me/favorites/${encodeURIComponent(cafeId)}`, 'PUT', { menuId }),
    saveVisit: (user: string, signal: AbortSignal, cafeId: string, menuId?: string) =>
      library(user, signal, `/me/library/visits/${encodeURIComponent(cafeId)}`, 'PUT', { menuId }),
    deleteLibrary: (user: string, signal: AbortSignal, collection: LibraryCollection, id?: string) =>
      library(user, signal, libraryPaths[collection] + (id ? `/${encodeURIComponent(id)}` : ''), 'DELETE'),
    patchLibrarySettings: (user: string, signal: AbortSignal, settings: Partial<AccountSettings>) =>
      library(user, signal, '/me/settings', 'PATCH', settings),
    importLibrary: (user: string, signal: AbortSignal, input: LibraryImport) =>
      library(user, signal, '/me/library/import', 'POST', input),
    getSession: (signal?: AbortSignal) => session('GET', undefined, signal),
    login: (body: Login, signal?: AbortSignal) => session('POST', body, signal),
    logout: () => session('DELETE'),
    register: async (body: Registration, signal?: AbortSignal) => checked(await request('/auth/register', 'POST', body, signal, 201),
      (value): value is RegisteredUser => record(value) && isText(value.id) && isText(value.loginId) && isText(value.displayName)),
    getQuestionnaire: async () => checked(await request('/preference-questionnaire'), isQuestionnaire),
    getPreferences: async () => checked(await request('/me/preferences'), isPreferences),
    savePreferences: async (body: Submission) => checked(await request('/me/preferences', 'PUT', body),
      (value): value is Preferences => isPreferences(value) && value.saved &&
        value.questionnaireVersion === body.questionnaireVersion && value.updatedAt !== null),
    recommend: async (excludedMenuIds: string[]) => checked(
      normalizeRecommendation(await request('/menu-recommendations', 'POST', { excludedMenuIds })), isRecommendation),
  }
}

export type DemoApi = ReturnType<typeof createDemoApi>
