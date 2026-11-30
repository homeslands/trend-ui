import { describe, it, expect } from 'vitest'

import { formatPhoneNumber, isWalkInCustomer } from '../order-owner'

describe('isWalkInCustomer', () => {
  it('tài khoản mặc định "Default" là khách lẻ', () => {
    expect(isWalkInCustomer({ firstName: 'Default' })).toBe(true)
  })

  it('khách có tên thật không phải khách lẻ', () => {
    expect(isWalkInCustomer({ firstName: 'Anh' })).toBe(false)
  })

  it('không có chủ đơn thì coi là khách lẻ', () => {
    expect(isWalkInCustomer(undefined)).toBe(true)
    expect(isWalkInCustomer(null)).toBe(true)
  })
})

describe('formatPhoneNumber', () => {
  it('số 10 chữ số tách thành 4-3-3', () => {
    expect(formatPhoneNumber('0384940010')).toBe('0384 940 010')
  })

  it('số 11 chữ số tách thành 4-3-4', () => {
    expect(formatPhoneNumber('03894159255')).toBe('0389 415 9255')
  })

  it('bỏ khoảng trắng có sẵn trước khi tách', () => {
    expect(formatPhoneNumber('0384 94 0010')).toBe('0384 940 010')
  })

  it('chuỗi không phải số điện thoại thì giữ nguyên', () => {
    expect(formatPhoneNumber('+84384940010')).toBe('+84384940010')
    expect(formatPhoneNumber('default')).toBe('default')
    expect(formatPhoneNumber('')).toBe('')
  })
})
