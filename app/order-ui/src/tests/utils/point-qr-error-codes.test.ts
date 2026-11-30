import { describe, it, expect } from 'vitest'

import viToast from '@/locales/vi/toast.json'
import enToast from '@/locales/en/toast.json'
import { POINT_QR_ERROR } from '@/constants'
import { getErrorMessageKey } from '@/utils/toast'

describe('mã lỗi QR xu', () => {
  it.each(Object.values(POINT_QR_ERROR))('mã %i có key dịch ở cả vi và en', (code) => {
    const key = getErrorMessageKey(code)
    expect(key).toMatch(/^toast\./)
    const name = key!.replace('toast.', '')
    expect((viToast.toast as Record<string, string>)[name]).toBeTruthy()
    expect((enToast.toast as Record<string, string>)[name]).toBeTruthy()
  })

  it('mã chưa map → undefined', () => {
    expect(getErrorMessageKey(999999)).toBeUndefined()
    expect(getErrorMessageKey(undefined)).toBeUndefined()
  })
})
