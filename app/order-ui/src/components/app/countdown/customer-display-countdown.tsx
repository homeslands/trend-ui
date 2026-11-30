import { useEffect, useState } from 'react'
import moment from 'moment'
import { useTranslation } from 'react-i18next'

import { usePaymentMethodStore } from '@/stores'

/** Cửa sổ thanh toán của một đơn, tính từ `createdAt`. */
export const PAYMENT_WINDOW_SECONDS = 900

interface CustomerDisplayCountdownProps {
    createdAt: string | undefined
    setIsExpired: (value: boolean) => void
}

export default function CustomerDisplayCountdown({ createdAt, setIsExpired }: CustomerDisplayCountdownProps) {
    const { t } = useTranslation('menu')
    const [timeRemainingInSec, setTimeRemainingInSec] = useState<number>(0)
    const [minutes, setMinutes] = useState(Math.floor(timeRemainingInSec / 60))
    const [seconds, setSeconds] = useState(timeRemainingInSec % 60)
    const { clearStore } = usePaymentMethodStore()

    useEffect(() => {
        let timerInterval: NodeJS.Timeout | null = null;

        if (createdAt) {
            timerInterval = setInterval(() => {
                const createTime = moment(createdAt);
                const now = moment();
                const timePassed = now.diff(createTime, 'seconds');
                const remainingTime = PAYMENT_WINDOW_SECONDS - timePassed;

                if (remainingTime <= 0) {
                    setTimeRemainingInSec(0);
                    setIsExpired(true);
                    clearStore();
                    if (timerInterval) clearInterval(timerInterval);
                } else {
                    setTimeRemainingInSec(remainingTime);
                }
            }, 1000);
        }

        return () => {
            if (timerInterval) clearInterval(timerInterval);
        };
    }, [createdAt, clearStore, setIsExpired]);


    useEffect(() => {
        setMinutes(Math.floor(timeRemainingInSec / 60))
        setSeconds(timeRemainingInSec % 60)
    }, [timeRemainingInSec])

    return (
        // Băng đếm ngược của màn hình phụ chỉ có ~284px bề ngang ở 1024x600 ngang
        // (cột phải 328 - border-2 4 - p-3 24 - p-2 16). Chuỗi đầy đủ
        // "Thời gian thanh toán còn lại: 09:45" đo ~341px ở cỡ 20px nên bị ngắt làm hai
        // dòng, cao thêm ~28px — đúng phần chiều cao mà ảnh QR cần để giữ sàn 180px.
        // Vì vậy dùng khóa rút gọn riêng cho màn phụ (component này chỉ được page.tsx
        // của màn phụ dùng) và khóa một dòng: nếu chuỗi dịch nào đó vẫn dài quá thì nó
        // tràn NGANG, thấy ngay từ ảnh chụp đầu tiên, chứ không âm thầm cao thêm.
        <div className="flex justify-center p-2 text-xl text-white whitespace-nowrap rounded-lg bg-primary">
            {t('paymentMethod.timeRemainingShort')}{minutes}:{seconds < 10 ? `0${seconds}` : seconds}
        </div>
    )
}
