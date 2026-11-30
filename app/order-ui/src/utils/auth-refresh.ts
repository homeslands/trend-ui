import axios, { AxiosError, AxiosResponse } from 'axios'

import { useAuthStore } from '@/stores/auth.store'
import { useCurrentUrlStore } from '@/stores/current-url.store'
import { useUserStore } from '@/stores/user.store'
import { IApiResponse, IRefreshTokenResponse } from '@/types'
import { authURL, ROUTE } from '@/constants'
import { Capacitor } from '@capacitor/core'
import { unregisterDeviceToken } from '@/api/notification'
import { tokenRegistrationQueue } from '@/services/token-registration-queue'
import { showErrorToast } from './toast'
import { isValidRedirectUrl } from './current-url-manager'
import { getNativeFcmToken } from './getNativeFcmToken'
import { recordServerTime, serverNow } from './server-clock'
import { parseServerTime } from './parse-server-time'

export const REFRESH_TIMEOUT_MS = 15000
export const ACCESS_TOKEN_EXPIRY_MARGIN_MS = 5000

export type RefreshResult =
  | { status: 'refreshed'; accessToken: string }
  | { status: 'invalid' }
  // BE trả 401 vì access token chưa hết hạn theo giờ server
  | { status: 'still-valid' }
  | { status: 'transient'; error: unknown }

// Hết hạn theo giờ server, chừa biên để tránh gọi sát mốc
export function isAccessTokenExpired(): boolean {
  const { token, expireTime } = useAuthStore.getState()
  if (!token) return false
  const expireAt = parseServerTime(expireTime)
  if (!expireAt) return true
  return serverNow() > expireAt.valueOf() + ACCESS_TOKEN_EXPIRY_MARGIN_MS
}

// Chỉ 4xx (trừ 408/429) mới chắc chắn là refresh token không dùng được
const isInvalidSessionError = (error: unknown): boolean => {
  if (!(error instanceof AxiosError)) return false
  const status = error.response?.status
  return (
    status !== undefined &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    status !== 429
  )
}

// Kiểm tra FCM token sau khi refresh, không chặn kết quả
const recheckFcmToken = () => {
  if (!Capacitor.isNativePlatform()) return
  getNativeFcmToken()
    .then(async (newFcmToken) => {
      const savedFcmToken = useUserStore.getState().getDeviceToken()

      if (newFcmToken && newFcmToken !== savedFcmToken && savedFcmToken) {
        // Token FCM đã đổi → huỷ token cũ, đăng ký token mới
        try {
          await unregisterDeviceToken(savedFcmToken)

          const userInfo = useUserStore.getState().getUserInfo()
          await tokenRegistrationQueue.enqueue({
            token: newFcmToken,
            platform: Capacitor.getPlatform(),
            userAgent: navigator.userAgent,
            userId: userInfo?.slug,
          })

          useUserStore.getState().setDeviceToken(newFcmToken)
          localStorage.setItem(
            'fcm_token_registered_at',
            Date.now().toString(),
          )
        } catch {
          // Bỏ qua lỗi FCM
        }
      }
    })
    .catch(() => {
      // Bỏ qua lỗi FCM, không ảnh hưởng luồng auth
    })
}

// 401 nhưng access token vẫn còn hạn theo giờ server → BE từ chối vì chưa hết hạn
const isAccessTokenStillValid = (error: unknown): boolean => {
  if (!(error instanceof AxiosError) || error.response?.status !== 401) {
    return false
  }
  const expireAt = parseServerTime(useAuthStore.getState().expireTime)
  return !!expireAt && serverNow() < expireAt.valueOf()
}

const logoutAndRememberUrl = () => {
  const { setCurrentUrl, shouldUpdateUrl } = useCurrentUrlStore.getState()
  useAuthStore.getState().setLogout()
  showErrorToast(1017)
  const currentUrl = window.location.pathname
  if (
    currentUrl !== ROUTE.LOGIN &&
    isValidRedirectUrl(currentUrl) &&
    shouldUpdateUrl(currentUrl)
  ) {
    setCurrentUrl(currentUrl)
  }
}

const doRefresh = async (): Promise<RefreshResult> => {
  const auth = useAuthStore.getState()
  // Không có refresh token thì không gọi mạng, để phía gọi quyết định
  if (!auth.refreshToken) return { status: 'invalid' }

  const sentRefreshToken = auth.refreshToken
  auth.setIsRefreshing(true)
  try {
    // axios trần, không qua instance để tránh vòng interceptor.
    // Bước 9.7: refresh token do shared-user (identity) phát hành và gia hạn;
    // trend không còn route /auth/refresh (404 ở đó bị coi là phiên hỏng ⇒
    // đăng xuất). Request gốc gãy ở client nào thì cũng refresh ở đây.
    const response: AxiosResponse<IApiResponse<IRefreshTokenResponse>> =
      await axios.post(
        `${authURL}/auth/refresh`,
        { refreshToken: sentRefreshToken, accessToken: auth.token },
        { timeout: REFRESH_TIMEOUT_MS },
      )

    recordServerTime(response.data?.timestamp)
    const result = response.data?.result
    // Phản hồi thiếu token → coi là lỗi tạm, không ghi store
    if (!result?.accessToken || !result?.refreshToken) {
      return {
        status: 'transient',
        error: new Error('Invalid refresh response'),
      }
    }
    // Đã đăng xuất hoặc đăng nhập lại trong lúc chờ → bỏ kết quả
    if (useAuthStore.getState().refreshToken !== sentRefreshToken) {
      return { status: 'invalid' }
    }
    const store = useAuthStore.getState()
    store.setToken(result.accessToken)
    store.setRefreshToken(result.refreshToken)
    store.setExpireTime(result.expireTime)
    store.setExpireTimeRefreshToken(result.expireTimeRefreshToken)
    recheckFcmToken()
    return { status: 'refreshed', accessToken: result.accessToken }
  } catch (error) {
    // Ghi giờ server từ body lỗi trước khi phân loại
    if (error instanceof AxiosError) {
      recordServerTime(
        (error.response?.data as { timestamp?: unknown } | undefined)
          ?.timestamp,
      )
    }
    if (isInvalidSessionError(error)) {
      if (isAccessTokenStillValid(error)) return { status: 'still-valid' }
      logoutAndRememberUrl()
      return { status: 'invalid' }
    }
    return { status: 'transient', error }
  } finally {
    useAuthStore.getState().setIsRefreshing(false)
  }
}

let inflight: Promise<RefreshResult> | null = null

// Mọi lời gọi đồng thời dùng chung một request refresh
export function refreshSession(): Promise<RefreshResult> {
  if (!inflight) {
    inflight = doRefresh().finally(() => {
      inflight = null
    })
  }
  return inflight
}
