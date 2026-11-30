import { useEffect, useState } from 'react'
import moment from 'moment'
import { useTranslation } from 'react-i18next'
import { Clock } from 'lucide-react'

import { useIsMobile } from '@/hooks'
import { usePaymentMethodStore } from '@/stores'

interface OrderCountdownProps {
    createdAt: string | undefined
    setIsExpired: (value: boolean) => void
    // 'floating' (mặc định): khung nổi kéo thả như cũ. 'inline': nhãn gọn nằm trong dòng tiêu
    // (màn thanh toán nhân viên — khung nổi ở góc phải đè lên nút "Soát thông tin màn khách").
    variant?: 'floating' | 'inline'
}

export default function OrderCountdown({ createdAt, setIsExpired, variant = 'floating' }: OrderCountdownProps) {
    const { t } = useTranslation('menu')
    const [timeRemainingInSec, setTimeRemainingInSec] = useState<number>(0)
    const [minutes, setMinutes] = useState(Math.floor(timeRemainingInSec / 60))
    const [seconds, setSeconds] = useState(timeRemainingInSec % 60)
    const { clearStore } = usePaymentMethodStore()
    // Trạng thái và vị trí cho kéo thả
    const [isDragging, setIsDragging] = useState(false)
    const [position, setPosition] = useState({ x: window.innerWidth - 350, y: 100, })
    const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
    const isMobile = useIsMobile()

    useEffect(() => {
        let timerInterval: NodeJS.Timeout | null = null;

        if (createdAt) {
            timerInterval = setInterval(() => {
                const createTime = moment(createdAt);
                const now = moment();
                const timePassed = now.diff(createTime, 'seconds');
                const remainingTime = 900 - timePassed;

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

    const handleDragStart = (e: React.MouseEvent | React.TouchEvent) => {
        setIsDragging(true)
        if (isMobile) document.body.style.overflow = 'hidden'
        const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX
        const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY
        setDragStart({ x: clientX - position.x, y: clientY - position.y })
    }

    const handleDrag = (e: React.MouseEvent | React.TouchEvent) => {
        if (isDragging) {
            const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX
            const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY
            // Giới hạn vị trí trong phạm vi màn hình
            const maxX = window.innerWidth - 350 // 300 là width của box
            const maxY = window.innerHeight - 40
            const newX = Math.min(Math.max(clientX - dragStart.x, 0), maxX)
            const newY = Math.min(Math.max(clientY - dragStart.y, 0), maxY)

            setPosition({ x: newX, y: newY })
        }
    }

    const handleDragEnd = () => {
        setIsDragging(false)
        document.body.style.overflow = 'auto'
    }

    if (variant === 'inline') {
        return (
            <span
                role="timer"
                className="inline-flex gap-1.5 items-center px-3 h-9 text-sm font-semibold text-orange-800 whitespace-nowrap bg-orange-50 rounded-lg tabular-nums dark:bg-orange-950 dark:text-orange-200"
            >
                <Clock className="w-4 h-4" aria-hidden="true" />
                {t('paymentMethod.timeRemaining')}{minutes}:{seconds < 10 ? `0${seconds}` : seconds}
            </span>
        )
    }

    return (
        <div className="fixed z-50 py-2 w-[320px] flex justify-center text-white rounded-md shadow-lg bg-primary select-none cursor-pointer"
            style={{ left: position.x, top: position.y }}
            onMouseDown={handleDragStart}
            onMouseMove={handleDrag}
            onMouseUp={handleDragEnd}
            onTouchStart={handleDragStart}
            onTouchMove={handleDrag}
            onTouchEnd={handleDragEnd}>
            {t('paymentMethod.timeRemaining')}{minutes}:{seconds < 10 ? `0${seconds}` : seconds}
        </div>
    )
}