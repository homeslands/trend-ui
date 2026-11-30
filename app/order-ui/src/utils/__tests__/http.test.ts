import { MockInstance, beforeEach, describe, expect, it, vi } from 'vitest'
import axios, {
  AxiosAdapter,
  AxiosError,
  AxiosHeaders,
  AxiosResponse,
} from 'axios'

vi.mock('@capacitor/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@capacitor/core')>()
  return {
    ...actual,
    Capacitor: { ...actual.Capacitor, isNativePlatform: () => false },
  }
})
vi.mock('@/api/notification', () => ({ unregisterDeviceToken: vi.fn() }))
vi.mock('@/utils/getNativeFcmToken', () => ({
  getNativeFcmToken: vi.fn().mockResolvedValue(null),
}))
vi.mock('@/services/token-registration-queue', () => ({
  tokenRegistrationQueue: { enqueue: vi.fn() },
}))
vi.mock('@/utils/toast', () => ({ showErrorToast: vi.fn() }))

import { useAuthStore } from '@/stores/auth.store'
import { useRequestStore } from '@/stores/request.store'
import { resetServerClock, serverNow } from '@/utils/server-clock'
import http, { SessionRefreshError } from '@/utils/http'

type Step = {
  status: number
  data?: unknown
  before?: () => void
}

let sentAuth: (string | undefined)[]
let script: Step[]

// Adapter giả: ghi lại header đã gửi, trả response theo kịch bản
const fakeAdapter: AxiosAdapter = async (config) => {
  const auth = AxiosHeaders.from(config.headers).get('Authorization')
  sentAuth.push(auth === undefined || auth === null ? undefined : String(auth))
  const step = script.shift() ?? { status: 200 }
  step.before?.()
  const response: AxiosResponse = {
    data: step.data ?? {},
    status: step.status,
    statusText: '',
    headers: {},
    config,
  }
  if (step.status >= 200 && step.status < 300) return response
  throw new AxiosError(
    `Request failed with status code ${step.status}`,
    'ERR_BAD_REQUEST',
    config,
    {},
    response,
  )
}

const refreshOk = {
  data: {
    result: {
      accessToken: 'NEW_ACCESS',
      refreshToken: 'NEW_REFRESH',
      expireTime: new Date(Date.now() + 600000).toISOString(),
      expireTimeRefreshToken: new Date(Date.now() + 86400000).toISOString(),
    },
  },
}

const seedAuth = (over = {}) =>
  useAuthStore.setState({
    token: 'OLD_ACCESS',
    refreshToken: 'OLD_REFRESH',
    expireTime: new Date(Date.now() + 600000).toISOString(),
    expireTimeRefreshToken: new Date(Date.now() + 86400000).toISOString(),
    isRefreshing: false,
    ...over,
  })

const seedExpired = () =>
  seedAuth({ expireTime: new Date(Date.now() - 60000).toISOString() })

