import { Outlet } from 'react-router-dom'
import { ClientFooter, BackToTop, BottomBarStatic } from './components'

/**
 * Khung app cho khu Tài khoản trên điện thoại: thanh trên do trang tự vẽ
 * ("Tài khoản" / "‹ Tài khoản"), thanh dưới luôn có để đi sang phần khác của app.
 */
export default function ClientProfileShell() {
    return (
        <div className="flex flex-col min-h-screen">
            <div className="flex-grow pb-[calc(5rem+env(safe-area-inset-bottom))]">
                <Outlet />
            </div>

            <ClientFooter />

            <BackToTop />

            <BottomBarStatic />
        </div>
    )
}
