import { describe, it, expect } from 'vitest'

import { extractBlockedUntilDate, getErrorMessageKey, REGISTER_BLOCKED_AFTER_DELETION } from '@/utils/toast'
import viToast from '@/locales/vi/toast.json'
import enToast from '@/locales/en/toast.json'

/** Message thật của BE khi số điện thoại bị khoá đăng ký lại sau khi xoá tài khoản. */
const SERVER_MESSAGE =
  'This phone number has been blocked from registering a new account until 02/11/2026 08:32'

describe('160301 — khoá đăng ký lại sau khi xoá tài khoản', () => {
  it('mã lỗi được map sang chuỗi dịch, không rơi về câu lỗi chung', () => {
    expect(REGISTER_BLOCKED_AFTER_DELETION).toBe(160301)
    expect(getErrorMessageKey(160301)).toBe('toast.registerBlockedAfterDeletion')
  })

  it('lấy đúng mốc hết khoá kèm giờ trong message của BE', () => {
    expect(extractBlockedUntilDate(SERVER_MESSAGE)).toBe('02/11/2026 08:32')
  })

  it('message chỉ có ngày, không có giờ → vẫn lấy được ngày', () => {
    expect(extractBlockedUntilDate('... until 2/11/2026')).toBe('2/11/2026')
  })

  it.each([undefined, '', 'Something went wrong'])(
    'message không chứa mốc thời gian (%s) → không bịa ra ngày',
    (message) => {
      expect(extractBlockedUntilDate(message)).toBeUndefined()
    },
  )

  it.each([
    ['vi', viToast],
    ['en', enToast],
  ])('%s toast.json có cả câu kèm mốc lẫn câu dự phòng', (_lng, file) => {
    const toast = (file as { toast: Record<string, string> }).toast
    expect(toast.registerBlockedAfterDeletion).toBeTruthy()
    expect(toast.registerBlockedAfterDeletionUntil).toContain('{{date}}')
    // Câu dự phòng dùng khi BE không kèm mốc nên không được chứa chỗ trống chưa thay
    expect(toast.registerBlockedAfterDeletion).not.toContain('{{')
  })
})