describe('http interceptors', () => {
  let refreshSpy: MockInstance<typeof axios.post>

  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    resetServerClock()
    useRequestStore.setState({ requestQueueSize: 0 })
    seedAuth()
    sentAuth = []
    script = []
    http.defaults.adapter = fakeAdapter
    refreshSpy = vi.spyOn(axios, 'post').mockResolvedValue(refreshOk)
  })

  it('token hết hạn: refresh xong thì request mang token MỚI', async () => {
    seedExpired()
    await http.get('/orders')
    expect(refreshSpy).toHaveBeenCalledTimes(1)
    expect(sentAuth).toEqual(['Bearer NEW_ACCESS'])
    expect(useRequestStore.getState().requestQueueSize).toBe(0)
  })

  it('3 request đồng thời khi token hết hạn → refresh 1 lần, cả 3 mang token mới', async () => {
    seedExpired()
    let resolveRefresh: (value: unknown) => void = () => {}
    refreshSpy.mockImplementation(
      () => new Promise((resolve) => (resolveRefresh = resolve)),
    )

    const all = Promise.all([
      http.get('/orders'),
      http.get('/products'),
      http.get('/branch'),
    ])
    await new Promise((r) => setTimeout(r, 0))
    resolveRefresh(refreshOk)
    await all

    expect(refreshSpy).toHaveBeenCalledTimes(1)
    expect(sentAuth).toEqual([
      'Bearer NEW_ACCESS',
      'Bearer NEW_ACCESS',
      'Bearer NEW_ACCESS',
    ])
    expect(useRequestStore.getState().requestQueueSize).toBe(0)
  })

  it('refresh lỗi mạng → request bị từ chối bằng SessionRefreshError("transient"), không request nào được gửi, token còn nguyên', async () => {
    seedExpired()
    refreshSpy.mockRejectedValue(new AxiosError('Network Error', 'ERR_NETWORK'))

    const error = await http.get('/orders').catch((e) => e)

    expect(error).toBeInstanceOf(SessionRefreshError)
    expect(error.reason).toBe('transient')
    expect(sentAuth).toEqual([])
    expect(useAuthStore.getState().token).toBe('OLD_ACCESS')
    expect(useAuthStore.getState().refreshToken).toBe('OLD_REFRESH')
  })

  it('refresh bị server từ chối → SessionRefreshError("invalid"), không gửi request', async () => {
    seedExpired()
    refreshSpy.mockRejectedValue(
      new AxiosError('fail', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 401,
      } as never),
    )

    const error = await http.get('/orders').catch((e) => e)

    expect(error).toBeInstanceOf(SessionRefreshError)
    expect(error.reason).toBe('invalid')
    expect(sentAuth).toEqual([])
  })

  it('máy nhanh, refresh trả 401 vì token còn hạn theo giờ server → gửi request bằng token cũ, không từ chối', async () => {
    seedExpired()
    refreshSpy.mockRejectedValue(
      new AxiosError('fail', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 401,
        data: { timestamp: new Date(Date.now() - 300_000).toISOString() },
      } as never),
    )

    const response = await http.get('/orders')

    expect(response.status).toBe(200)
    expect(refreshSpy).toHaveBeenCalledTimes(1)
    expect(sentAuth).toEqual(['Bearer OLD_ACCESS'])
    expect(useAuthStore.getState().token).toBe('OLD_ACCESS')
    expect(useRequestStore.getState().requestQueueSize).toBe(0)
  })

  it('request bị 401, refresh trả still-valid → không gửi lại, trả lỗi 401 gốc', async () => {
    script = [{ status: 401 }]
    refreshSpy.mockRejectedValue(
      new AxiosError('fail', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 401,
        data: { timestamp: new Date().toISOString() },
      } as never),
    )

    const error = await http.get('/orders').catch((e) => e)

    expect(error).toBeInstanceOf(AxiosError)
    expect(error.config.url).toBe('/orders')
    expect(error.response.status).toBe(401)
    expect(refreshSpy).toHaveBeenCalledTimes(1)
    expect(sentAuth).toEqual(['Bearer OLD_ACCESS'])
    expect(useAuthStore.getState().token).toBe('OLD_ACCESS')
    expect(useRequestStore.getState().requestQueueSize).toBe(0)
  })

  it('server trả 401 dù giờ máy nói token còn hạn → refresh rồi gửi lại đúng 1 lần, lần 2 mang token mới', async () => {
    script = [{ status: 401 }, { status: 200, data: { ok: true } }]

    const response = await http.get('/orders')

    expect(response.data).toEqual({ ok: true })
    expect(refreshSpy).toHaveBeenCalledTimes(1)
    expect(sentAuth).toEqual(['Bearer OLD_ACCESS', 'Bearer NEW_ACCESS'])
    expect(useRequestStore.getState().requestQueueSize).toBe(0)
  })

  it('gửi lại vẫn 401 → trả lỗi, không lặp vô hạn (tổng 2 lần gửi)', async () => {
    script = [{ status: 401 }, { status: 401 }]

    const error = await http.get('/orders').catch((e) => e)

    expect(error).toBeInstanceOf(AxiosError)
    expect(error.response.status).toBe(401)
    expect(sentAuth).toHaveLength(2)
    expect(refreshSpy).toHaveBeenCalledTimes(1)
    expect(useRequestStore.getState().requestQueueSize).toBe(0)
  })

  it('401 mà refresh thất bại → trả lỗi 401 gốc, không gửi lại', async () => {
    script = [{ status: 401 }]
    refreshSpy.mockRejectedValue(new AxiosError('Network Error', 'ERR_NETWORK'))

    const error = await http.get('/orders').catch((e) => e)

    expect(error).toBeInstanceOf(AxiosError)
    expect(error.response.status).toBe(401)
    expect(sentAuth).toEqual(['Bearer OLD_ACCESS'])
    expect(useRequestStore.getState().requestQueueSize).toBe(0)
  })

  it('401 khi token trong store đã đổi → gửi lại luôn với token mới, không refresh', async () => {
    script = [
      {
        status: 401,
        before: () => useAuthStore.setState({ token: 'OTHER_ACCESS' }),
      },
      { status: 200 },
    ]

    await http.get('/orders')

    expect(refreshSpy).not.toHaveBeenCalled()
    expect(sentAuth).toEqual(['Bearer OLD_ACCESS', 'Bearer OTHER_ACCESS'])
  })

  it('401 từ /auth/login → không refresh, không gửi lại', async () => {
    script = [{ status: 401 }]

    const error = await http.post('/auth/login', {}).catch((e) => e)

    expect(error.response.status).toBe(401)
    expect(refreshSpy).not.toHaveBeenCalled()
    expect(sentAuth).toHaveLength(1)
  })

  it('401 từ /auth/profile → vẫn refresh rồi gửi lại', async () => {
    script = [{ status: 401 }, { status: 200 }]

    await http.get('/auth/profile')

    expect(refreshSpy).toHaveBeenCalledTimes(1)
    expect(sentAuth).toEqual(['Bearer OLD_ACCESS', 'Bearer NEW_ACCESS'])
  })

  it('request bị từ chối trước khi gửi không làm requestQueueSize âm', async () => {
    seedExpired()
    refreshSpy.mockRejectedValue(new AxiosError('Network Error', 'ERR_NETWORK'))

    await http.get('/orders').catch(() => undefined)

    expect(useRequestStore.getState().requestQueueSize).toBe(0)
  })

  it('khách chưa đăng nhập (không token) → gửi như khách, không refresh', async () => {
    useAuthStore.setState({
      token: undefined,
      refreshToken: undefined,
      expireTime: undefined,
      expireTimeRefreshToken: undefined,
    })

    await http.get('/products')

    expect(refreshSpy).not.toHaveBeenCalled()
    expect(sentAuth).toEqual([undefined])
    // request khách không được đếm nên cũng không bị trừ
    expect(useRequestStore.getState().requestQueueSize).toBe(0)
  })

  it('khách nhận 401 → không refresh, không gửi lại', async () => {
    useAuthStore.setState({ token: undefined, refreshToken: undefined })
    script = [{ status: 401 }]

    await http.get('/orders').catch(() => undefined)

    expect(refreshSpy).not.toHaveBeenCalled()
    expect(sentAuth).toEqual([undefined])
  })

  it('response có timestamp → serverNow() theo giờ server', async () => {
    script = [
      {
        status: 200,
        data: { timestamp: new Date(Date.now() - 600_000).toISOString() },
      },
    ]

    await http.get('/orders')

    expect(Math.abs(serverNow() - (Date.now() - 600_000))).toBeLessThan(1000)
  })

  it('response lỗi có timestamp → vẫn ghi giờ server', async () => {
    script = [
      {
        status: 500,
        data: { timestamp: new Date(Date.now() + 600_000).toISOString() },
      },
    ]

    await http.get('/orders').catch(() => undefined)

    expect(Math.abs(serverNow() - (Date.now() + 600_000))).toBeLessThan(1000)
  })
})
