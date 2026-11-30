import { describe, it, expect } from 'vitest'
import moment from 'moment'
import type { TFunction } from 'i18next'

import { NOTIFICATION_TYPE, NotificationMessageCode } from '@/constants'
import type { INotification } from '@/types'
import {
  formatNotificationTime,
  getCustomerNotificationTarget,
  isPrinterFailNotification,
} from '../customer-notification'

const t = ((key: string) => key) as unknown as TFunction

const notif = (over: Partial<INotification>): INotification =>
  ({ slug: 'n1', message: 'order-paid', type: NOTIFICATION_TYPE.ORDER, isRead: false,
    metadata: { order: 'o1' }, createdAt: new Date().toISOString(), ...over }) as INotification

describe('customer notification helpers', () => {
  it('isPrinterFailNotification matches only the three printer failures', () => {
    expect(isPrinterFailNotification(NotificationMessageCode.ORDER_BILL_FAILED_PRINTING)).toBe(true)
    expect(isPrinterFailNotification(NotificationMessageCode.ORDER_CHEF_ORDER_FAILED_PRINTING)).toBe(true)
    expect(isPrinterFailNotification(NotificationMessageCode.ORDER_LABEL_TICKET_FAILED_PRINTING)).toBe(true)
    expect(isPrinterFailNotification(NotificationMessageCode.ORDER_PAID)).toBe(false)
  })

  it('an order notification opens the order detail', () => {
    expect(getCustomerNotificationTarget(notif({}))).toBe('/profile/history/o1')
    expect(getCustomerNotificationTarget(notif({ metadata: {} as never, slug: 'o9' }))).toBe('/profile/history/o9')
  })

  it('other notifications have no target', () => {
    expect(getCustomerNotificationTarget(notif({ type: NOTIFICATION_TYPE.COIN }))).toBeNull()
  })

  it('formats the time like the header popover', () => {
    const now = moment('2026-11-26T10:00:00')
    expect(formatNotificationTime(t, '2026-11-26T09:59:30', now)).toBe('notification.time.justNow')
    expect(formatNotificationTime(t, '2026-11-26T09:55:00', now)).toBe('notification.time.minutesAgo')
    expect(formatNotificationTime(t, '2026-11-26T07:00:00', now)).toBe('notification.time.hoursAgo')
  })
})
