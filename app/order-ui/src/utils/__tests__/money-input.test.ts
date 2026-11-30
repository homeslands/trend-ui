import { describe, it, expect } from 'vitest'

import {
  formatMoneyInputValue,
  isMoneyInputAllowed,
  MONEY_INPUT_FORMAT,
  MONEY_INPUT_MAX,
  toMoneyValue,
} from '../money-input'
import { formatCurrency } from '../formatCurrency'

describe('money input util', () => {
  it('formats like formatCurrency (comma thousands, no decimals)', () => {
    expect(formatMoneyInputValue(0)).toBe('0')
    expect(formatMoneyInputValue(999)).toBe('999')
    expect(formatMoneyInputValue(35000)).toBe('35,000')
    expect(formatMoneyInputValue(1250000)).toBe('1,250,000')
    expect(formatMoneyInputValue(12000.7)).toBe('12,000')
    expect(formatMoneyInputValue(undefined)).toBe('')
    expect(formatMoneyInputValue(NaN)).toBe('')
    expect(`${formatMoneyInputValue(1250000)} đ`).toBe(formatCurrency(1250000))
  })

  it('maps an empty field to undefined, not 0', () => {
    expect(toMoneyValue({ floatValue: undefined })).toBeUndefined()
    expect(toMoneyValue({ floatValue: NaN })).toBeUndefined()
    expect(toMoneyValue({ floatValue: 0 })).toBe(0)
    expect(toMoneyValue({ floatValue: 35000 })).toBe(35000)
  })

  it('allows up to MONEY_INPUT_MAX', () => {
    expect(isMoneyInputAllowed({ floatValue: undefined })).toBe(true)
    expect(isMoneyInputAllowed({ floatValue: MONEY_INPUT_MAX })).toBe(true)
    expect(isMoneyInputAllowed({ floatValue: MONEY_INPUT_MAX + 1 })).toBe(false)
  })

  it('NumericFormat config: comma separator, integers only, no negatives', () => {
    expect(MONEY_INPUT_FORMAT).toMatchObject({
      thousandSeparator: ',',
      decimalScale: 0,
      allowNegative: false,
    })
  })
})
