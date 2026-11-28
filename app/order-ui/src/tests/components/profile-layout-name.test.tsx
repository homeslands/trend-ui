import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import ProfileLayout from '@/app/client/profile/layout'
import { showToast } from '@/utils'
import { getProfile } from '@/api'

const { userState } = vi.hoisted(() => ({
  userState: {
    userInfo: { slug: 'u1', firstName: null, lastName: null, phonenumber: '0901234567' } as Record<string, unknown>,
  },
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { ns?: string }) => (opts?.ns ? `${opts.ns}:${key}` : key),
    i18n: { language: 'vi' },
  }),
}))

vi.mock('react-helmet', () => ({ Helmet: () => null }))

vi.mock('@/hooks', () => ({
  DESKTOP_ACCOUNT_QUERY: '(min-width: 1024px)',
  useMediaQuery: () => true, // thẻ hồ sơ nằm ở cột trái desktop
  useIsMobile: () => false,
  // tải ảnh thành công ngay
  useUploadProfilePicture: () => ({
    mutate: (_: File, o?: { onSuccess?: (d: unknown) => void }) => o?.onSuccess?.({ result: {} }),
  }),
  useAccountWallet: () => ({ coin: 0, points: 0, giftCards: 0 }),
  useCustomerNotifications: () => ({ notifications: [], unreadCount: 2, isLoading: false, markRead: vi.fn(), markAllRead: vi.fn() }),
  useHideBalance: () => [false, vi.fn()],
}))

vi.mock('@/components/app/dialog', () => ({ LogoutDialog: () => null }))

vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  showToast: vi.fn(),
}))

// Bước 9.7 (6.14): tải ảnh xong thì đọc lại hồ sơ của trend
vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  getProfile: vi.fn(() => Promise.resolve({ result: {} })),
}))
vi.mock('@/stores', () => ({
  useUserStore: () => ({ userInfo: userState.userInfo, setUserInfo: vi.fn() }),
}))

const renderLayout = () =>
  render(
    <MemoryRouter initialEntries={['/profile/info']}>
      <ProfileLayout />
    </MemoryRouter>,
  )

describe('ProfileLayout name line', () => {
  it('shows the phone number as the main line when the customer has no name (never "undefined"/"null")', () => {
    userState.userInfo = { slug: 'u1', firstName: null, lastName: undefined, phonenumber: '0901234567' }
    renderLayout()
    expect(screen.getAllByText('0901234567')).toHaveLength(1)
    expect(document.body.textContent).not.toMatch(/undefined|null/)
  })

  it('shows the full name and the phone below it', () => {
    userState.userInfo = { slug: 'u1', firstName: 'Minh Anh', lastName: 'Nguyễn', phonenumber: '0901234567' }
    renderLayout()
    expect(screen.getByText('Minh Anh Nguyễn')).toBeInTheDocument()
    expect(screen.getByText('0901234567')).toBeInTheDocument()
  })

  it('avatar upload success toasts from the toast namespace', () => {
    userState.userInfo = { slug: 'u1', firstName: 'Minh', lastName: 'Anh', phonenumber: '0901234567' }
    renderLayout()
    const input = document.getElementById('profile-picture-upload') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } })
    expect(showToast).toHaveBeenCalledWith('toast:toast.uploadProfilePictureSuccess')
    expect(getProfile).toHaveBeenCalled()
  })
})
