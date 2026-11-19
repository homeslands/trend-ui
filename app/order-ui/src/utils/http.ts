import axios, {
  AxiosError,
  AxiosHeaders,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from 'axios'
import NProgress from 'nprogress'

import { useAuthStore } from '@/stores/auth.store'
import { useLoadingStore } from '@/stores/loading.store'
import { useRequestStore } from '@/stores/request.store'
import { baseURL } from '@/constants'
import { isAccessTokenExpired, refreshSession } from './auth-refresh'
import { recordServerTime } from './server-clock'

NProgress.configure({ showSpinner: false, trickleSpeed: 200 })

// Lỗi trả cho request khi không gia hạn được phiên trước lúc gửi
export class SessionRefreshError extends Error {
  reason: 'invalid' | 'transient'
  cause?: unknown

  constructor(reason: 'invalid' | 'transient', cause?: unknown) {
    super(`Session refresh failed: ${reason}`)
    this.name = 'SessionRefreshError'
    this.reason = reason
    this.cause = cause
  }
}

interface CustomAxiosRequestConfig extends InternalAxiosRequestConfig {
  doNotShowLoading?: boolean
  // Đã tăng bộ đếm loading cho request này
  _counted?: boolean
  // Đã gửi lại một lần sau 401
  _retry?: boolean
}

// Endpoint auth công khai: 401 ở đây là lỗi nghiệp vụ, không gia hạn phiên
const PUBLIC_AUTH_URL = /^\/auth\/(login|register|refresh|forgot-password)(\/|\?|$)/

const axiosInstance: AxiosInstance = axios.create({
  baseURL,
  timeout: 10000,
  withCredentials: true,
})

// Gắn cùng bộ interceptor (token, gia hạn phiên, loading bar, giờ server) cho
// mọi axios instance trong app: client trend (dưới đây) và client shared-user
// (http-auth.ts). refreshSession() là single-flight dùng chung nên 2 client
// không đua nhau refresh. Gửi lại sau 401 đi qua đúng instance đã gửi.
export function attachAuthInterceptors(instance: AxiosInstance) {
  // Có token thì gắn token (gia hạn trước nếu hết hạn); không có thì gửi như khách
  instance.interceptors.request.use(
    async (config: InternalAxiosRequestConfig) => {
      const customConfig = config as CustomAxiosRequestConfig

      if (useAuthStore.getState().token && isAccessTokenExpired()) {
        const result = await refreshSession()
        // still-valid: token hiện tại vẫn dùng được, gửi tiếp
        if (result.status !== 'refreshed' && result.status !== 'still-valid') {
          return Promise.reject(
            new SessionRefreshError(
              result.status,
              result.status === 'transient' ? result.error : undefined,
            ),
          )
        }
      }

      // Đọc lại token sau khi có thể đã gia hạn
      const token = useAuthStore.getState().token
      if (token) {
        config.headers['Authorization'] = `Bearer ${token}`
        if (!customConfig.doNotShowLoading && !customConfig._counted) {
          useLoadingStore.getState().setIsLoading(true)
          const requestStore = useRequestStore.getState()
          if (requestStore.requestQueueSize === 0) {
            NProgress.start()
          }
          requestStore.incrementRequestQueueSize()
          customConfig._counted = true
        }
      }
      return config
    },
    (error) => {
      useLoadingStore.getState().setIsLoading(false)
      return Promise.reject(error)
    },
  )

  instance.interceptors.response.use(
    (response) => {
      recordServerTime(response.data?.timestamp)
      useLoadingStore.getState().setIsLoading(false)
      finishLoading(response.config as CustomAxiosRequestConfig)
      return response
    },
    async (error) => {
      const response = (error as AxiosError | undefined)?.response
      if (response) {
        recordServerTime((response.data as { timestamp?: unknown })?.timestamp)
      }
      const config = (error as AxiosError | undefined)?.config as
        | CustomAxiosRequestConfig
        | undefined
      useLoadingStore.getState().setIsLoading(false)
      finishLoading(config)

      const sentAuth = getSentAuth(config)
      if (
        !config ||
        response?.status !== 401 ||
        config._retry ||
        !sentAuth ||
        PUBLIC_AUTH_URL.test(config.url ?? '')
      ) {
        return Promise.reject(error)
      }
      config._retry = true

      // Token đã được đổi trong lúc chờ → gửi lại luôn bằng token mới
      const currentToken = useAuthStore.getState().token
      if (!currentToken) return Promise.reject(error)
      if (`Bearer ${currentToken}` !== sentAuth) return instance(config)

      const result = await refreshSession()
      if (result.status === 'refreshed') return instance(config)
      // still-valid: token bị từ chối vì lý do khác, gửi lại sẽ lặp → trả lỗi gốc
      return Promise.reject(error)
    },
  )
}

attachAuthInterceptors(axiosInstance)

// Đọc header Authorization đã gửi (AxiosHeaders hoặc object thường)
function getSentAuth(config?: InternalAxiosRequestConfig): string | undefined {
  if (!config?.headers) return undefined
  const value = AxiosHeaders.from(config.headers).get('Authorization')
  return typeof value === 'string' ? value : undefined
}

// Chỉ giảm bộ đếm khi request này đã được đếm
function finishLoading(config?: CustomAxiosRequestConfig) {
  if (!config?._counted) return
  config._counted = false
  useRequestStore.getState().decrementRequestQueueSize()
  if (useRequestStore.getState().requestQueueSize > 0) {
    NProgress.inc()
  } else {
    NProgress.done()
  }
}

export default axiosInstance
