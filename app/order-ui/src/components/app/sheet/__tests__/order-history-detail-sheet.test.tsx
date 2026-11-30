import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { paymentStatus, PaymentMethod, PrinterJobStatus, Role } from '@/constants'
import { useUserStore } from '@/stores'
import { IOrder, IUserInfo, OrderStatus, OrderTypeEnum } from '@/types'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

const api = vi.hoisted(() => ({
  getOrderBySlug: vi.fn(),
}))

vi.mock('@/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api')>()),
  getOrderBySlug: api.getOrderBySlug,
}))

const { default: OrderHistoryDetailSheet } = await import('../order-history-detail-sheet')

function buildOrder(overrides: Partial<IOrder> = {}): IOrder {
  return {
    slug: 'd2dbd736a2',
    referenceNumber: 355,
    // Giờ chiều: định dạng 12h cũ ('hh') hiển thị sai thành 02:26
    createdAt: '2026-11-14T14:26:51',
    status: OrderStatus.PAID,
    type: OrderTypeEnum.AT_TABLE,
    table: { name: '4' },
    owner: { firstName: 'Anh', lastName: 'Nguyen', phonenumber: '0384940010', slug: 'u1' },
    approvalBy: { firstName: 'Phan', lastName: 'Thắng', phonenumber: '0389', slug: 'u2' },
    payment: {
      slug: 'p1',
      paymentMethod: PaymentMethod.CASH,
      statusCode: paymentStatus.COMPLETED,
      statusMessage: 'completed',
    },
    printerInvoices: [{ slug: 'j1', status: PrinterJobStatus.PRINTED, jobType: 'invoice' }],
    orderItems: [
      {
        slug: 'i1',
        quantity: 1,
        subtotal: 25000,
        note: '',
        variant: {
          slug: 'v1',
          price: 25000,
          size: { name: 'tiêu chuẩn' },
          product: { slug: 'pr1', name: 'Cà phê sữa', isCustomPrice: false },
        },
      },
    ],
    voucher: null,
    deliveryFee: 0,
    accumulatedPointsToUse: 0,
    loss: 0,
    subtotal: 25000,
    chefOrders: [],
    description: '',
    ...overrides,
  } as unknown as IOrder
}

async function renderSheet(order: IOrder) {
  api.getOrderBySlug.mockResolvedValue({ result: order })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <OrderHistoryDetailSheet order={order} isOpen onClose={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  // Chờ dữ liệu chi tiết tải xong
  await screen.findByText('Cà phê sữa')
}

describe('OrderHistoryDetailSheet', () => {
  beforeEach(() => {
    api.getOrderBySlug.mockReset()
    useUserStore.setState({ userInfo: { role: { name: Role.STAFF, permissions: [] } } as unknown as IUserInfo })
  })

  it('hiện mã đơn giống bảng (#referenceNumber) và giờ dạng 24h', async () => {
    await renderSheet(buildOrder())

    expect(screen.getByText('#355')).toBeInTheDocument()
    expect(screen.getByText(/14:26/)).toBeInTheDocument()
    expect(screen.queryByText(/02:26/)).not.toBeInTheDocument()
  })

  it('đơn chưa có người duyệt thì không hiện phần thu ngân', async () => {
    await renderSheet(buildOrder({ approvalBy: undefined } as unknown as Partial<IOrder>))

    expect(screen.queryByText(/order\.cashier/)).not.toBeInTheDocument()
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument()
  })

  it('đơn đã thanh toán: có nút Hoàn thành đơn và Xuất hóa đơn', async () => {
    await renderSheet(buildOrder())

    expect(screen.getByRole('button', { name: /order\.completeOrder/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /order\.exportInvoice/ })).toBeInTheDocument()
  })

  it('đơn chờ thanh toán: không có Xuất hóa đơn / Hoàn thành, có Cập nhật thanh toán', async () => {
    await renderSheet(buildOrder({
      status: OrderStatus.PENDING,
      payment: undefined,
      printerInvoices: [],
    } as unknown as Partial<IOrder>))

    expect(screen.queryByRole('button', { name: /order\.exportInvoice/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /order\.completeOrder/ })).not.toBeInTheDocument()
    expect(screen.getByText('order.updatePayment')).toBeInTheDocument()
  })

  it('không có ghi chú và không có khuyến mãi thì không hiện hai dòng đó', async () => {
    await renderSheet(buildOrder())

    expect(screen.queryByText('order.noNote')).not.toBeInTheDocument()
    expect(screen.queryByText('order.promotionDiscount')).not.toBeInTheDocument()
  })

  it('khách có tài khoản: tên dẫn tới trang khách hàng, SĐT tách nhóm và bấm được để gọi', async () => {
    await renderSheet(buildOrder())

    const link = screen.getByRole('link', { name: /Anh Nguyen/ })
    expect(link).toHaveAttribute('href', '/system/customers/u1')
    expect(screen.getByRole('link', { name: '0384 940 010' })).toHaveAttribute('href', 'tel:0384940010')
  })

  it('khách lẻ (tài khoản "Default"): hiện "Khách lẻ", không link, không SĐT', async () => {
    await renderSheet(buildOrder({
      owner: { firstName: 'Default', lastName: 'Customer', phonenumber: 'default', slug: 'walk-in' },
    } as unknown as Partial<IOrder>))

    expect(screen.getByText('order.walkInCustomer')).toBeInTheDocument()
    expect(screen.queryByText(/Default/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /order\.walkInCustomer/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /default/ })).not.toBeInTheDocument()
  })

  it('ghi chú món nằm dòng riêng (không gộp với size), số lượng đứng trước tên món', async () => {
    await renderSheet(buildOrder({
      orderItems: [
        {
          slug: 'i1',
          quantity: 2,
          subtotal: 6000,
          note: 'ít đường',
          variant: {
            slug: 'v1',
            price: 3000,
            size: { name: 'tiêu chuẩn' },
            product: { slug: 'pr1', name: 'Cà phê sữa', isCustomPrice: false },
          },
        },
      ],
    } as unknown as Partial<IOrder>))

    // Ghi chú là một phần tử riêng, không còn dạng "Tiêu chuẩn · ít đường"
    expect(screen.getByText('ít đường')).toBeInTheDocument()
    expect(screen.queryByText(/Tiêu chuẩn · ít đường/)).not.toBeInTheDocument()
    expect(screen.getByText('2 ×')).toBeInTheDocument()
    // Số lượng > 1 thì hiện đơn giá
    expect(screen.getByText(/order\.perUnit/)).toBeInTheDocument()
  })

  it('số lượng 1 thì không lặp dòng đơn giá', async () => {
    await renderSheet(buildOrder())

    expect(screen.queryByText(/order\.perUnit/)).not.toBeInTheDocument()
  })

  it('chưa có lệnh in thì ghi "Chưa in" thay vì "—"', async () => {
    await renderSheet(buildOrder({ printerInvoices: [] } as unknown as Partial<IOrder>))

    expect(screen.getByText('order.notPrinted')).toBeInTheDocument()
  })

  it('Chef không thấy nút Hoàn thành đơn', async () => {
    useUserStore.setState({ userInfo: { role: { name: Role.CHEF, permissions: [] } } as unknown as IUserInfo })
    await renderSheet(buildOrder())

    expect(screen.queryByRole('button', { name: /order\.completeOrder/ })).not.toBeInTheDocument()
  })
})
