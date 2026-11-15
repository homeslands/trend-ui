import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

// Không gọi API thật: chỉ kiểm tra phần hiển thị khách đã chọn
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useUsers: () => ({ data: undefined, isFetching: false }),
  useValidateVoucher: () => ({ mutate: vi.fn() }),
}))

vi.mock('@/components/app/dialog', () => ({
  ScanRFIDCustomerDialog: () => null,
}))

import { Role } from '@/constants'
import { useOrderFlowStore } from '@/stores'
import CustomerSearchInput from '../customer-search-input'

function setOwner(owner: { ownerFullName: string; ownerPhoneNumber: string; ownerRole: string }) {
  const store = useOrderFlowStore.getState()
  store.initializeOrdering()
  useOrderFlowStore.setState((state) => ({
    orderingData: { ...state.orderingData!, ...owner },
  }))
}

describe('CustomerSearchInput (compact)', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearOrderingData()
  })

  it('chủ đơn là khách hàng: hiện hàng khách gọn, SĐT tách nhóm, ô tìm ghi "Đổi khách"', () => {
    setOwner({ ownerFullName: 'Anh Nguyen', ownerPhoneNumber: '0384940010', ownerRole: Role.CUSTOMER })
    render(<MemoryRouter><CustomerSearchInput compact /></MemoryRouter>)

    expect(screen.getByText('Anh Nguyen')).toBeInTheDocument()
    expect(screen.getByText('0384 940 010')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('menu.changeCustomerPlaceholder')).toBeInTheDocument()
  })

  it('chủ đơn là nhân viên (mặc định khi chưa chọn khách): coi như chưa có khách', () => {
    setOwner({ ownerFullName: 'Phan Thắng', ownerPhoneNumber: '03894159255', ownerRole: Role.STAFF })
    render(<MemoryRouter><CustomerSearchInput compact /></MemoryRouter>)

    expect(screen.queryByText('Phan Thắng')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('order.enterPhoneNumber')).toBeInTheDocument()
  })

  it('không compact: giữ hành vi cũ (hiện chủ đơn bất kể role)', () => {
    setOwner({ ownerFullName: 'Phan Thắng', ownerPhoneNumber: '03894159255', ownerRole: Role.STAFF })
    render(<MemoryRouter><CustomerSearchInput /></MemoryRouter>)

    expect(screen.getByText('Phan Thắng')).toBeInTheDocument()
  })
})
