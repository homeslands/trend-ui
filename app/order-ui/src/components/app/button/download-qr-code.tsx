import { Button } from "@/components/ui";
import { downloadQrCode } from "@/utils";
import { useTranslation } from "react-i18next";
import { useState, type ReactNode } from "react";

interface IDownloadQrCodeProps {
    qrCode: string | null
    slug: string | null
    // Mặc định giữ nút như cũ (trang thanh toán của khách). Màn thanh toán nhân viên truyền
    // kiểu viền + nhãn ngắn để đứng đều hàng với các nút Xuất / In QR.
    variant?: 'default' | 'outline'
    className?: string
    label?: ReactNode
}

export default function DownloadQrCode({ qrCode, slug, variant = 'default', className = 'w-fit', label }: IDownloadQrCodeProps) {
    const { t } = useTranslation(['menu'])
    const { t: tCommon } = useTranslation(['common'])
    const [isDownloading, setIsDownloading] = useState(false)

    const handleDownloadQR = async () => {
        if (!qrCode || !slug) return;

        setIsDownloading(true)
        try {
            await downloadQrCode(qrCode, `payment-qr-${slug}`)
        } catch {
            // Error đã được handle trong downloadQrCode utility
        } finally {
            setIsDownloading(false)
        }
    };
    return (
        <Button
            variant={variant}
            disabled={!qrCode || isDownloading}
            className={className}
            onClick={handleDownloadQR}
        >
            {isDownloading ? tCommon('common.loading') || 'Downloading...' : (label ?? t('paymentMethod.downloadQRCode'))}
        </Button>
    )
}