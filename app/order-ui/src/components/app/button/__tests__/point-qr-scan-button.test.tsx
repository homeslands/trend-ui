import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

import { Role } from '@/constants'
import { useAuthStore, useUserStore } from '@/stores'
import { IUserInfo } from '@/types'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

const scanner = vi.hoisted(() => ({ onScanned: undefined as undefined | ((raw: string) => unknown) }))

// Giữ PointQrScannerDialog thật (nơi kiểm tra/điều hướng QR), chỉ thay camera bên dưới.
vi.mock('@/components/app/dialog/voucher-qr-scanner-dialog', () => ({
  default: ({ isOpen, onScanned }: { isOpen: boolean; onScanned: (raw: string) => unknown }) => {
    scanner.onScanned = onScanned
    return isOpen ? <div data-testid="scanner" /> : null
  },
}))

vi.mock('@/components/app/dialog', async () => ({
  PointQrScannerDialog: (await import('@/components/app/dialog/point-qr-scanner-dialog')).default,
}))

const { default: PointQrScanButton } = await import('../point-qr-scan-button')

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname + location.search}</div>
}

function renderButton() {
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<PointQrScanButton />} />
        <Route path="/point-qr-pay" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  )
}

const VALID = '00020101021238830011ORDER.POINT0164abc&x=1'

describe('PointQrScanButton', () => {
  beforeEach(() => {
    scanner.onScanned = undefined
    useAuthStore.setState({ isAuthenticated: () => true } as never)
    useUserStore.setState({ userInfo: { role: { name: Role.CUSTOMER } } as unknown as IUserInfo })
  })

  it('không hiện với tài khoản không phải khách hàng', () => {
    useUserStore.setState({ userInfo: { role: { name: Role.STAFF } } as unknown as IUserInfo })
    renderButton()
    expect(screen.queryByRole('button', { name: 'pointQrPay.scanButton' })).not.toBeInTheDocument()
  })

  it('không hiện khi chưa đăng nhập', () => {
    useAuthStore.setState({ isAuthenticated: () => false } as never)
    renderButton()
    expect(screen.queryByRole('button', { name: 'pointQrPay.scanButton' })).not.toBeInTheDocument()
  })

  it('chuỗi không phải QR xu → trả ScanRejection, không điều hướng', async () => {
    renderButton()
    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.scanButton' }))

    const outcome = scanner.onScanned!('https://example.com')

    expect(outcome).toEqual(expect.objectContaining({ message: 'pointQrPay.notPointQr', permanent: false }))
    expect(screen.getByTestId('scanner')).toBeInTheDocument()
  })

  it('QR xu hợp lệ → điều hướng tới /point-qr-pay với qrData đã encode', async () => {
    renderButton()
    await userEvent.click(screen.getByRole('button', { name: 'pointQrPay.scanButton' }))

    scanner.onScanned!(VALID)

    expect(await screen.findByTestId('location')).toHaveTextContent(
      `/point-qr-pay?qrData=${encodeURIComponent(VALID)}`,
    )
  })
})
