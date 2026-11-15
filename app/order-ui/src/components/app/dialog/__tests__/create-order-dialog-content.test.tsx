import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useCreateOrder: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateOrderWithoutLogin: () => ({ mutate: vi.fn(), isPending: false }),
}))

import { Role } from '@/constants'
import { useOrderFlowStore, useUserStore } from '@/stores'
import { IOrderItem, IProductVariant, ITable, IUserInfo } from '@/types'
import CreateOrderDialog from '../create-order-dialog'

const variant = { slug: 'v1', price: 5000, size: { slug: 's1', name: 'tiêu chuẩn' } } as IProductVariant

function loginAs(role: Role) {
  useUserStore.setState({
    userInfo: {
      slug: 'u-login',
      firstName: 'Phan',
      lastName: 'Thắng',
      phonenumber: '03894159255',
      role: { name: role },
      branch: { slug: 'b1' },
    } as unknown as IUserInfo,
  })
}

function seed({ ownerRole = Role.STAFF, note = 'ít đường', description = '' } = {}) {
  const store = useOrderFlowStore.getState()
  store.initializeOrdering()
  store.addOrderingItem({
    id: 'a',
    slug: 'a',
    image: '',
    name: 'Cà phê sữa',
    quantity: 2,
    size: 'tiêu chuẩn',
    allVariants: [variant],
    variant,
    originalPrice: 5000,
    description: '',
    isLimit: false,
    isGift: false,
    note,
  } as IOrderItem)
  store.setOrderingTable({ slug: 't9', name: '9' } as ITable)
  if (description) store.setOrderingDescription(description)
  useOrderFlowStore.setState((state) => ({
    orderingData: {
      ...state.orderingData!,
      ...(ownerRole === Role.CUSTOMER
        ? { owner: 'c1', ownerFullName: 'Anh Nguyen', ownerPhoneNumber: '0384940000', ownerRole: Role.CUSTOMER }
        : {}),
    },
  }))
}

async function openDialog() {
  render(
    <MemoryRouter>
      <CreateOrderDialog totalAmount={10000} deliveryFee={0} />
    </MemoryRouter>,
  )
  await userEvent.click(screen.getByRole('button', { name: /order\.create/ }))
  return screen.findByRole('dialog')
}

describe('CreateOrderDialog — nội dung xác nhận', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearOrderingData()
    loginAs(Role.STAFF)
  })

  it('gộp loại đơn + bàn thành một dòng', async () => {
    seed()
    await openDialog()
    expect(screen.getByText('menu.dineIn · menu.tableLabel')).toBeInTheDocument()
  })

  it('hiện ghi chú món (trước đây bị bỏ qua) và ghi chú đơn', async () => {
    seed({ description: 'Mang ra cùng lúc' })
    await openDialog()

    expect(screen.getByText('ít đường')).toBeInTheDocument()
    expect(screen.getByText('Mang ra cùng lúc')).toBeInTheDocument()
  })

  it('số lượng đứng trước tên món, size chữ thường', async () => {
    seed()
    await openDialog()

    expect(screen.getByText('2 ×')).toBeInTheDocument()
    expect(screen.getByText('Tiêu chuẩn')).toBeInTheDocument()
    expect(screen.queryByText(/TIÊU CHUẨN/)).not.toBeInTheDocument()
  })

  it('không có voucher / giảm giá: không hiện dòng voucher "-0 đ" và dòng tạm tính', async () => {
    seed()
    await openDialog()

    expect(screen.queryByText(/order\.voucher/)).not.toBeInTheDocument()
    expect(screen.queryByText(/order\.tempTotal/)).not.toBeInTheDocument()
    expect(screen.getByText('order.grandTotalPayment')).toBeInTheDocument()
  })

  it('nhân viên đặt đơn, chủ đơn là tài khoản nhân viên mặc định: ghi "Khách lẻ", không hiện tên nhân viên', async () => {
    seed({ ownerRole: Role.STAFF })
    await openDialog()

    expect(screen.getByText('order.walkInCustomer')).toBeInTheDocument()
    expect(screen.queryByText(/Phan Thắng/)).not.toBeInTheDocument()
  })

  it('chủ đơn là khách hàng: tên + SĐT tách nhóm', async () => {
    seed({ ownerRole: Role.CUSTOMER })
    await openDialog()

    expect(screen.getByText('Anh Nguyen')).toBeInTheDocument()
    expect(screen.getByText('0384 940 000')).toBeInTheDocument()
  })
})
