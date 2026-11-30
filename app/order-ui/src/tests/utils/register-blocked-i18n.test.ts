import { describe, it, expect } from 'vitest'
import i18next from 'i18next'

import '@/i18n'
import { getDynamicErrorMessage } from '@/utils/toast'

describe('câu lỗi 160301 sau khi i18n đã nạp', () => {
  it('vi: ghép đúng mốc hết khoá', async () => {
    await i18next.changeLanguage('vi')
    const msg = getDynamicErrorMessage(160301, 'blocked until 02/11/2026 08:32')
    expect(msg).toContain('02/11/2026 08:32')
    expect(msg).not.toContain('{{')
  })

  it('vi: không có mốc → dùng câu dự phòng', async () => {
    await i18next.changeLanguage('vi')
    const msg = getDynamicErrorMessage(160301, 'blocked')
    expect(msg).toContain('30 ngày')
  })
})
