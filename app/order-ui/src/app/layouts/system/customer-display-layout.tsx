import { useEffect } from 'react'
import { Outlet } from 'react-router-dom'

import { useThemeStore } from '@/stores'

export default function CustomerDisplayLayout() {
  const { theme } = useThemeStore()

  // Màn hình phụ luôn chạy nền sáng, bất kể nhân viên đang để app ở theme nào.
  // Theme là thiết lập chung cho cả app và lưu ở localStorage, nên một cú bật dark
  // trong settings của thu ngân sẽ kéo theo cả cửa sổ màn phụ. Quầy thường nhiều ánh
  // sáng, và mã QR trên nền trắng quét nhạy hơn.
  useEffect(() => {
    const root = window.document.documentElement

    const forceLight = () => {
      if (root.classList.contains('dark') || !root.classList.contains('light')) {
        root.classList.remove('dark')
        root.classList.add('light')
      }
    }

    forceLight()

    // `ThemeProvider` bọc quanh toàn bộ router (xem App.tsx) và có effect riêng ghi
    // class lên `documentElement` theo `theme` trong store. Effect của React chạy
    // theo thứ tự CON TRƯỚC CHA khi mount — nghĩa là effect ở component con
    // (layout này) chạy xong trước, rồi effect của `ThemeProvider` (cha) mới chạy và
    // ghi đè lại đúng lúc cửa sổ màn phụ vừa mở, xóa sạch việc ép sáng ở trên.
    // Vì vậy phải canh bằng MutationObserver: bất cứ lần nào class bị ghi đè trong
    // lúc route này còn mount, kể cả bởi ThemeProvider, đều bị kéo lại về light ngay.
    // Thứ tự này được khóa bằng test: `__tests__/customer-display-layout.test.tsx`.
    const observer = new MutationObserver(forceLight)
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })

    // Khôi phục theo store khi rời route: class nằm trên `documentElement` nên nếu
    // không trả lại, cả app sẽ kẹt ở nền sáng cho tới lần đổi theme kế tiếp.
    //
    // Lưu ý (đã có từ trước, không phải lỗi mới): `theme` ở cửa sổ màn phụ bị đóng băng
    // tại lúc load. `theme.store.ts` dùng `persist` nhưng không nghe sự kiện `storage`,
    // nên nếu thu ngân đổi theme ở cửa sổ khác trong lúc màn phụ đang mở, giá trị khôi
    // phục ở đây là giá trị CŨ. Trên máy quầy màn phụ là cửa sổ riêng và không ai điều
    // hướng ra khỏi route này nên hầu như không thấy được.
    return () => {
      observer.disconnect()
      root.classList.remove('light', 'dark')
      // `classList.add('')` ném InvalidCharacterError. `theme` có kiểu `string` và tới
      // từ localStorage đã rehydrate, nên nó có thể là chuỗi rỗng hoặc rác. Chỉ có đúng
      // hai giá trị hợp lệ, ép về đúng hai giá trị đó.
      root.classList.add(theme === 'dark' ? 'dark' : 'light')
    }
  }, [theme])

  // Layout không có header, sidebar, chỉ hiển thị nội dung trần
  return <Outlet />
}
