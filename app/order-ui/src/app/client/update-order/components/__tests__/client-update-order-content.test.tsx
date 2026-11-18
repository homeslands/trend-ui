import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

// Các phần gọi API / mở dialog nặng: thay bằng bản giả, chỉ kiểm tra cách khung sửa đơn ghép chúng
vi.mock('@/components/app/sheet', () => ({
  ClientVoucherListSheetInUpdateOrderWithLocalStorage: () => <div data-testid="voucher-sheet" />,
}))
vi.mock('@/components/app/dialog', () => ({
  ClientConfirmUpdateOrderDialog: ({ disabled }: { disabled?: boolean }) => (
    <button type="button" disabled={disabled}>confirm-update</button>
  ),
  RemoveOrderItemInUpdateOrderDialog: ({ orderItem }: { orderItem: { name: string } }) => (
    <button type="button">{`remove-${orderItem.name}`}</button>
  ),
}))
vi.mock('@/components/app/select', () => ({
  OrderTypeInUpdateOrderSelect: () => <div data-testid="order-type" />,
  PickupTimeSelectInUpdateOrder: () => <div data-testid="pickup-time" />,
  ClientTableSelectInUpdateOrder: () => <div data-testid="table-select" />,
}))
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useIsMobile: () => false,
}))

import { useOrderFlowStore } from '@/stores'
import { IOrder, IOrderItem, IOrderToUpdate, IProductVariant, OrderStatus, OrderTypeEnum } from '@/types'
import ClientUpdateOrderContent from '../client-update-order-content'

const variant = { slug: 'v1', price: 5000, size: { slug: 's1', name: 'tiêu chuẩn' } } as IProductVariant

const makeItem = (id: string, name: string) =>
  ({
    id,
    slug: id,
    productSlug: id,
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
  }) as unknown as IOrderItem

function seedDraft(draft: Partial<IOrderToUpdate> = {}) {
  useOrderFlowStore.setState({
    updatingData: {
      originalOrder: { slug: 'order-1', status: OrderStatus.PENDING } as unknown as IOrder,
      updateDraft: {
        slug: 'order-1',
        type: OrderTypeEnum.AT_TABLE,
        description: '',
        orderItems: [makeItem('a', 'Cà phê sữa'), makeItem('b', 'Sinh tố dâu')],
        ...draft,
      } as unknown as IOrderToUpdate,
      hasChanges: false,
    },
  })
}

const draftItems = () => useOrderFlowStore.getState().updatingData?.updateDraft.orderItems ?? []

function renderContent(orderType: OrderTypeEnum, table = '') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ClientUpdateOrderContent orderType={orderType} table={table} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ClientUpdateOrderContent', () => {
  beforeEach(() => {
    useOrderFlowStore.setState({ updatingData: null })
  })

  it('đơn tại bàn chưa chọn bàn: có ô chọn bàn, nút cập nhật bị khoá', () => {
    seedDraft()
    renderContent(OrderTypeEnum.AT_TABLE)

    expect(screen.getByTestId('table-select')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'confirm-update' })).toBeDisabled()
  })

  it('đơn giao hàng: hiện địa chỉ và SĐT nhận hàng', () => {
    seedDraft({
      type: OrderTypeEnum.DELIVERY,
      deliveryAddress: '12 Lê Lợi',
      deliveryPhone: '0901234567',
    })
    renderContent(OrderTypeEnum.DELIVERY)

    expect(screen.getByText('12 Lê Lợi · 0901234567')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'confirm-update' })).toBeEnabled()
  })

  it('đổi số lượng và ghi chú món: ghi vào bản nháp sửa đơn', async () => {
    seedDraft()
    renderContent(OrderTypeEnum.AT_TABLE, 't7')

    const [increase] = screen.getAllByRole('button', { name: 'menu.increaseQuantity' })
    await userEvent.click(increase)
    expect(draftItems()[0].quantity).toBe(2)

    const [addNote] = screen.getAllByRole('button', { name: 'menu.addItemNote' })
    await userEvent.click(addNote)
    await userEvent.type(screen.getByRole('textbox', { name: 'menu.note' }), 'Ít đá{Enter}')
    expect(draftItems()[0].note).toBe('Ít đá')
  })

  it('xoá món luôn đi qua hộp thoại xác nhận của màn sửa đơn', () => {
    seedDraft()
    renderContent(OrderTypeEnum.AT_TABLE, 't7')

    expect(screen.getByRole('button', { name: 'remove-Cà phê sữa' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'menu.removeItem' })).not.toBeInTheDocument()
  })
})
