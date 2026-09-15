import { describe, it, expect } from 'vitest'

import { buildDiscountLines, pickDiscountRows } from '../utils'

describe('buildDiscountLines', () => {
  it('chỉ lấy khoản lớn hơn 0, theo thứ tự khuyến mãi → mã giảm giá → điểm tích luỹ', () => {
    expect(
      buildDiscountLines({ promotionDiscount: 10000, voucherDiscount: 0, accumulatedPointsToUse: 20000 }),
    ).toEqual([
      { kind: 'promotion', amount: 10000 },
      { kind: 'loyaltyPoint', amount: 20000 },
    ])
  })

  it('đủ cả ba khoản', () => {
    expect(
      buildDiscountLines({ promotionDiscount: 10000, voucherDiscount: 9000, accumulatedPointsToUse: 20000 }),
    ).toEqual([
      { kind: 'promotion', amount: 10000 },
      { kind: 'voucher', amount: 9000 },
      { kind: 'loyaltyPoint', amount: 20000 },
    ])
  })

  it('không có dữ liệu thì không có dòng nào', () => {
    expect(buildDiscountLines(null)).toEqual([])
    expect(buildDiscountLines({})).toEqual([])
  })
})

describe('pickDiscountRows', () => {
  const two = [
    { kind: 'promotion' as const, amount: 10000 },
    { kind: 'loyaltyPoint' as const, amount: 20000 },
  ]

  it('không có thẻ QR thì hiện từng loại riêng', () => {
    expect(pickDiscountRows(two, false)).toEqual(two)
  })

  it('có thẻ QR nhưng chỉ một loại thì vẫn hiện đúng nhãn loại đó', () => {
    expect(pickDiscountRows([two[0]], true)).toEqual([two[0]])
  })

  it('có thẻ QR và từ hai loại trở lên thì gộp thành một dòng tổng, giữ chiều cao cho ảnh QR', () => {
    expect(pickDiscountRows(two, true)).toEqual([{ kind: 'total', amount: 30000 }])
  })

  it('không có giảm giá thì không có dòng nào', () => {
    expect(pickDiscountRows([], true)).toEqual([])
    expect(pickDiscountRows([], false)).toEqual([])
  })
})
