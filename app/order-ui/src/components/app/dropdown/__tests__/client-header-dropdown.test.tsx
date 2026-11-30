import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { Role } from '@/constants'
import { useAuthStore, useUserStore } from '@/stores'
import { IUserInfo } from '@/types'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/hooks', () => ({ useIsMobile: () => false }))

vi.mock('@/components/app/avatar', () => ({ ProfileAvatar: () => <span>avatar</span> }))

vi.mock('@/components/app/dialog', () => ({
  LogoutDialog: () => null,
  UseGiftCardDialog: () => null,
  PointQrScannerDialog: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="point-qr-scanner" /> : null,
}))

const { default: ClientHeaderDropdown } = await import('../client-header-dropdown')

function renderDropdown() {
  render(
    <MemoryRouter>
      <ClientHeaderDropdown />
    </MemoryRouter>,
  )
}

async function openMenu() {
  await userEvent.click(screen.getByRole('button', { name: 'avatar' }))
}

describe('ClientHeaderDropdown — quét QR trả xu', () => {
  beforeEach(() => {
    useAuthStore.setState({ isAuthenticated: () => true } as never)
    useUserStore.setState({ userInfo: { role: { name: Role.CUSTOMER } } as unknown as IUserInfo })
  })

  it('khách hàng thấy mục quét QR ngay dưới "Đơn hàng của tôi"', async () => {
    renderDropdown()
    await openMenu()

    const items = screen.getAllByRole('menuitem').map((item) => item.textContent)
    const myOrdersIndex = items.indexOf('header.myOrders')
    expect(myOrdersIndex).toBeGreaterThanOrEqual(0)
    expect(items[myOrdersIndex + 1]).toBe('pointQrPay.scanMenuItem')
  })

  it('chọn mục quét → đóng menu và mở camera quét', async () => {
    renderDropdown()
    await openMenu()

    await userEvent.click(screen.getByRole('menuitem', { name: 'pointQrPay.scanMenuItem' }))

    expect(screen.getByTestId('point-qr-scanner')).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'header.myOrders' })).not.toBeInTheDocument()
  })

  it('tài khoản không phải khách hàng → không có mục quét', async () => {
    useUserStore.setState({ userInfo: { role: { name: Role.STAFF } } as unknown as IUserInfo })
    renderDropdown()
    await openMenu()

    expect(screen.getByRole('menuitem', { name: 'header.myOrders' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'pointQrPay.scanMenuItem' })).not.toBeInTheDocument()
  })
})
