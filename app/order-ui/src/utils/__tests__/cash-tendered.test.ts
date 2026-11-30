import { describe, it, expect } from 'vitest'

import {
  calculateCashTender,
  getCashAmountDue,
  suggestCashAmounts,
} from '../cash-tendered'

describe('getCashAmountDue', () => {
  it('đơn dưới 2.000đ được miễn thu, giống backend ghi vào loss', () => {
    expect(getCashAmountDue(1999)).toBe(0)
    expect(getCashAmountDue(0)).toBe(0)
  })

  it('từ 2.000đ trở lên thì thu đúng subtotal', () => {
    expect(getCashAmountDue(2000)).toBe(2000)
    expect(getCashAmountDue(35000)).toBe(35000)
  })

  it('chưa có subtotal thì coi như 0', () => {
    expect(getCashAmountDue(undefined)).toBe(0)
    expect(getCashAmountDue(null)).toBe(0)
  })
})

describe('calculateCashTender', () => {
  it('chưa nhập thì là empty, không thừa không thiếu', () => {
    expect(calculateCashTender(35000, null)).toEqual({ status: 'empty', change: 0, shortage: 0 })
  })

  it('đưa thiếu thì báo số còn thiếu', () => {
    expect(calculateCashTender(35000, 20000)).toEqual({ status: 'short', change: 0, shortage: 15000 })
  })

  it('đưa đúng số tiền thì exact', () => {
    expect(calculateCashTender(35000, 35000)).toEqual({ status: 'exact', change: 0, shortage: 0 })
  })

  it('đưa dư thì trả tiền thừa', () => {
    expect(calculateCashTender(35000, 50000)).toEqual({ status: 'change', change: 15000, shortage: 0 })
  })

  it('tiền thừa từ 1.000.000đ trở lên thì là large', () => {
    expect(calculateCashTender(35000, 1035000)).toEqual({ status: 'large', change: 1000000, shortage: 0 })
    expect(calculateCashTender(35000, 1034999).status).toBe('change')
  })

  it('đưa 0đ cho đơn có tiền thì vẫn là thiếu, không phải empty', () => {
    expect(calculateCashTender(35000, 0)).toEqual({ status: 'short', change: 0, shortage: 35000 })
  })
})

describe('suggestCashAmounts', () => {
  it('đúng số tiền rồi làm tròn lên 50k, 100k, 500k', () => {
    expect(suggestCashAmounts(35000)).toEqual([35000, 50000, 100000, 500000])
  })

  it('bỏ giá trị trùng và bù bằng bội số 1 triệu', () => {
    expect(suggestCashAmounts(186000)).toEqual([186000, 200000, 500000, 1000000])
  })

  it('số tiền đã tròn thì không lặp lại chính nó', () => {
    expect(suggestCashAmounts(500000)).toEqual([500000, 1000000, 2000000, 3000000])
  })

  it('sát 1 triệu thì không lặp 1 triệu', () => {
    expect(suggestCashAmounts(999000)).toEqual([999000, 1000000, 2000000, 3000000])
  })

  it('luôn tăng dần, không trùng, tối đa 4, phần tử đầu là số cần thu', () => {
    for (const due of [2000, 35000, 49000, 186000, 600000, 1200000, 7350000]) {
      const amounts = suggestCashAmounts(due)
      expect(amounts[0]).toBe(due)
      expect(amounts.length).toBe(4)
      expect(new Set(amounts).size).toBe(amounts.length)
      expect([...amounts].sort((a, b) => a - b)).toEqual(amounts)
      amounts.slice(1).forEach((amount) => expect(amount).toBeGreaterThan(due))
    }
  })

  it('không có gợi ý khi được miễn thu', () => {
    expect(suggestCashAmounts(0)).toEqual([])
  })
})
