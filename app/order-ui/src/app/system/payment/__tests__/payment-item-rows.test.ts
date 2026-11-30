import { describe, it, expect } from 'vitest'

import { IOrderDetail } from '@/types'
import { buildPaymentItemRows } from '../payment-item-rows'

function item(slug: string, overrides: Partial<{ variant: string; name: string; price: number; note: string; quantity: number }> = {}) {
  const { variant = 'v-sua', name = 'Cà phê sữa', price = 5000, note = '', quantity = 1 } = overrides
  return {
    slug,
    quantity,
    note,
    variant: {
      slug: variant,
      price,
      size: { name: 'tiêu chuẩn' },
      product: { slug: `p-${variant}`, name, isCustomPrice: false },
    },
  } as unknown as IOrderDetail
}

describe('buildPaymentItemRows', () => {
  it('gộp các dòng giống hệt nhau thành "n × món", giữ thứ tự xuất hiện', () => {
    const rows = buildPaymentItemRows(
      [
        item('a', { variant: 'v-den', name: 'Cà phê đen', price: 20000 }),
        item('b'),
        item('c'),
        item('d'),
        item('e'),
      ],
      [],
      null,
    )

    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ name: 'Cà phê đen', quantity: 1, unitPrice: 20000 })
    expect(rows[1]).toMatchObject({ name: 'Cà phê sữa', quantity: 4, unitPrice: 5000, size: 'Tiêu chuẩn' })
  })

  it('dòng có ghi chú khác thì tách riêng', () => {
    const rows = buildPaymentItemRows([item('a'), item('b', { note: 'ít đá' }), item('c')], [], null)

    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ quantity: 2, note: '' })
    expect(rows[1]).toMatchObject({ quantity: 1, note: 'ít đá' })
  })

  it('cùng món nhưng giá sau khuyến mãi khác thì tách riêng, dòng giảm giá có gạch giá gốc', () => {
    const rows = buildPaymentItemRows(
      [item('a'), item('b')],
      [{ slug: 'b', promotionDiscount: 1000, priceAfterPromotion: 4000, finalPrice: 4000 }],
      null,
    )

    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ unitPrice: 5000, showStrike: false })
    expect(rows[1]).toMatchObject({ unitPrice: 4000, originalUnitPrice: 5000, showStrike: true })
  })

  it('cộng dồn số lượng khi các dòng gộp có số lượng > 1', () => {
    const rows = buildPaymentItemRows([item('a', { quantity: 2 }), item('b', { quantity: 3 })], [], null)
    expect(rows).toHaveLength(1)
    expect(rows[0].quantity).toBe(5)
  })
})
