import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'

import {
  useCustomerDisplaySignalStore,
  useOrderFlowStore,
  usePaymentMethodStore,
} from '@/stores'
import { PaymentMethod } from '@/constants'
import { useCustomerDisplaySync } from '../use-customer-display-sync'

describe('useCustomerDisplaySync', () => {
  let rehydrateOrderFlow: ReturnType<typeof vi.spyOn>
  let rehydratePaymentMethod: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    useOrderFlowStore.getState().clearAllData()
    rehydrateOrderFlow = vi
      .spyOn(useOrderFlowStore.persist, 'rehydrate')
      .mockResolvedValue(undefined)
    rehydratePaymentMethod = vi
      .spyOn(usePaymentMethodStore.persist, 'rehydrate')
      .mockResolvedValue(undefined)
  })

  afterEach(() => {
    rehydrateOrderFlow.mockRestore()
    rehydratePaymentMethod.mockRestore()
  })

  function fireStorage(key: string | null) {
    window.dispatchEvent(new StorageEvent('storage', { key }))
  }

  it('nạp lại state khi cửa sổ thu ngân ghi order-flow-store', () => {
    renderHook(() => useCustomerDisplaySync())

    fireStorage('order-flow-store')

    expect(rehydrateOrderFlow).toHaveBeenCalledTimes(1)
  })

  it('xoá sạch dữ liệu khi cửa sổ khác gọi localStorage.clear()', () => {
    useOrderFlowStore.getState().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    renderHook(() => useCustomerDisplaySync())

    fireStorage(null)

    expect(useOrderFlowStore.getState().paymentData).toBeNull()
    expect(rehydrateOrderFlow).not.toHaveBeenCalled()
  })

  it('bỏ qua thay đổi của khoá không liên quan', () => {
    renderHook(() => useCustomerDisplaySync())

    fireStorage('auth-storage')

    expect(rehydrateOrderFlow).not.toHaveBeenCalled()
    expect(rehydratePaymentMethod).not.toHaveBeenCalled()
  })

  it('nạp lại cờ soát khi thu ngân bấm ở cửa sổ kia', () => {
    const rehydrateReveal = vi
      .spyOn(useCustomerDisplaySignalStore.persist, 'rehydrate')
      .mockResolvedValue(undefined)
    renderHook(() => useCustomerDisplaySync())

    fireStorage('customer-display-signal')

    expect(rehydrateReveal).toHaveBeenCalledTimes(1)
    rehydrateReveal.mockRestore()
  })

  it('đăng xuất thì che lại luôn, không để hé qua ca sau', () => {
    useCustomerDisplaySignalStore.getState().reveal()
    renderHook(() => useCustomerDisplaySync())

    fireStorage(null)

    expect(useCustomerDisplaySignalStore.getState().revealUntil).toBeNull()
  })

  it('gỡ listener khi rời trang', () => {
    const { unmount } = renderHook(() => useCustomerDisplaySync())

    unmount()
    fireStorage('order-flow-store')

    expect(rehydrateOrderFlow).not.toHaveBeenCalled()
  })
})
