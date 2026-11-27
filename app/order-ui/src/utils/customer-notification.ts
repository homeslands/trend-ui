import moment from 'moment'
import type { TFunction } from 'i18next'

import { NOTIFICATION_TYPE, NotificationMessageCode, ROUTE } from '@/constants'
import type { INotification } from '@/types'

// Cùng cách hiển thị với ClientNotificationPopover (header); popover giữ logic riêng của nó

const PRINTER_FAIL_CODES: string[] = [
  NotificationMessageCode.ORDER_BILL_FAILED_PRINTING,
  NotificationMessageCode.ORDER_CHEF_ORDER_FAILED_PRINTING,
  NotificationMessageCode.ORDER_LABEL_TICKET_FAILED_PRINTING,
]

/** Thông báo lỗi máy in (dành cho nhân viên) — không hiện cho khách */
export const isPrinterFailNotification = (message: string): boolean =>
  PRINTER_FAIL_CODES.includes(message)

/** Tiêu đề: `notificationTitle.<message>` → `notification.<type>` → type (namespace notification) */
export const buildNotificationTitle = (
  t: TFunction,
  n: Pick<INotification, 'message' | 'type'>,
): string =>
  t(`notificationTitle.${n.message}`, { defaultValue: '' }) ||
  t(`notification.${n.type}`, { defaultValue: n.type })

/** Nội dung: `notification.<message>` → `notification.<type>` → message */
export const buildNotificationMessage = (
  t: TFunction,
  n: Pick<INotification, 'message' | 'type'>,
): string =>
  t(`notification.${n.message}`, { defaultValue: '' }) ||
  t(`notification.${n.type}`, { defaultValue: n.message })

/** "Vừa xong", "5 phút trước"… (các mốc `notification.time.*`) */
export const formatNotificationTime = (
  t: TFunction,
  createdAt: string,
  now: moment.Moment = moment(),
): string => {
  const at = moment(createdAt)
  const minutes = now.diff(at, 'minutes')
  const hours = now.diff(at, 'hours')
  const days = now.diff(at, 'days')
  const weeks = now.diff(at, 'weeks')
  const months = now.diff(at, 'months')
  const years = now.diff(at, 'years')
  if (minutes < 1) return t('notification.time.justNow')
  if (hours < 1) return t('notification.time.minutesAgo', { minutes })
  if (days < 1) return t('notification.time.hoursAgo', { hours })
  if (weeks < 1) return t('notification.time.daysAgo', { days })
  if (months < 1) return t('notification.time.weeksAgo', { weeks })
  if (years < 1) return t('notification.time.monthsAgo', { months })
  return t('notification.time.yearsAgo', { years })
}

/** Nơi mở khi khách bấm thông báo: đơn hàng → chi tiết đơn (trong Tài khoản); loại khác → không đi đâu */
export const getCustomerNotificationTarget = (n: INotification): string | null =>
  n.type === NOTIFICATION_TYPE.ORDER
    ? `${ROUTE.CLIENT_PROFILE_HISTORY}/${n.metadata?.order || n.slug}`
    : null
