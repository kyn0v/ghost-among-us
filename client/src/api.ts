const BASE_URL = import.meta.env.VITE_API_BASE_URL as string

function getToken(): string {
  return uni.getStorageSync('token') || ''
}

// Singleton login promise — prevents concurrent uni.login calls
let _loginPromise: Promise<any> | null = null

function setToken(token: string) {
  uni.setStorageSync('token', token)
}

function getRefreshToken(): string {
  return uni.getStorageSync('refreshToken') || ''
}

function setRefreshToken(token: string) {
  uni.setStorageSync('refreshToken', token)
}

function clearTokens() {
  uni.removeStorageSync('token')
  uni.removeStorageSync('refreshToken')
}

let isRefreshing = false

async function request<T = any>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  data?: any,
  _isRetry = false
): Promise<T> {
  const token = getToken()
  const header: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) header['Authorization'] = `Bearer ${token}`

  const res: any = await new Promise((resolve, reject) => {
    uni.request({
      url: `${BASE_URL}${path}`,
      method,
      data,
      header,
      success: resolve,
      fail: reject,
    })
  })

  if (res.statusCode === 401 && !_isRetry && getRefreshToken() && !isRefreshing) {
    try {
      isRefreshing = true
      await doRefreshToken()
      isRefreshing = false
      return request<T>(method, path, data, true)
    } catch {
      isRefreshing = false
      clearTokens()
      throw new Error('Token refresh failed')
    }
  }

  if (res.statusCode >= 400) {
    const msg = (res.data as any)?.message || (res.data as any)?.error || '请求失败'
    uni.showToast({ title: msg, icon: 'none' })
    throw new Error(msg)
  }

  return res.data as T
}

// Auth
async function doRefreshToken() {
  const rt = getRefreshToken()
  const res: any = await new Promise((resolve, reject) => {
    uni.request({
      url: `${BASE_URL}/api/auth/refresh`,
      method: 'POST',
      data: { refreshToken: rt },
      header: { 'Content-Type': 'application/json' },
      success: (r) => (r.statusCode < 400 ? resolve(r.data) : reject(r)),
      fail: reject,
    })
  })
  setToken(res.accessToken)
  if (res.refreshToken) setRefreshToken(res.refreshToken)
}

export function isH5(): boolean {
  // #ifdef H5
  return true
  // #endif
  // #ifndef H5
  return false
  // #endif
}

export async function login(): Promise<any> {
  // H5: skip auto-login (user must call loginWeb with nickname)
  if (isH5()) return null

  // Reuse in-flight login to prevent concurrent uni.login calls
  if (_loginPromise) return _loginPromise
  _loginPromise = (async () => {
    try {
      const loginRes: any = await new Promise((resolve, reject) => {
        uni.login({ provider: 'weixin', success: resolve, fail: reject })
      })
      const data = await request<any>('POST', '/api/auth/login', { code: loginRes.code })
      if (data.accessToken) setToken(data.accessToken)
      if (data.refreshToken) setRefreshToken(data.refreshToken)
      return data
    } finally {
      _loginPromise = null
    }
  })()
  return _loginPromise
}

export async function loginWeb(nickname: string): Promise<any> {
  const webId = uni.getStorageSync('webId') || ''
  const data = await request<any>('POST', '/api/auth/login-web', { nickname, webId: webId || undefined })
  if (data.accessToken) setToken(data.accessToken)
  if (data.refreshToken) setRefreshToken(data.refreshToken)
  if (data.webId) uni.setStorageSync('webId', data.webId)
  return data
}

export function refreshToken() {
  return doRefreshToken()
}

export function getMe() {
  return request<any>('GET', '/api/auth/me')
}

export function updateMe(data: { nickname?: string; avatar?: string }) {
  return request<any>('PUT', '/api/auth/me', data)
}

// Rooms
export function createTestRoom() {
  return request<any>('POST', '/api/rooms/test')
}

export function getRoom(code: string) {
  return request<any>('GET', `/api/rooms/${code}`)
}

export function joinRoom(code: string) {
  return request<any>('POST', `/api/rooms/${code}/join`)
}

export function leaveRoom(code: string) {
  return request<any>('POST', `/api/rooms/${code}/leave`)
}

export function takeSeat(code: string, seatIndex: number) {
  return request<any>('POST', `/api/rooms/${code}/seat`, { seatIndex })
}

export function startGame(code: string) {
  return request<any>('POST', `/api/rooms/${code}/start`)
}

export function setupWords(
  code: string,
  data: {
    wordLength?: number
    wordA: string
    wordB: string
    majorityCount: number
    minorityCount: number
    ghostCount: number
  }
) {
  return request<any>('POST', `/api/rooms/${code}/setup`, data)
}

export function assignRoles(code: string) {
  return request<any>('POST', `/api/rooms/${code}/assign`)
}

export function toggleGodView(code: string) {
  return request<any>('POST', `/api/rooms/${code}/toggle-god-view`)
}

export function initSeats(code: string, playerCount: number) {
  return request<any>('POST', `/api/rooms/${code}/init-seats`, { playerCount })
}

export function eliminateSeat(code: string, seatIndex: number) {
  return request<any>('POST', `/api/rooms/${code}/eliminate`, { seatIndex })
}

export function reveal(code: string) {
  return request<any>('POST', `/api/rooms/${code}/reveal`)
}

export function restartGame(code: string) {
  return request<any>('POST', `/api/rooms/${code}/restart`)
}
