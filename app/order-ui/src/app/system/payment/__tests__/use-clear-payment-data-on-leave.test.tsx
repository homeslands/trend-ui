import { StrictMode } from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

import { useOrderFlowStore, OrderFlowStep } from '@/stores'
import { PaymentMethod } from '@/constants'
import { useClearPaymentDataOnLeave } from '../use-clear-payment-data-on-leave'

describe('useClearPaymentDataOnLeave', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useOrderFlowStore.getState().clearAllData()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('xoá phiên thanh toán khi thu ngân rời trang lúc đơn chưa trả xong', () => {
    useOrderFlowStore.getState().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    const { unmount } = renderHook(() => useClearPaymentDataOnLeave())

    unmount()
    vi.runAllTimers()

    expect(useOrderFlowStore.getState().paymentData).toBeNull()
    expect(useOrderFlowStore.getState().currentStep).toBe(OrderFlowStep.ORDERING)
  })

  it('không xoá nhầm khi StrictMode gọi lại effect ở dev', () => {
    useOrderFlowStore.getState().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)

    renderHook(() => useClearPaymentDataOnLeave(), { wrapper: StrictMode })
    vi.runAllTimers()

    expect(useOrderFlowStore.getState().paymentData?.orderSlug).toBe('order-a')
    expect(useOrderFlowStore.getState().currentStep).toBe(OrderFlowStep.PAYMENT)
  })

  it('không làm gì khi phiên thanh toán đã được xoá lúc trả tiền xong', () => {
    // Luồng CASH/POINT gọi clearPaymentData() rồi mới điều hướng, nên tới lúc unmount
    // paymentData đã null; hook không được đụng vào bước hiện tại của luồng kế tiếp.
    useOrderFlowStore.getState().setCurrentStep(OrderFlowStep.UPDATING)
    const { unmount } = renderHook(() => useClearPaymentDataOnLeave())

    unmount()
    vi.runAllTimers()

    expect(useOrderFlowStore.getState().paymentData).toBeNull()
    expect(useOrderFlowStore.getState().currentStep).toBe(OrderFlowStep.UPDATING)
  })

  it('xoá phiên thanh toán khi cửa sổ thu ngân bị đóng giữa chừng', () => {
    useOrderFlowStore.getState().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    renderHook(() => useClearPaymentDataOnLeave())

    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })

    expect(useOrderFlowStore.getState().paymentData).toBeNull()
    expect(useOrderFlowStore.getState().currentStep).toBe(OrderFlowStep.ORDERING)
  })

  it('gỡ listener pagehide khi rời trang', () => {
    const removeEventListener = vi.spyOn(window, 'removeEventListener')
    const { unmount } = renderHook(() => useClearPaymentDataOnLeave())

    unmount()

    expect(removeEventListener).toHaveBeenCalledWith('pagehide', expect.any(Function))
    removeEventListener.mockRestore()
  })

  it('không xoá phiên của đơn khác đã được mở sau đó', () => {
    useOrderFlowStore.getState().initializePayment('order-a', PaymentMethod.BANK_TRANSFER)
    const { unmount } = renderHook(() => useClearPaymentDataOnLeave())

    unmount()
    // Màn thanh toán của đơn B kịp khởi tạo trước khi macrotask dọn dẹp của đơn A chạy.
    useOrderFlowStore.getState().initializePayment('order-b', PaymentMethod.BANK_TRANSFER)
    vi.runAllTimers()

    expect(useOrderFlowStore.getState().paymentData?.orderSlug).toBe('order-b')
    expect(useOrderFlowStore.getState().currentStep).toBe(OrderFlowStep.PAYMENT)
  })
})
