import { beforeEach, describe, expect, it } from 'vitest'
import moment from 'moment'
import { useAuthStore } from '@/stores/auth.store'
import { parseServerTime } from '@/utils/parse-server-time'
import { recordServerTime, resetServerClock } from '@/utils/server-clock'

const BE_FORMAT = 'ddd MMM DD YYYY HH:mm:ss [GMT]ZZ'
const seed = (over = {}) =>
  useAuthStore.setState({
    token: 't',
    refreshToken: 'r',
    expireTime: moment().subtract(1, 'minute').locale('en').format(BE_FORMAT), // access hết hạn
    expireTimeRefreshToken: moment().add(7, 'days').locale('en').format(BE_FORMAT), // refresh còn hạn
    isRefreshing: false,
    ...over,
  })

describe('auth store', () => {
  beforeEach(() => {
    localStorage.clear()
    resetServerClock()
  })

  it('isAuthenticated() vẫn true khi đang refresh (access hết hạn, refresh còn hạn)', () => {
    seed({ isRefreshing: true })
    expect(useAuthStore.getState().isAuthenticated()).toBe(true)
  })

  it('không ghi isRefreshing xuống localStorage', () => {
    seed({ isRefreshing: true })
    expect(
      JSON.parse(localStorage.getItem('auth-storage')!).state,
    ).not.toHaveProperty('isRefreshing')
  })

  it('bản lưu cũ có isRefreshing: true → hydrate xong là false', async () => {
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 't', isRefreshing: true }, version: 0 }),
    )
    await useAuthStore.persist.rehydrate()
    expect(useAuthStore.getState().isRefreshing).toBe(false)
  })

  it('máy nhanh 10 phút, refresh token còn 5 phút theo giờ server → vẫn đăng nhập', () => {
    recordServerTime(moment().subtract(10, 'minutes').toISOString())
    seed({
      expireTimeRefreshToken: moment()
        .subtract(5, 'minutes')
        .locale('en')
        .format(BE_FORMAT),
    })
    expect(useAuthStore.getState().isAuthenticated()).toBe(true)
  })

  it('refresh token hết hạn thật → false', () => {
    seed({
      expireTimeRefreshToken: moment().subtract(1, 'hour').locale('en').format(BE_FORMAT),
    })
    expect(useAuthStore.getState().isAuthenticated()).toBe(false)
    expect(useAuthStore.getState().isTokenValid()).toBe(false)
  })

  it('parseServerTime đọc được cả ISO lẫn định dạng moment().toString() của BE', () => {
    expect(parseServerTime('2026-11-19T10:00:00.000Z')?.isValid()).toBe(true)
    expect(
      parseServerTime('Thu Nov 19 2026 17:00:00 GMT+0700')?.toISOString(),
    ).toBe('2026-11-19T10:00:00.000Z')
    expect(parseServerTime('rác')).toBeNull()
  })
})
