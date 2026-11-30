import { describe, it, expect } from 'vitest'

import { PointTransactionObjectType } from '@/constants'
import {
  formatCustomerName,
  getNameInitials,
  getPointTransactionIconKind,
} from '../customer-profile'

describe('formatCustomerName', () => {
  it('joins first and last name', () => {
    expect(formatCustomerName({ firstName: 'Minh Anh', lastName: 'Nguyễn' })).toBe('Minh Anh Nguyễn')
  })
  it('never shows "undefined" when a part is missing', () => {
    expect(formatCustomerName({ firstName: 'Minh Anh', lastName: undefined })).toBe('Minh Anh')
  })
  it('drops blank parts', () => {
    expect(formatCustomerName({ firstName: '  ', lastName: 'Nguyễn' })).toBe('Nguyễn')
  })
  it('returns empty for no user', () => {
    expect(formatCustomerName(null)).toBe('')
  })
})

describe('getNameInitials', () => {
  it('takes the first letter of first and last name, upper-case', () => {
    expect(getNameInitials({ firstName: 'minh anh', lastName: 'Nguyễn' })).toBe('MN')
  })
  it('works with only one part', () => {
    expect(getNameInitials({ lastName: 'Nguyễn' })).toBe('N')
  })
  it('returns empty when there is no name', () => {
    expect(getNameInitials({})).toBe('')
  })
})

describe('getPointTransactionIconKind', () => {
  it('gift card and gift card order → gift', () => {
    expect(getPointTransactionIconKind(PointTransactionObjectType.GIFT_CARD)).toBe('gift')
    expect(getPointTransactionIconKind(PointTransactionObjectType.CARD_ORDER)).toBe('gift')
  })
  it('order → order (not gift)', () => {
    expect(getPointTransactionIconKind(PointTransactionObjectType.ORDER)).toBe('order')
  })
  it('missing or unknown → other', () => {
    expect(getPointTransactionIconKind(undefined)).toBe('other')
    expect(getPointTransactionIconKind('something-else')).toBe('other')
  })
})
