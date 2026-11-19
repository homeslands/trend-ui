import moment from 'moment'

// Định dạng BE trả về khi dùng moment().toString()
const BE_FORMAT = 'ddd MMM DD YYYY HH:mm:ss [GMT]ZZ'

// Đọc mốc giờ từ BE (ISO 8601 hoặc định dạng moment().toString()), parse strict.
// Không parse được thì trả về null.
export const parseServerTime = (
  value: string | undefined | null,
): moment.Moment | null => {
  if (typeof value !== 'string' || value.trim() === '') return null

  const iso = moment(value, moment.ISO_8601, true)
  if (iso.isValid()) return iso

  const be = moment(value, BE_FORMAT, 'en', true)
  return be.isValid() ? be : null
}
