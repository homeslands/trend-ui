import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { ThemeProvider } from '@/components/app/theme-provider'
import { useThemeStore } from '@/stores'

import CustomerDisplayLayout from '../customer-display-layout'

/**
 * Đây là ngoại lệ duy nhất của quy tắc "không test layout" trong kế hoạch này: nó không
 * khẳng định chuỗi class Tailwind hay kích thước gì cả, nó khẳng định TRẠNG THÁI CLASS
 * TRÊN DOM — thứ jsdom mô phỏng đầy đủ (kể cả `MutationObserver`).
 *
 * Lý do phải có: `MutationObserver` trong `customer-display-layout.tsx` tồn tại chỉ vì
 * effect của React chạy CON TRƯỚC CHA, nên `ThemeProvider` (cha) ghi đè class ngay sau
 * khi layout (con) vừa ép sáng. Nếu ai đó đổi `ThemeProvider` sang `useLayoutEffect`
 * hoặc ghi class ngay trong lúc render, hành vi đổi mà không có gì báo.
 */
function renderLayout() {
    return render(
        // ThemeProvider phải là CHA để tái hiện đúng thứ tự effect ở App.tsx.
        <ThemeProvider>
            <MemoryRouter initialEntries={['/']}>
                <Routes>
                    <Route element={<CustomerDisplayLayout />}>
                        <Route path="/" element={<div>customer display</div>} />
                    </Route>
                </Routes>
            </MemoryRouter>
        </ThemeProvider>,
    )
}

describe('CustomerDisplayLayout - ghim nền sáng', () => {
    beforeEach(() => {
        document.documentElement.classList.remove('light', 'dark')
    })

    afterEach(() => {
        useThemeStore.setState({ theme: 'light' })
        document.documentElement.classList.remove('light', 'dark')
    })

    it('giữ class light dù ThemeProvider (cha) ghi dark sau khi layout (con) đã ép sáng', async () => {
        useThemeStore.setState({ theme: 'dark' })

        const { unmount } = renderLayout()

        await waitFor(() => {
            expect(document.documentElement.classList.contains('light')).toBe(true)
        })
        expect(document.documentElement.classList.contains('dark')).toBe(false)

        // Rời route thì trả lại theme thật của store, nếu không cả app kẹt ở nền sáng.
        unmount()

        expect(document.documentElement.classList.contains('dark')).toBe(true)
        expect(document.documentElement.classList.contains('light')).toBe(false)
    })

    it('không ném lỗi khi theme trong store là chuỗi rỗng, và rơi về light', async () => {
        // `theme` có kiểu `string` và tới từ localStorage đã rehydrate; `classList.add('')`
        // ném InvalidCharacterError. Test này dựng layout KHÔNG có ThemeProvider bọc ngoài
        // vì `ThemeProvider` cũng gọi `classList.add(theme)` trần và cũng ném với chuỗi
        // rỗng — đó là lỗi riêng của tệp đó, không phải thứ layout này chịu trách nhiệm.
        useThemeStore.setState({ theme: '' })

        const { unmount } = render(
            <MemoryRouter initialEntries={['/']}>
                <Routes>
                    <Route element={<CustomerDisplayLayout />}>
                        <Route path="/" element={<div>customer display</div>} />
                    </Route>
                </Routes>
            </MemoryRouter>,
        )

        await waitFor(() => {
            expect(document.documentElement.classList.contains('light')).toBe(true)
        })

        expect(() => unmount()).not.toThrow()
        expect(document.documentElement.classList.contains('light')).toBe(true)
        expect(document.documentElement.classList.contains('dark')).toBe(false)
    })
})
