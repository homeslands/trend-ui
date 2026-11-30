import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

// Các phần gọi API / mở dialog nặng: thay bằng bản giả, chỉ kiểm tra cách giỏ sửa đơn ghép chúng
vi.mock('@/components/app/sheet', () => ({
  StaffVoucherListSheetInUpdateOrderWithLocalStorage: () => <div data-testid="voucher-sheet" />,
}))
vi.mock('@/components/app/dialog', () => ({
  StaffConfirmUpdateOrderDialog: ({ disabled }: { disabled?: boolean }) => (
    <button type="button" disabled={disabled}>confirm-update</button>
  ),
  DeleteLastOrderItemDialog: () => <button type="button">delete-last-item</button>,
}))
vi.mock('@/components/app/select', () => ({
  OrderTypeInUpdateOrderSelect: () => <div data-testid="order-type" />,
  PickupTimeSelectInUpdateOrder: () => <div data-testid="pickup-time" />,
}))
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useIsMobile: () => false,
}))

import { useOrderFlowStore } from '@/stores'
import { IOrder, IOrderItem, IOrderToUpdate, IProductVariant, OrderStatus, OrderTypeEnum } from '@/types'
import UpdateOrderContent from '../update-order-content'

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

function seedDraft({ itemCount = 2, table = '' }: { itemCount?: number; table?: string } = {}) {
  const orderItems = [makeItem('a', 'Cà phê sữa'), makeItem('b', 'Sinh tố dâu')].slice(0, itemCount)
  useOrderFlowStore.setState({
    updatingData: {
      originalOrder: { slug: 'order-1', status: OrderStatus.PENDING } as unknown as IOrder,
      updateDraft: {
        slug: 'order-1',
        type: OrderTypeEnum.AT_TABLE,
        table,
        tableName: table,
        description: '',
        orderItems,
      } as unknown as IOrderToUpdate,
      hasChanges: false,
    },
  })
}

const draftItems = () => useOrderFlowStore.getState().updatingData?.updateDraft.orderItems ?? []

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.search}</div>
}

function renderContent(table = '') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/system/update-order/order-1?tab=menu']}>
        <UpdateOrderContent orderType={OrderTypeEnum.AT_TABLE} table={table} />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('UpdateOrderContent', () => {
  beforeEach(() => {
    useOrderFlowStore.setState({ updatingData: null })
  })

  it('chưa chọn bàn: báo ngay dưới loại đơn, nút cuối giỏ đưa sang tab chọn bàn', async () => {
    seedDraft()
    renderContent()

    expect(screen.getByText('menu.noSelectedTable')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'confirm-update' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'menu.selectTableToUpdateOrder' }))
    expect(screen.getByTestId('location')).toHaveTextContent('tab=table')
  })

  it('đã chọn bàn: hiện bàn và nút cập nhật đơn', () => {
    seedDraft({ table: '7' })
    renderContent('7')

    expect(screen.getByText('menu.tableLabel')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'confirm-update' })).toBeEnabled()
  })

  it('đổi số lượng và ghi chú món: ghi vào bản nháp sửa đơn', async () => {
    seedDraft({ table: '7' })
    renderContent('7')

    const [increase] = screen.getAllByRole('button', { name: 'menu.increaseQuantity' })
    await userEvent.click(increase)
    expect(draftItems()[0].quantity).toBe(2)

    const [addNote] = screen.getAllByRole('button', { name: 'menu.addItemNote' })
    await userEvent.click(addNote)
    await userEvent.type(screen.getByRole('textbox', { name: 'menu.note' }), 'Ít đá{Enter}')
    expect(draftItems()[0].note).toBe('Ít đá')
  })

  it('ghi chú đơn: ghi vào bản nháp sửa đơn', async () => {
    seedDraft({ table: '7' })
    renderContent('7')

    await userEvent.click(screen.getByRole('button', { name: 'menu.orderNoteRow' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'menu.orderNoteRow' }), 'Giao trước 9h{Enter}')
    expect(useOrderFlowStore.getState().updatingData?.updateDraft.description).toBe('Giao trước 9h')
  })

  it('món cuối của đơn: nút xoá chuyển sang hộp thoại huỷ đơn', () => {
    seedDraft({ itemCount: 1, table: '7' })
    renderContent('7')

    expect(screen.getByRole('button', { name: 'delete-last-item' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'menu.removeItem' })).not.toBeInTheDocument()
  })
})
