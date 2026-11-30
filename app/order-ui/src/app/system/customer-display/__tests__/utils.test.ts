import { describe, it, expect } from 'vitest'

import { IOrder } from '@/types'
import { maskPhoneNumber, pickOrderForSlug, shortenAddress, sumDiscounts } from '../utils'

const orderA = { slug: 'order-a' } as IOrder

describe('pickOrderForSlug', () => {
  it('trả về order khi slug khớp', () => {
    expect(pickOrderForSlug(orderA, 'order-a')).toBe(orderA)
  })

  it('trả về null khi order thuộc đơn khác', () => {
    expect(pickOrderForSlug(orderA, 'order-b')).toBeNull()
  })

  it('trả về null khi chưa có order hoặc chưa có slug', () => {
    expect(pickOrderForSlug(undefined, 'order-a')).toBeNull()
    expect(pickOrderForSlug(null, 'order-a')).toBeNull()
    expect(pickOrderForSlug(orderA, '')).toBeNull()
  })
})

describe('maskPhoneNumber', () => {
  it('giữ 4 số đầu và 3 số cuối, che phần giữa', () => {
    expect(maskPhoneNumber('0900000001')).toBe('0900***001')
  })

  it('che sạch khi số quá ngắn để giữ lại hai đầu', () => {
    expect(maskPhoneNumber('12345')).toBe('***')
  })

  it('trả về chuỗi rỗng khi không có số', () => {
    expect(maskPhoneNumber('')).toBe('')
    expect(maskPhoneNumber(null)).toBe('')
    expect(maskPhoneNumber(undefined)).toBe('')
  })
})

describe('shortenAddress', () => {
  it('bỏ số nhà và tên đường, giữ lại phường/quận/thành phố', () => {
    expect(shortenAddress('123 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM')).toBe(
      '… Phường Bến Nghé, Quận 1, TP.HCM',
    )
  })

  it('ẩn hẳn khi địa chỉ không tách được thành phần', () => {
    expect(shortenAddress('123 Nguyễn Huệ')).toBeNull()
  })

  it('trả về null khi không có địa chỉ', () => {
    expect(shortenAddress('')).toBeNull()
    expect(shortenAddress(null)).toBeNull()
    expect(shortenAddress(undefined)).toBeNull()
  })
})

describe('sumDiscounts', () => {
  it('cộng khuyến mãi, voucher và điểm tích lũy thành một khoản', () => {
    expect(
      sumDiscounts({
        promotionDiscount: 30000,
        voucherDiscount: 20000,
        accumulatedPointsToUse: 20000,
      }),
    ).toBe(70000)
  })

  it('bỏ qua các khoản thiếu hoặc bằng 0', () => {
    expect(sumDiscounts({ promotionDiscount: 30000 })).toBe(30000)
    expect(sumDiscounts({})).toBe(0)
  })

  it('trả về 0 khi chưa có cartTotals', () => {
    expect(sumDiscounts(null)).toBe(0)
    expect(sumDiscounts(undefined)).toBe(0)
  })
})
