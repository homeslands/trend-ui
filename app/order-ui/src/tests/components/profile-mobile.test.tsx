import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import ProfileLayout from '@/app/client/profile/layout'
import ProfileOverview from '@/app/client/profile/components/profile-overview'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && 'count' in opts ? `${key}(${opts.count})` : key,
    i18n: { language: 'vi' },
  }),
}))
vi.mock('react-helmet', () => ({ Helmet: () => null }))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useMediaQuery: () => false, // điện thoại / tablet
  useIsMobile: () => true,
  useUploadProfilePicture: () => ({ mutate: vi.fn() }),
  useAccountWallet: () => ({ coin: 120000, points: 340, giftCards: 1 }),
  useCustomerNotifications: () => ({ notifications: [], unreadCount: 2, isLoading: false, markRead: vi.fn(), markAllRead: vi.fn() }),
}))

vi.mock('@/stores', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores')>()),
  useUserStore: () => ({
    userInfo: { slug: 'u1', firstName: 'Minh', lastName: 'Anh', phonenumber: '0901234567' },
    setUserInfo: vi.fn(),
  }),
}))

vi.mock('@/components/app/dialog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/app/dialog')>()),
  LogoutDialog: () => <button type="button">logout</button>,
  UpdateCustomerProfileDialog: ({ trigger }: { trigger?: import('react').ReactNode }) => (
    <span data-testid="edit-dialog">{trigger}</span>
  ),
}))
vi.mock('@/components/app/button', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/app/button')>()),
  PointQrScanButton: () => <button type="button">qr</button>,
}))
vi.mock('@/components/app/tabscontent', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/app/tabscontent')>()),
  CustomerInfoTabsContent: () => <p>info content</p>,
}))

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/profile" element={<ProfileLayout />}>
          <Route index element={<ProfileOverview />} />
          <Route path="coin" element={<p>coin page</p>} />
          <Route path="loyalty-point" element={<p>points page</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )

describe('profile on small screens', () => {
  it('overview lists every section in its group, QR pay and logout', () => {
    renderAt('/profile')
    for (const g of ['account', 'shopping', 'wallet']) {
      expect(screen.getByText(`profile.account.groups.${g}`)).toBeInTheDocument()
      // mỗi nhóm menu có tên cho trình đọc màn hình
      expect(screen.getByRole('navigation', { name: `profile.account.groups.${g}` })).toBeInTheDocument()
    }
    for (const [label, href] of [
      ['info', '/profile/info'],
      ['history', '/profile/history'],
      ['notifications', '/profile/notifications'],
      ['loyaltyPoint', '/profile/loyalty-point'],
      ['coin', '/profile/coin'],
      ['giftCard', '/profile/gift-card'],
    ]) {
      const links = screen.getAllByRole('link', { name: new RegExp(`profile\\.account\\.menu\\.${label}`) })
      expect(links.some((a) => a.getAttribute('href') === href), label).toBe(true)
    }
    // số chưa đọc cạnh mục Thông báo
    expect(screen.getByText('profile.account.unreadCount(2)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'qr' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'logout' })).toBeInTheDocument()
    // đăng xuất tô màu cảnh báo, khác các mục menu
    expect(screen.getByRole('button', { name: 'logout' }).parentElement).toHaveClass('text-destructive')
    expect(screen.queryByText('info content')).not.toBeInTheDocument()
  })

  it('edit pencil on the overview opens the edit dialog', () => {
    renderAt('/profile')
    expect(screen.getByRole('button', { name: 'profile.account.edit' })).toBeInTheDocument()
    expect(screen.getByTestId('edit-dialog')).toBeInTheDocument()
  })

  it('sub page top bar links back to /profile, not history back', () => {
    renderAt('/profile/coin')
    expect(screen.getByRole('link', { name: /profile\.account\.title/ })).toHaveAttribute('href', '/profile')
    expect(screen.getByRole('heading', { name: 'profile.account.menu.coin' })).toBeInTheDocument()
    expect(screen.getByText('coin page')).toBeInTheDocument()
    // thẻ hồ sơ / ví không lặp lại trên trang con
    expect(screen.queryByText('0901234567')).not.toBeInTheDocument()
  })

  it('overview top bar has the bell to notifications', () => {
    renderAt('/profile')
    expect(screen.getByRole('heading', { name: 'profile.account.title' })).toBeInTheDocument()
    expect(
      screen.getAllByRole('link', { name: /profile\.account\.menu\.notifications/ }).some(
        (a) => a.getAttribute('href') === '/profile/notifications',
      ),
    ).toBe(true)
  })

  it('top bar is static from md up (no overlap with the desktop header on tablets)', () => {
    renderAt('/profile/coin')
    expect(screen.getByTestId('account-top-bar').className).toContain('md:static')
  })

  it('sub page title sits in its own grid column and truncates (no overlap with the back link)', () => {
    renderAt('/profile/loyalty-point')
    const bar = screen.getByTestId('account-top-bar')
    expect(bar.className).toContain('grid-cols-[1fr_auto_1fr]')
    const title = screen.getByRole('heading', { name: 'profile.account.menu.loyaltyPoint' })
    expect(title.className).toContain('truncate')
    expect(title.className).not.toContain('absolute')
  })

  it('menu numbers use plural-aware unit text ("1 coin", not "1 coins")', () => {
    renderAt('/profile')
    expect(screen.getByText('profile.account.wallet.coinCount(120000)')).toBeInTheDocument()
    expect(screen.getByText('profile.account.wallet.pointCount(340)')).toBeInTheDocument()
  })

  it('hiding the balance in the wallet also masks the menu numbers', () => {
    renderAt('/profile')
    expect(screen.getAllByText(/340/).length).toBeGreaterThanOrEqual(2)
    fireEvent.click(screen.getByRole('button', { name: 'profile.account.wallet.hide' }))
    expect(screen.queryByText(/340/)).not.toBeInTheDocument()
  })
})
