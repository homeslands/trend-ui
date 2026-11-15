import { describe, it, expect } from 'vitest'

import { PaymentMethod, Role } from '@/constants'
import { getAvailableMethodsByRole, isPaymentMethodAllowedForRole } from '../payment-resolver'

describe('isPaymentMethodAllowedForRole (khớp FORBIDDEN_PAYMENT_METHODS_BY_ROLE của BE)', () => {
  it.each([PaymentMethod.CASH, PaymentMethod.CREDIT_CARD])('Waiter KHÔNG được dùng %s', (method) => {
    expect(isPaymentMethodAllowedForRole(Role.WAITER, method)).toBe(false)
  })

  it.each([PaymentMethod.BANK_TRANSFER, PaymentMethod.POINT])('Waiter được dùng %s', (method) => {
    expect(isPaymentMethodAllowedForRole(Role.WAITER, method)).toBe(true)
  })

  it.each([Role.STAFF, Role.MANAGER, Role.ADMIN, Role.SUPER_ADMIN])('%s dùng được cả tiền mặt và thẻ', (role) => {
    expect(isPaymentMethodAllowedForRole(role, PaymentMethod.CASH)).toBe(true)
    expect(isPaymentMethodAllowedForRole(role, PaymentMethod.CREDIT_CARD)).toBe(true)
  })

  it('chưa có role (chưa đăng nhập) không bị chặn bởi quy tắc này', () => {
    expect(isPaymentMethodAllowedForRole(undefined, PaymentMethod.CASH)).toBe(true)
  })
})

describe('getAvailableMethodsByRole', () => {
  it('Waiter chỉ có chuyển khoản và xu', () => {
    expect(getAvailableMethodsByRole(Role.WAITER)).toEqual([PaymentMethod.BANK_TRANSFER, PaymentMethod.POINT])
  })

  it('Staff giữ nguyên 4 phương thức như cũ', () => {
    expect(getAvailableMethodsByRole(Role.STAFF)).toEqual([
      PaymentMethod.BANK_TRANSFER,
      PaymentMethod.CASH,
      PaymentMethod.CREDIT_CARD,
      PaymentMethod.POINT,
    ])
  })
})
