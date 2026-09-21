import { describe, it, expect, vi } from 'vitest'
import moment from 'moment'
import { render, screen } from '@testing-library/react'

import { IOrder, IPayment } from '@/types'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

const { default: PointPaymentPayer } = await import('../point-payment-payer')

function payment(overrides: Partial<IPayment> = {}) {
  return {
    paymentMethod: 'point',
    pointPaymentQr: {
      status: 'completed',
      // Không có hậu tố Z: moment đọc theo giờ máy nên khẳng định dưới đây đúng ở mọi múi
      // giờ — CI chạy UTC còn máy dev ở UTC+7 (xem test kế: mốc UTC vẫn được đổi về giờ máy).
      paidAt: '2026-09-21T10:50:05',
      paidBy: { slug: 'c8f64dd8f8', phonenumber: '0384940597', firstName: 'nhựt', lastName: 'sin' },
    },
    ...overrides,
  } as unknown as IPayment
}

function renderPayer(p: IPayment | undefined, ownerSlug?: string) {
  render(<PointPaymentPayer payment={p} ownerSlug={ownerSlug} />)
}

describe('PointPaymentPayer', () => {
  it('hiện tên, số điện thoại và thời điểm người trả xu', () => {
    renderPayer(payment(), 'owner-a')

    expect(screen.getByText('nhựt sin')).toBeInTheDocument()
    // Số điện thoại đứng sau nhãn trong cùng một dòng nên khớp theo chuỗi con
    expect(screen.getByText(/0384940597/)).toBeInTheDocument()
    expect(screen.getByTestId('point-payment-paid-at')).toHaveTextContent('10:50 21/09/2026')
  })

  it('mốc thời gian UTC của BE → đổi sang giờ máy người xem', () => {
    const p = payment()
    p.pointPaymentQr!.paidAt = '2026-09-21T03:50:05.000Z'
    renderPayer(p, 'owner-a')

    const expected = moment('2026-09-21T03:50:05.000Z').format('HH:mm DD/MM/YYYY')
    expect(screen.getByTestId('point-payment-paid-at')).toHaveTextContent(expected)
  })

  it('người trả không phải chủ đơn → gắn nhãn trả hộ', () => {
    renderPayer(payment(), 'owner-a')
    expect(screen.getByText('paymentMethod.paidByOther')).toBeInTheDocument()
  })

  it('chủ đơn tự trả → không gắn nhãn trả hộ', () => {
    renderPayer(payment(), 'c8f64dd8f8')
    expect(screen.queryByText('paymentMethod.paidByOther')).not.toBeInTheDocument()
  })

  it('thiếu tên → hiện số điện thoại thay cho tên, không hiện chuỗi rỗng', () => {
    const p = payment()
    p.pointPaymentQr!.paidBy = { slug: 'x', phonenumber: '0900000000' }
    renderPayer(p, 'owner-a')

    expect(screen.getByTestId('point-payment-payer-name')).toHaveTextContent('0900000000')
  })

  it('không phải trả bằng QR xu (thiếu pointPaymentQr) → không hiện gì', () => {
    const { container } = render(
      <PointPaymentPayer payment={{ paymentMethod: 'point' } as unknown as IPayment} ownerSlug="owner-a" />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('QR chưa được trả (chưa có paidBy) → không hiện gì', () => {
    const p = payment()
    p.pointPaymentQr = { status: 'initiate' } as IOrder['payment']['pointPaymentQr']
    const { container } = render(<PointPaymentPayer payment={p} ownerSlug="owner-a" />)
    expect(container).toBeEmptyDOMElement()
  })
})
