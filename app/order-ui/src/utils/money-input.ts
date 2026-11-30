import type { NumberFormatValues } from 'react-number-format'

// Ô nhập tiền (VND): phân tách nghìn bằng dấu phẩy giống formatCurrency,
// không số lẻ, không số âm. Dùng với <NumericFormat {...MONEY_INPUT_FORMAT} />.

/** Giá lớn nhất cho phép nhập (999.999.999 đ) */
export const MONEY_INPUT_MAX = 999_999_999

export const MONEY_INPUT_FORMAT = {
  thousandSeparator: ',',
  decimalScale: 0,
  allowNegative: false,
  allowLeadingZeros: false,
} as const

/** Giá trị số lưu vào form: rỗng → undefined */
export const toMoneyValue = (
  values: Pick<NumberFormatValues, 'floatValue'>,
): number | undefined =>
  values.floatValue === undefined || Number.isNaN(values.floatValue)
    ? undefined
    : values.floatValue

/** Chặn gõ vượt MONEY_INPUT_MAX */
export const isMoneyInputAllowed = (
  values: Pick<NumberFormatValues, 'floatValue'>,
): boolean =>
  values.floatValue === undefined || values.floatValue <= MONEY_INPUT_MAX

/** Hiển thị số tiền trong ô nhập: 35000 → "35,000"; undefined → "" */
export const formatMoneyInputValue = (value: number | undefined): string =>
  value === undefined || Number.isNaN(value)
    ? ''
    : Math.max(0, Math.trunc(value))
        .toString()
        .replace(/\B(?=(\d{3})+(?!\d))/g, ',')
