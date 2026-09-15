export enum PaymentMethod {
  BANK_TRANSFER = 'bank-transfer',
  CASH = 'cash',
  POINT = 'point',
  CREDIT_CARD = 'credit-card',
}

export enum CardOrderPaymentMethod {
  BANK_TRANSFER = 'bank-transfer',
  CASH = 'cash',
}

export enum paymentStatus {
  PENDING = 'pending',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

/** Đơn dưới mức này được backend miễn thu (ghi vào `loss`), xem `payment.service.ts` nhánh CASH. */
export const CASH_FREE_THRESHOLD = 2000

/** Tiền thừa từ mức này trở lên thì nhắc thu ngân kiểm tra gõ thừa số 0. */
export const CASH_LARGE_CHANGE_WARNING = 1_000_000

/** Các mệnh giá dùng để làm tròn lên khi gợi ý tiền khách đưa. */
export const CASH_SUGGESTION_STEPS = [50_000, 100_000, 500_000] as const

export const CASH_SUGGESTION_MILLION_STEP = 1_000_000

export const CASH_SUGGESTION_MAX = 4

export const CASH_MAX_DIGITS = 10
