import {
  CASH_FREE_THRESHOLD,
  CASH_LARGE_CHANGE_WARNING,
  CASH_SUGGESTION_MAX,
  CASH_SUGGESTION_MILLION_STEP,
  CASH_SUGGESTION_STEPS,
} from '@/constants'

export type CashTenderStatus = 'empty' | 'short' | 'exact' | 'change' | 'large'

export interface ICashTenderResult {
  status: CashTenderStatus
  change: number
  shortage: number
}

/** Số tiền thực thu khi trả tiền mặt. Phải khớp backend: đơn dưới 2.000đ được miễn. */
export function getCashAmountDue(subtotal?: number | null): number {
  if (subtotal == null || subtotal < CASH_FREE_THRESHOLD) return 0
  return subtotal
}

export function calculateCashTender(
  amountDue: number,
  received: number | null,
): ICashTenderResult {
  if (received == null) return { status: 'empty', change: 0, shortage: 0 }
  if (received < amountDue) {
    return { status: 'short', change: 0, shortage: amountDue - received }
  }

  const change = received - amountDue
  if (change === 0) return { status: 'exact', change: 0, shortage: 0 }

  return {
    status: change >= CASH_LARGE_CHANGE_WARNING ? 'large' : 'change',
    change,
    shortage: 0,
  }
}

/**
 * Gợi ý số tiền khách hay đưa: đúng số cần thu, rồi làm tròn lên theo từng mệnh giá.
 * Trùng thì bù bằng bội số 1 triệu, nên kết quả luôn tăng dần.
 */
export function suggestCashAmounts(amountDue: number): number[] {
  if (amountDue <= 0) return []

  const amounts = [amountDue]
  for (const step of CASH_SUGGESTION_STEPS) {
    const rounded = Math.ceil(amountDue / step) * step
    if (rounded > amountDue && !amounts.includes(rounded)) amounts.push(rounded)
  }

  let million =
    Math.floor(amountDue / CASH_SUGGESTION_MILLION_STEP) * CASH_SUGGESTION_MILLION_STEP +
    CASH_SUGGESTION_MILLION_STEP
  while (amounts.length < CASH_SUGGESTION_MAX) {
    if (!amounts.includes(million)) amounts.push(million)
    million += CASH_SUGGESTION_MILLION_STEP
  }

  return amounts.slice(0, CASH_SUGGESTION_MAX)
}
