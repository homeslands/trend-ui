import { describe, it, expect } from 'vitest'
import i18next from 'i18next'

import '@/i18n'
import { getDynamicErrorMessage, getErrorMessageKey } from '@/utils/toast'
import viToast from '@/locales/vi/toast.json'
import enToast from '@/locales/en/toast.json'

describe('mã lỗi menu 117007–117018', () => {
  it.each([
    [117007, 'toast.menuDateExist'],
    [117008, 'toast.targetMenuExist'],
    [117009, 'toast.duplicateTargetDate'],
    [117010, 'toast.targetDateInPast'],
    [117011, 'toast.sourceAndTargetMenuSame'],
    [117012, 'toast.menuNotSameBranch'],
    [117013, 'toast.cloneMenuFailed'],
    [117014, 'toast.copyMenuItemsFailed'],
    [117015, 'toast.invalidTargetDates'],
    [117016, 'toast.invalidSourceMenuSlug'],
    [117017, 'toast.invalidCloneMenuOption'],
    [117018, 'toast.restoreMenuFailed'],
  ])('%i map sang %s và có bản dịch vi/en', (code, key) => {
    expect(getErrorMessageKey(code)).toBe(key)
    const k = key.replace('toast.', '')
    expect((viToast.toast as Record<string, string>)[k]).toBeTruthy()
    expect((enToast.toast as Record<string, string>)[k]).toBeTruthy()
  })

  it('117008 ghép ngày DD/MM nối bằng ", "', async () => {
    await i18next.changeLanguage('vi')
    const msg = getDynamicErrorMessage(117008, 'Menu exists: 2026-11-24, 2026-11-25')
    expect(msg).toContain('24/11, 25/11')
    expect(msg).not.toContain('{{')
  })

  it('117007 có ngày thì ghép ngày', async () => {
    await i18next.changeLanguage('en')
    expect(getDynamicErrorMessage(117007, 'exists for 2026-11-24')).toContain('24/11')
  })

  it('117010 ghép ngày đã qua', async () => {
    await i18next.changeLanguage('en')
    expect(getDynamicErrorMessage(117010, 'past: 2026-11-19')).toContain('19/11')
  })

  it('không trích được ngày → undefined', () => {
    expect(getDynamicErrorMessage(117007, 'Menu already exist for this date')).toBeUndefined()
    expect(getDynamicErrorMessage(117008, undefined)).toBeUndefined()
  })
})
