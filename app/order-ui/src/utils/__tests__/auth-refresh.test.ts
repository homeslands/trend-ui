import { beforeEach, describe, expect, it, vi } from 'vitest'
import axios, { AxiosError } from 'axios'
import moment from 'moment'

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
import { showErrorToast } from '@/utils/toast'
import {
  recordServerTime,
  resetServerClock,
  serverNow,
} from '@/utils/server-clock'
import {
  ACCESS_TOKEN_EXPIRY_MARGIN_MS,
  REFRESH_TIMEOUT_MS,
  isAccessTokenExpired,
  refreshSession,
} from '@/utils/auth-refresh'

const seedAuth = (over = {}) =>
  useAuthStore.setState({
    token: 'OLD',
    refreshToken: 'REFRESH',
    expireTime: new Date(Date.now() - 60000).toISOString(),
    expireTimeRefreshToken: new Date(Date.now() + 86400000).toISOString(),
    isRefreshing: false,
    ...over,
  })

const okResponse = {
  data: {
    result: {
      accessToken: 'NEW',
      refreshToken: 'NEW_REFRESH',
      expireTime: new Date(Date.now() + 600000).toISOString(),
      expireTimeRefreshToken: new Date(Date.now() + 86400000).toISOString(),
    },
  },
}

const httpError = (status: number, data?: unknown) =>
  new AxiosError('fail', 'ERR_BAD_RESPONSE', undefined, undefined, {
    status,
    data,
  } as never)

