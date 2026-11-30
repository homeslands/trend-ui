import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ReactNode } from 'react'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
// Bảng voucher thật rất nặng (gọi API); ở đây chỉ cần kiểm nút mở mà dòng voucher truyền vào
vi.mock('@/components/app/sheet', () => ({
  VoucherListSheet: ({ trigger }: { trigger?: ReactNode }) => <>{trigger}</>,
}))

import { useOrderFlowStore } from '@/stores'
import { IVoucher } from '@/types'
import CartVoucherRow from '../cart-voucher-row'

describe('CartVoucherRow', () => {
  beforeEach(() => {
    useOrderFlowStore.setState({ isHydrated: true, orderingData: null })
    useOrderFlowStore.getState().initializeOrdering()
  })

  it('chưa áp mã: mời chọn mã', () => {
    render(<CartVoucherRow />)
    expect(screen.getByText('menu.voucherRowTitle')).toBeInTheDocument()
    expect(screen.getByText('menu.voucherRowHint')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /menu.voucherSelect/ })).toBeInTheDocument()
  })

  it('đã áp mã: hiện mã, tên voucher và nút đổi', () => {
    useOrderFlowStore.setState((state) => ({
      orderingData: state.orderingData
        ? { ...state.orderingData, voucher: { code: 'CHAOBAN', title: 'Giảm 10K' } as IVoucher }
        : state.orderingData,
    }))
    render(<CartVoucherRow />)
    expect(screen.getByText('CHAOBAN')).toBeInTheDocument()
    expect(screen.getByText('menu.voucherApplied · Giảm 10K')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /menu.voucherChange/ })).toBeInTheDocument()
  })
})
