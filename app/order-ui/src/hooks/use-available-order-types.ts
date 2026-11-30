import { useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { useOrderFlowStore } from '@/stores'
import { OrderTypeEnum } from '@/types'
import { Role, SystemLockFeatureChild, SystemLockFeatureGroup, SystemLockFeatureType } from '@/constants'
import { useGetSystemFeatureFlagsByGroup } from './use-feature-lock'

export interface IAvailableOrderType {
  value: OrderTypeEnum
  label: string
}

/**
 * Các loại đơn nhân viên được chọn cho giỏ hiện tại (Tại quán / Mang đi / Giao hàng),
 * đã lọc theo cờ khoá tính năng và điều kiện giao hàng (chỉ khi chủ đơn là khách đã có
 * tài khoản). Tự chuyển giỏ sang loại đầu tiên nếu loại đang chọn bị khoá.
 * Dùng chung cho dropdown (OrderTypeSelect) và nút chọn (OrderTypeSegmented).
 */
export function useAvailableOrderTypes() {
  const { t } = useTranslation('menu')
  const { setOrderingType, getCartItems } = useOrderFlowStore()
  const { data: featuresSystemFlagsResponse } = useGetSystemFeatureFlagsByGroup(
    SystemLockFeatureGroup.ORDER,
  )

  const cartItems = getCartItems()

  // Chủ đơn là khách hàng thật (không phải khách mặc định)
  const isUserLoggedIn = useMemo(
    () => cartItems?.ownerRole === Role.CUSTOMER && cartItems?.ownerPhoneNumber !== 'default-customer',
    [cartItems?.ownerRole, cartItems?.ownerPhoneNumber],
  )

  const featureFlags = useMemo(
    () => featuresSystemFlagsResponse?.result || [],
    [featuresSystemFlagsResponse?.result],
  )

  // Khách đã đăng nhập → CREATE_PRIVATE, ngược lại → CREATE_PUBLIC
  const relevantParentFeature = useMemo(() => {
    const name = isUserLoggedIn ? SystemLockFeatureType.CREATE_PRIVATE : SystemLockFeatureType.CREATE_PUBLIC
    return featureFlags.find((parent) => parent.name === name)
  }, [featureFlags, isUserLoggedIn])

  const orderTypeLockStatus = useMemo(() => {
    const status: Record<string, boolean> = {}
    ;(relevantParentFeature?.children || []).forEach((child) => {
      status[child.name] = child.isLocked
    })
    return status
  }, [relevantParentFeature])

  const orderTypes = useMemo<IAvailableOrderType[]>(() => {
    const orderTypeToFeatureMap: Record<string, string> = {
      [OrderTypeEnum.AT_TABLE]: SystemLockFeatureChild.AT_TABLE,
      [OrderTypeEnum.TAKE_OUT]: SystemLockFeatureChild.TAKE_OUT,
      [OrderTypeEnum.DELIVERY]: SystemLockFeatureChild.DELIVERY,
    }

    const allTypes: IAvailableOrderType[] = [
      { value: OrderTypeEnum.AT_TABLE, label: t('menu.dineIn') },
      { value: OrderTypeEnum.TAKE_OUT, label: t('menu.takeAway') },
    ]

    // Giao hàng chỉ khi: chủ đơn là khách đã có tài khoản VÀ nhóm tính năng có DELIVERY
    const hasDeliveryInFeature = relevantParentFeature?.children?.some(
      (child) => child.name === SystemLockFeatureChild.DELIVERY,
    )
    if (isUserLoggedIn && hasDeliveryInFeature) {
      allTypes.push({ value: OrderTypeEnum.DELIVERY, label: t('menu.delivery') })
    }

    return allTypes.filter((type) => orderTypeLockStatus[orderTypeToFeatureMap[type.value]] !== true)
  }, [t, isUserLoggedIn, orderTypeLockStatus, relevantParentFeature])

  const selectedType = useMemo(() => {
    const currentType = orderTypes.find((type) => type.value === cartItems?.type)
    return currentType ?? orderTypes[0]
  }, [cartItems?.type, orderTypes])

  // Loại đang chọn không còn khả dụng (bị khoá / mất điều kiện) → chuyển sang loại đầu tiên
  useEffect(() => {
    const currentType = orderTypes.find((type) => type.value === cartItems?.type)
    if (!currentType && orderTypes.length > 0) {
      setOrderingType(orderTypes[0].value)
    }
  }, [orderTypes, cartItems?.type, setOrderingType])

  return {
    orderTypes,
    selectedType,
    selectOrderType: (value: OrderTypeEnum) => setOrderingType(value),
  }
}
