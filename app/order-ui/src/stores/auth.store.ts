import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { IAuthStore, AuthState } from '@/types'
import { parseServerTime } from '@/utils/parse-server-time'
import { serverNow } from '@/utils/server-clock'

export const useAuthStore = create<IAuthStore>()(
  persist(
    (set, get) => ({
      slug: undefined,
      token: undefined,
      refreshToken: undefined,
      expireTime: undefined,
      expireTimeRefreshToken: undefined,
      isRefreshing: false,
      isAuthenticated: () => {
        try {
          const { token, expireTime, refreshToken, expireTimeRefreshToken } =
            get()

          if (!token || !expireTime || !refreshToken || !expireTimeRefreshToken)
            return false

          const tokenExpiresAt = parseServerTime(expireTime)
          const refreshExpiresAt = parseServerTime(expireTimeRefreshToken)
          if (!tokenExpiresAt || !refreshExpiresAt) return false

          // Còn đăng nhập khi refresh token chưa hết hạn (so theo giờ server),
          // không phụ thuộc access token hay trạng thái đang refresh
          return serverNow() <= refreshExpiresAt.valueOf()
        } catch (error) {
          // eslint-disable-next-line no-console
          console.error('❌ Error checking authentication:', error)
          return false
        }
      },

      isTokenValid: () => {
        try {
          const { token, expireTime, refreshToken, expireTimeRefreshToken } =
            get()

          if (!token || !expireTime || !refreshToken || !expireTimeRefreshToken) {
            return false
          }

          const tokenExpiresAt = parseServerTime(expireTime)
          const refreshExpiresAt = parseServerTime(expireTimeRefreshToken)
          if (!tokenExpiresAt || !refreshExpiresAt) return false

          // Refresh token hết hạn thì invalid; còn hạn thì valid
          // (kể cả khi access token đã hết hạn)
          return serverNow() <= refreshExpiresAt.valueOf()
        } catch (error) {
          // eslint-disable-next-line no-console
          console.error('❌ Error validating token:', error)
          return false
        }
      },

      needsUserInfo: () => {
        // Basic implementation - để tránh circular dependency
        // Full logic sẽ được implement trong auth-helpers.ts
        return false
      },

      getAuthState: () => {
        const { isRefreshing } = get()

        if (isRefreshing) {
          return AuthState.REFRESHING
        }

        if (!get().isTokenValid()) {
          return AuthState.UNAUTHENTICATED
        }

        // Note: Full userInfo check được implement trong auth-helpers.ts
        // để tránh circular dependency
        return AuthState.AUTHENTICATED
      },
      setSlug: (slug: string) => set({ slug }),
      setToken: (token: string) => set({ token }),
      setRefreshToken: (refreshToken: string) => set({ refreshToken }),
      setExpireTime: (expireTime: string) => set({ expireTime }),
      setExpireTimeRefreshToken: (expireTimeRefreshToken) =>
        set({ expireTimeRefreshToken }),
      setIsRefreshing: (isRefreshing: boolean) => set({ isRefreshing }),
      setLogout: () =>
        set({
          token: undefined,
          expireTime: undefined,
          refreshToken: undefined,
          expireTimeRefreshToken: undefined,
          slug: undefined,
          isRefreshing: false,
        }),
    }),
    {
      name: 'auth-storage',
      // Không lưu isRefreshing xuống localStorage
      partialize: ({ isRefreshing: _isRefreshing, ...rest }) => {
        void _isRefreshing
        return rest
      },
      // Luôn bắt đầu với isRefreshing = false khi hydrate
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<IAuthStore>),
        isRefreshing: false,
      }),
    },
  ),
)
