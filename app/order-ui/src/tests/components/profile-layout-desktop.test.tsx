import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import ProfileLayout from '@/app/client/profile/layout'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'vi' } }),
}))
vi.mock('react-helmet', () => ({ Helmet: () => null }))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useMediaQuery: () => true, // desktop
  useIsMobile: () => false,
  useUploadProfilePicture: () => ({ mutate: vi.fn() }),
  useAccountWallet: () => ({ coin: 0, points: 0, giftCards: 0 }),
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
}))

const renderAt = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })}>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/profile" element={<ProfileLayout />}>
          <Route index element={<p>overview page</p>} />
          {['info', 'history', 'notifications', 'loyalty-point', 'coin', 'gift-card'].map((p) => (
            <Route key={p} path={p} element={<p>{p} page</p>} />
          ))}
        </Route>
      </Routes>
    </MemoryRouter>
    </QueryClientProvider>,
  )

const nav = () => screen.getByRole('navigation', { name: 'profile.account.title' })

describe('ProfileLayout — desktop', () => {
  it('desktop shows the side menu with all six sections and logout', () => {
    renderAt('/profile/coin')
    const links = within(nav()).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/profile/info',
      '/profile/history',
      '/profile/notifications',
      '/profile/loyalty-point',
      '/profile/coin',
      '/profile/gift-card',
    ])
    expect(within(nav()).getByRole('button', { name: 'logout' })).toBeInTheDocument()
    // đăng xuất tô màu cảnh báo, khác các mục menu
    expect(within(nav()).getByRole('button', { name: 'logout' }).parentElement).toHaveClass('text-destructive')
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('does not add a second <main> (the app layout already has one)', () => {
    renderAt('/profile/coin')
    expect(document.querySelectorAll('main')).toHaveLength(0)
  })

  it('the current section is marked', () => {
    renderAt('/profile/coin')
    expect(within(nav()).getByRole('link', { name: /profile\.account\.menu\.coin/ })).toHaveAttribute('aria-current', 'page')
    // badge số chưa đọc trên mục Thông báo
    expect(within(nav()).getByRole('link', { name: /profile\.account\.menu\.notifications/ })).toHaveTextContent('2')
  })

  it('on /profile the personal info entry is the current one', () => {
    renderAt('/profile')
    expect(within(nav()).getByRole('link', { name: /profile\.account\.menu\.info/ })).toHaveAttribute('aria-current', 'page')
  })

  it('old links still open their page', () => {
    renderAt('/profile/history')
    expect(screen.getByText('history page')).toBeInTheDocument()
  })
})
