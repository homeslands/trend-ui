import { Bell, Coins, Gift, Receipt, Star, User, type LucideIcon } from 'lucide-react'

import { ROUTE } from '@/constants'

export type AccountSectionId =
  | 'info'
  | 'history'
  | 'notifications'
  | 'loyalty-point'
  | 'coin'
  | 'gift-card'

export type AccountSectionGroup = 'account' | 'shopping' | 'wallet'

export interface AccountSection {
  id: AccountSectionId
  route: string
  /** khoá trong namespace `profile` */
  labelKey: string
  icon: LucideIcon
  group: AccountSectionGroup
}

/** Các mục của khu Tài khoản — dùng cho menu desktop, tổng quan mobile và thanh trên trang con */
export const ACCOUNT_SECTIONS: AccountSection[] = [
  { id: 'info', route: ROUTE.CLIENT_PROFILE_INFO, labelKey: 'profile.account.menu.info', icon: User, group: 'account' },
  { id: 'history', route: ROUTE.CLIENT_PROFILE_HISTORY, labelKey: 'profile.account.menu.history', icon: Receipt, group: 'shopping' },
  { id: 'notifications', route: ROUTE.CLIENT_PROFILE_NOTIFICATIONS, labelKey: 'profile.account.menu.notifications', icon: Bell, group: 'shopping' },
  { id: 'loyalty-point', route: ROUTE.CLIENT_PROFILE_LOYALTY_POINT, labelKey: 'profile.account.menu.loyaltyPoint', icon: Star, group: 'wallet' },
  { id: 'coin', route: ROUTE.CLIENT_PROFILE_COIN, labelKey: 'profile.account.menu.coin', icon: Coins, group: 'wallet' },
  { id: 'gift-card', route: ROUTE.CLIENT_PROFILE_GIFT_CARD, labelKey: 'profile.account.menu.giftCard', icon: Gift, group: 'wallet' },
]

export const ACCOUNT_GROUPS: AccountSectionGroup[] = ['account', 'shopping', 'wallet']

/** Mục ứng với đường dẫn; trang tổng quan `/profile` không thuộc mục nào */
export const getAccountSection = (pathname: string): AccountSection | undefined =>
  ACCOUNT_SECTIONS.find(
    (section) => pathname === section.route || pathname.startsWith(`${section.route}/`),
  )
