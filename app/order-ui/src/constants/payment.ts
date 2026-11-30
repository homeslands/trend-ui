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

/** Chỉ dùng khi `paymentMethod` là POINT. `self`: trừ xu chủ đơn (mặc định BE). `qr`: sinh QR cho bất kỳ khách nào quét trả (TRE-481). */
export enum PointPaymentType {
  SELF = 'self',
  QR = 'qr',
}

export enum PointPaymentQrStatus {
  INITIATE = 'initiate',
  CANCELLED = 'cancelled',
  COMPLETED = 'completed',
}

/** Mã lỗi nghiệp vụ của QR xu (TRE-480-BE). */
export const POINT_QR_ERROR = {
  NOT_FOUND: 160206,
  ALREADY_PAID: 160207,
  CANCELLED: 160208,
  ORDER_NOT_PAYABLE: 160209,
  DATA_REQUIRED: 160210,
  CREATE_FAILED: 160211,
  DATA_INVALID: 160212,
  DATA_MISMATCH: 160213,
} as const

export const INSUFFICIENT_BALANCE_ERROR = 158205
export const ORDER_ALREADY_HAS_PAYMENT_ERROR = 123008

/** Đơn lên PAID qua job queue vài giây sau khi trả, nên phía khách phải poll. */
export const POINT_QR_ORDER_POLLING_INTERVAL_MS = 2000
export const POINT_QR_ORDER_POLLING_TIMEOUT_MS = 30000

/** Đơn dưới mức này được backend miễn thu (ghi vào `loss`), xem `payment.service.ts` nhánh CASH. */
export const CASH_FREE_THRESHOLD = 2000

/** Tiền thừa từ mức này trở lên thì nhắc thu ngân kiểm tra gõ thừa số 0. */
export const CASH_LARGE_CHANGE_WARNING = 1_000_000

/** Các mệnh giá dùng để làm tròn lên khi gợi ý tiền khách đưa. */
export const CASH_SUGGESTION_STEPS = [50_000, 100_000, 500_000] as const

export const CASH_SUGGESTION_MILLION_STEP = 1_000_000

export const CASH_SUGGESTION_MAX = 4

export const CASH_MAX_DIGITS = 10
