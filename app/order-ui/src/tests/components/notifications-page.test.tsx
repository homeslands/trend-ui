import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import NotificationsPage from '@/app/client/profile/components/notifications-page'
import { updateNotificationStatus } from '@/api'
import { useNotificationStore } from '@/stores'
import { NOTIFICATION_TYPE, NotificationMessageCode } from '@/constants'

// object ổn định như React Query (đổi mỗi render sẽ hydrate lại liên tục)
const { navigate, query, setItems } = vi.hoisted(() => {
  const query = { current: { data: { pages: [{ result: { items: [] as unknown[] } }] }, isLoading: false } }
  return {
    navigate: vi.fn(),
    query,
    setItems: (list: unknown[]) => {
      query.current = { data: { pages: [{ result: { items: list } }] }, isLoading: false }
    },
  }
})

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'vi' } }),
}))
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}))
vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  updateNotificationStatus: vi.fn(),
}))
vi.mock('@/hooks/use-notification', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/use-notification')>()),
  useNotification: () => query.current,
}))
vi.mock('@/hooks/use-media-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/use-media-query')>()),
  useMediaQuery: () => true,
}))
vi.mock('@/stores', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores')>()),
  useUserStore: () => ({ userInfo: { slug: 'u1' } }),
}))

const n = (slug: string, over: Record<string, unknown> = {}) => ({
  slug, message: NotificationMessageCode.ORDER_PAID, type: NOTIFICATION_TYPE.ORDER, isRead: false,
  metadata: { order: 'o1' }, createdAt: new Date().toISOString(), senderId: 's', receiverId: 'u1', ...over,
})

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <MemoryRouter>
        <NotificationsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )

const unreadDots = () => document.querySelectorAll('[data-unread="true"]')

describe('NotificationsPage', () => {
  beforeEach(() => {
    useNotificationStore.setState({ notifications: [] })
    navigate.mockReset()
    vi.mocked(updateNotificationStatus).mockReset()
    vi.mocked(updateNotificationStatus).mockResolvedValue({} as never)
  })

  it('lists notifications with unread marked, without printer failures', () => {
    setItems([
      n('a'),
      n('b', { isRead: true }),
      n('p', { message: NotificationMessageCode.ORDER_BILL_FAILED_PRINTING }),
    ])
    renderPage()
    expect(screen.getAllByRole('button', { name: /notificationTitle/ })).toHaveLength(2)
    expect(unreadDots()).toHaveLength(1)
  })

  it('clicking marks it read and opens the order', async () => {
    setItems([n('a')])
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /notificationTitle/ }))
    expect(navigate).toHaveBeenCalledWith('/profile/history/o1')
    await waitFor(() => expect(updateNotificationStatus).toHaveBeenCalledWith('a'))
    expect(unreadDots()).toHaveLength(0)
  })

  it('mark-read API failure still opens the order', async () => {
    vi.mocked(updateNotificationStatus).mockRejectedValue(new Error('x'))
    setItems([n('a')])
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /notificationTitle/ }))
    expect(navigate).toHaveBeenCalledWith('/profile/history/o1')
    expect(unreadDots()).toHaveLength(0)
    await waitFor(() => expect(updateNotificationStatus).toHaveBeenCalled())
  })

  it('mark all read calls the API for each unread one', async () => {
    setItems([n('a'), n('b'), n('c', { isRead: true })])
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'profile.account.notifications.markAllRead' }))
    await waitFor(() => expect(unreadDots()).toHaveLength(0))
    expect(vi.mocked(updateNotificationStatus).mock.calls.map((c) => c[0]).sort()).toEqual(['a', 'b'])
  })

  it('a notification read here stays read when the page is opened again with older cached data', () => {
    setItems([n('a')])
    const first = renderPage()
    fireEvent.click(screen.getByRole('button', { name: /notificationTitle/ }))
    expect(unreadDots()).toHaveLength(0)
    first.unmount()
    // quay lại trang: cache thông báo vẫn là bản cũ (isRead: false)
    setItems([n('a')])
    renderPage()
    expect(unreadDots()).toHaveLength(0)
  })

  it('empty state', () => {
    setItems([])
    renderPage()
    expect(screen.getByText('profile.account.notifications.empty')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'profile.account.notifications.markAllRead' })).toBeDisabled()
  })
})
