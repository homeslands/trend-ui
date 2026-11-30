import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import moment from 'moment'
import { useAuthStore } from '@/stores/auth.store'
import { useUserStore } from '@/stores/user.store'
import { resetServerClock } from '@/utils/server-clock'
import ProtectedElement from '../protected-element'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}))
// Bản tách: quyền đọc từ GET {trend}/auth/scope (usePermissionsStatus), không từ
// userInfo.role. Giống bản mono ở đây: không có quyền nào, đã lấy xong.
vi.mock('@/hooks/use-permissions', () => ({
  usePermissionsStatus: () => ({ permissions: [], isLoading: false }),
  usePermissions: () => [],
  useHasPermission: () => false,
}))

const BE_FORMAT = 'ddd MMM DD YYYY HH:mm:ss [GMT]ZZ'

describe('ProtectedElement', () => {
  beforeEach(() => {
    localStorage.clear()
    resetServerClock()
    useUserStore.setState({
      userInfo: { role: { name: 'STAFF' } },
    } as never)
    useAuthStore.setState({
      token: 'not-a-jwt',
      refreshToken: 'r',
      expireTime: moment().subtract(1, 'minute').locale('en').format(BE_FORMAT), // access hết hạn
      expireTimeRefreshToken: moment().add(7, 'days').locale('en').format(BE_FORMAT), // refresh còn hạn
      isRefreshing: true,
    })
  })

  it('đang gia hạn token: trang vẫn hiển thị, không điều hướng', () => {
    render(
      <MemoryRouter initialEntries={['/system/order']}>
        <ProtectedElement element={<input aria-label="ô đang nhập" />} />
      </MemoryRouter>,
    )
    expect(screen.getByLabelText('ô đang nhập')).toBeInTheDocument()
  })
})
