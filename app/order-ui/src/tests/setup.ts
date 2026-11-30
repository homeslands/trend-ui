import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

// Ghim múi giờ về giờ Việt Nam — nơi app được dùng — để test ngày giờ cho cùng kết quả
// trên máy dev (UTC+7) lẫn CI của GitHub (UTC). Trước đây khác múi giờ làm CI đỏ dù local
// xanh. Đặt trước mọi phép tính ngày giờ: Node đọc lại TZ khi biến môi trường này đổi.
process.env.TZ = 'Asia/Ho_Chi_Minh'

// jsdom doesn't implement ResizeObserver, but Radix primitives (e.g. Checkbox)
// use it internally. Stub it so components mounting those primitives don't
// crash in tests.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

// runs a clean after each test case (e.g. clearing jsdom)
afterEach(() => {
  cleanup()
})