describe('auth-refresh', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.mocked(showErrorToast).mockClear()
    localStorage.clear()
    resetServerClock()
    seedAuth()
  })

  it('isAccessTokenExpired: máy nhanh 5 phút, token còn 2 phút theo giờ server → false', () => {
    recordServerTime(moment().subtract(5, 'minutes').toISOString())
    seedAuth({ expireTime: moment().subtract(3, 'minutes').toISOString() })
    expect(isAccessTokenExpired()).toBe(false)
  })

  it('isAccessTokenExpired: chỉ true khi đã qua mốc hết hạn hơn margin', () => {
    seedAuth({ expireTime: new Date(Date.now() - 3000).toISOString() })
    expect(isAccessTokenExpired()).toBe(false)
    seedAuth({
      expireTime: new Date(
        Date.now() - ACCESS_TOKEN_EXPIRY_MARGIN_MS - 1000,
      ).toISOString(),
    })
    expect(isAccessTokenExpired()).toBe(true)
  })

  it('isAccessTokenExpired: không có token → false; expireTime không parse được → true', () => {
    seedAuth({ token: undefined })
    expect(isAccessTokenExpired()).toBe(false)
    seedAuth({ expireTime: 'rác' })
    expect(isAccessTokenExpired()).toBe(true)
  })

  it('thành công: lưu token mới và trả refreshed', async () => {
    vi.spyOn(axios, 'post').mockResolvedValueOnce(okResponse)
    const result = await refreshSession()
    expect(result).toEqual({ status: 'refreshed', accessToken: 'NEW' })
    expect(useAuthStore.getState()).toMatchObject({
      token: 'NEW',
      refreshToken: 'NEW_REFRESH',
      expireTime: okResponse.data.result.expireTime,
      expireTimeRefreshToken: okResponse.data.result.expireTimeRefreshToken,
    })
  })

  it('3 lời gọi đồng thời → axios.post chỉ chạy 1 lần, cả 3 nhận cùng kết quả', async () => {
    vi.spyOn(axios, 'post').mockResolvedValue(okResponse)
    const results = await Promise.all([
      refreshSession(),
      refreshSession(),
      refreshSession(),
    ])
    expect(axios.post).toHaveBeenCalledTimes(1)
    expect(results.every((r) => r.status === 'refreshed')).toBe(true)
    expect(results[0] === results[1] && results[1] === results[2]).toBe(true)
  })

  it('lỗi mạng → transient, token và refreshToken giữ nguyên', async () => {
    vi.spyOn(axios, 'post').mockRejectedValueOnce(
      new AxiosError('Network Error', 'ERR_NETWORK'),
    )
    expect((await refreshSession()).status).toBe('transient')
    expect(useAuthStore.getState()).toMatchObject({
      token: 'OLD',
      refreshToken: 'REFRESH',
    })
    expect(showErrorToast).not.toHaveBeenCalled()
  })

  it.each([502, 408, 429])('server %i → transient, không logout', async (s) => {
    vi.spyOn(axios, 'post').mockRejectedValueOnce(httpError(s))
    expect((await refreshSession()).status).toBe('transient')
    expect(useAuthStore.getState().token).toBe('OLD')
    expect(showErrorToast).not.toHaveBeenCalled()
  })

  it.each([401, 400])('server %i → invalid, đã logout', async (s) => {
    vi.spyOn(axios, 'post').mockRejectedValueOnce(httpError(s))
    expect((await refreshSession()).status).toBe('invalid')
    expect(useAuthStore.getState().token).toBeUndefined()
    expect(showErrorToast).toHaveBeenCalledWith(1017)
  })

  it('máy nhanh 5 phút, chưa có offset: refresh 401 nhưng token còn hạn theo giờ server → still-valid, không logout', async () => {
    const serverIso = moment().subtract(5, 'minutes').toISOString()
    seedAuth({ expireTime: moment().subtract(3, 'minutes').toISOString() })
    vi.spyOn(axios, 'post').mockRejectedValueOnce(
      httpError(401, { timestamp: serverIso }),
    )

    expect(await refreshSession()).toEqual({ status: 'still-valid' })
    expect(useAuthStore.getState()).toMatchObject({
      token: 'OLD',
      refreshToken: 'REFRESH',
    })
    expect(showErrorToast).not.toHaveBeenCalled()
    expect(Math.abs(serverNow() - Date.parse(serverIso))).toBeLessThan(1000)
  })

  it('refresh 401 và token đã hết hạn theo giờ server (timestamp sau expireTime) → invalid, đã logout', async () => {
    vi.spyOn(axios, 'post').mockRejectedValueOnce(
      httpError(401, { timestamp: new Date().toISOString() }),
    )
    expect((await refreshSession()).status).toBe('invalid')
    expect(useAuthStore.getState().token).toBeUndefined()
    expect(showErrorToast).toHaveBeenCalledWith(1017)
  })

  it('refresh thành công có timestamp → serverNow() theo giờ server', async () => {
    const serverIso = new Date(Date.now() - 600_000).toISOString()
    vi.spyOn(axios, 'post').mockResolvedValueOnce({
      data: { ...okResponse.data, timestamp: serverIso },
    })
    expect((await refreshSession()).status).toBe('refreshed')
    expect(Math.abs(serverNow() - Date.parse(serverIso))).toBeLessThan(1000)
  })

  it('không có refreshToken → invalid, không gọi mạng', async () => {
    seedAuth({ refreshToken: undefined })
    const spy = vi.spyOn(axios, 'post')
    expect((await refreshSession()).status).toBe('invalid')
    expect(spy).not.toHaveBeenCalled()
    expect(showErrorToast).not.toHaveBeenCalled()
    expect(useAuthStore.getState().token).toBe('OLD')
  })

  it('phản hồi thiếu accessToken → transient, không ghi store', async () => {
    vi.spyOn(axios, 'post').mockResolvedValueOnce({
      data: { result: { refreshToken: 'R' } },
    })
    expect((await refreshSession()).status).toBe('transient')
    expect(useAuthStore.getState()).toMatchObject({
      token: 'OLD',
      refreshToken: 'REFRESH',
    })
  })

  it('phản hồi thiếu refreshToken → transient, không ghi store', async () => {
    vi.spyOn(axios, 'post').mockResolvedValueOnce({
      data: { result: { accessToken: 'A' } },
    })
    expect((await refreshSession()).status).toBe('transient')
    expect(useAuthStore.getState()).toMatchObject({
      token: 'OLD',
      refreshToken: 'REFRESH',
    })
  })

  it('đăng xuất trong lúc chờ refresh → không ghi token mới, trả invalid', async () => {
    let resolve!: (v: unknown) => void
    vi.spyOn(axios, 'post').mockReturnValueOnce(
      new Promise((r) => (resolve = r)),
    )
    const p = refreshSession()
    useAuthStore.getState().setLogout()
    resolve(okResponse)
    expect((await p).status).toBe('invalid')
    expect(useAuthStore.getState().token).toBeUndefined()
    expect(showErrorToast).not.toHaveBeenCalled()
  })

  it('truyền timeout = REFRESH_TIMEOUT_MS cho request refresh', async () => {
    vi.spyOn(axios, 'post').mockResolvedValueOnce(okResponse)
    await refreshSession()
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining('/auth/refresh'),
      { refreshToken: 'REFRESH', accessToken: 'OLD' },
      expect.objectContaining({ timeout: REFRESH_TIMEOUT_MS }),
    )
  })

  it('timeout (ECONNABORTED) → transient và lần gọi sau chạy request mới', async () => {
    const spy = vi
      .spyOn(axios, 'post')
      .mockRejectedValueOnce(new AxiosError('timeout', 'ECONNABORTED'))
      .mockResolvedValueOnce(okResponse)
    expect((await refreshSession()).status).toBe('transient')
    expect((await refreshSession()).status).toBe('refreshed')
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('isRefreshing bật trong lúc chờ, tắt sau khi xong (cả khi lỗi)', async () => {
    let resolve!: (v: unknown) => void
    vi.spyOn(axios, 'post').mockReturnValueOnce(
      new Promise((r) => (resolve = r)),
    )
    const p = refreshSession()
    expect(useAuthStore.getState().isRefreshing).toBe(true)
    resolve(okResponse)
    await p
    expect(useAuthStore.getState().isRefreshing).toBe(false)

    vi.spyOn(axios, 'post').mockRejectedValueOnce(
      new AxiosError('x', 'ERR_NETWORK'),
    )
    await refreshSession()
    expect(useAuthStore.getState().isRefreshing).toBe(false)
  })
})
