import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

// Các phần gọi API / mở dialog nặng: thay bằng bản giả, chỉ kiểm tra cách giỏ ghép chúng
vi.mock('@/components/app/sheet', () => ({
  StaffVoucherListSheet: () => <div data-testid="voucher-sheet" />,
}))
vi.mock('@/components/app/dialog', () => ({
  CreateOrderDialog: ({ disabled }: { disabled?: boolean }) => (
    <button type="button" disabled={disabled}>create-order</button>
  ),
  CreateCustomerDialog: () => <button type="button">create-customer</button>,
  ScanRFIDCustomerDialog: () => null,
}))
vi.mock('@/hooks/use-feature-lock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/use-feature-lock')>()),
  useGetSystemFeatureFlagsByGroup: () => ({ data: { result: [] } }),
}))
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useUsers: () => ({ data: undefined, isFetching: false }),
  useValidateVoucher: () => ({ mutate: vi.fn() }),
}))

import { Role } from '@/constants'
import { useOrderFlowStore, useUserStore } from '@/stores'
import { IOrderItem, IProductVariant, ITable, IUserInfo } from '@/types'
import { CartContent } from '../cart-content'

const variant = { slug: 'v1', price: 5000, size: { slug: 's1', name: 'tiêu chuẩn' } } as IProductVariant

function seedCart({ withTable }: { withTable: boolean }) {
  // Nhân viên đang đăng nhập — giỏ mới mặc định gán làm chủ đơn
  useUserStore.setState({
    userInfo: {
      slug: 'staff-1',
      firstName: 'Phan',
      lastName: 'Thắng',
      phonenumber: '03894159255',
      role: { name: Role.STAFF },
      branch: { slug: 'b1' },
    } as unknown as IUserInfo,
  })
  const store = useOrderFlowStore.getState()
  store.initializeOrdering()
  for (const [id, name] of [['a', 'Cà phê sữa'], ['b', 'Sinh tố dâu']]) {
    store.addOrderingItem({
      id,
      slug: id,
      image: '',
      name,
      quantity: 1,
      size: 'tiêu chuẩn',
      allVariants: [variant],
      variant,
      originalPrice: 5000,
      description: '',
      isLimit: false,
      isGift: false,
      note: '',
    } as IOrderItem)
  }
  if (withTable) store.setOrderingTable({ slug: 't7', name: '7' } as ITable)
}

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.search}</div>
}

function renderCart() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/system/menu?tab=menu']}>
        <CartContent />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('CartContent', () => {
  beforeEach(() => {
    useOrderFlowStore.getState().clearOrderingData()
  })

  it('chưa chọn bàn: báo ngay dưới loại đơn, nút cuối giỏ đưa sang tab chọn bàn', async () => {
    seedCart({ withTable: false })
    renderCart()

    expect(screen.getByText('menu.noSelectedTable')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'create-order' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'menu.selectTableToCreateOrder' }))
    expect(screen.getByTestId('location')).toHaveTextContent('tab=table')
  })

  it('đã chọn bàn: hiện bàn kèm "Đổi bàn" và nút tạo đơn', () => {
    seedCart({ withTable: true })
    renderCart()

    expect(screen.getByText('menu.tableLabel')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'menu.changeTable' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'create-order' })).toBeEnabled()
  })

  it('chủ đơn là nhân viên mặc định: không hiện như khách, có link tạo tài khoản khách', () => {
    seedCart({ withTable: true })
    renderCart()

    expect(screen.queryByText('Phan Thắng')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'create-customer' })).toBeInTheDocument()
  })

  it('loại đơn bấm một lần: chuyển sang Mang đi', async () => {
    seedCart({ withTable: true })
    renderCart()

    await userEvent.click(screen.getByRole('radio', { name: 'menu.takeAway' }))
    expect(useOrderFlowStore.getState().orderingData?.type).toBe('take-out')
  })

  it('món vừa thêm từ menu được đánh dấu (nháy nền); món có sẵn lúc mở giỏ thì không', () => {
    seedCart({ withTable: true })
    renderCart()

    expect(document.querySelectorAll('[data-recently-added="true"]')).toHaveLength(0)

    act(() => {
      useOrderFlowStore.getState().addOrderingItem({
        id: 'c',
        slug: 'c',
        image: '',
        name: 'Bạc xỉu',
        quantity: 1,
        size: 'tiêu chuẩn',
        allVariants: [variant],
        variant,
        originalPrice: 5000,
        description: '',
        isLimit: false,
        isGift: false,
        note: '',
      } as IOrderItem)
    })

    const highlighted = document.querySelectorAll('[data-recently-added="true"]')
    expect(highlighted).toHaveLength(1)
    expect(highlighted[0]).toHaveTextContent('Bạc xỉu')
  })

  it('nháy tắt sau ~1,2 giây, kể cả khi đổi số lượng ngay sau khi thêm', () => {
    vi.useFakeTimers()
    try {
      seedCart({ withTable: true })
      renderCart()

      act(() => {
        useOrderFlowStore.getState().addOrderingItem({
          id: 'c', slug: 'c', image: '', name: 'Bạc xỉu', quantity: 1, size: 'tiêu chuẩn',
          allVariants: [variant], variant, originalPrice: 5000, description: '',
          isLimit: false, isGift: false, note: '',
        } as IOrderItem)
      })
      const newId = useOrderFlowStore.getState().orderingData!.orderItems[2].id
      act(() => {
        vi.advanceTimersByTime(300)
        useOrderFlowStore.getState().updateOrderingItemQuantity(newId, 2)
      })
      expect(document.querySelectorAll('[data-recently-added="true"]')).toHaveLength(1)

      act(() => {
        vi.advanceTimersByTime(1000)
      })
      expect(document.querySelectorAll('[data-recently-added="true"]')).toHaveLength(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('mỗi món là một thẻ riêng (viền + bo góc)', () => {
    seedCart({ withTable: true })
    renderCart()

    const row = screen.getByText('Cà phê sữa').closest('[data-cart-item]')
    expect(row).toHaveClass('rounded-lg', 'border')
  })

  it('"Xóa tất cả" (có xác nhận) chỉ bỏ món, giữ bàn', async () => {
    seedCart({ withTable: true })
    renderCart()

    await userEvent.click(screen.getByRole('button', { name: 'order.deleteAll' }))
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'order.deleteAll' }))

    const data = useOrderFlowStore.getState().orderingData
    expect(data?.orderItems).toHaveLength(0)
    expect(data?.table).toBe('t7')
  })
})
