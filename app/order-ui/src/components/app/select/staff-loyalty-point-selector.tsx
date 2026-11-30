import { useEffect, useState } from "react"
import { Coins } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button, Label, Switch } from "@/components/ui"
import { useApplyLoyaltyPoint, useCancelReservationForOrder, useLoyaltyPoints } from "@/hooks"
import { LoyaltyPointInput } from "../input"

interface StaffLoyaltyPointSelectorProps {
    usedPoints: number
    orderSlug: string
    ownerSlug: string | null
    total: number
    onSuccess: () => void
}

export default function StaffLoyaltyPointSelector({ usedPoints, orderSlug, ownerSlug, total, onSuccess }: StaffLoyaltyPointSelectorProps) {
    const { t } = useTranslation('loyaltyPoint')
    const [error, setError] = useState<string | null>(null)
    const { data: loyaltyPoints } = useLoyaltyPoints(ownerSlug ?? '')

    const totalPoints = loyaltyPoints?.totalPoints ?? 0
    // Base total before applying points: current subtotal + already used points
    const baseOrderTotal = total + usedPoints
    const maxUsablePoints = Math.min(totalPoints, baseOrderTotal)

    const [useAllPoints, setUseAllPoints] = useState(false)
    const [isExpanded, setIsExpanded] = useState(false)
    const [pointsInput, setPointsInput] = useState(usedPoints)
    const { mutate: applyLoyaltyPoint } = useApplyLoyaltyPoint()
    const { mutate: cancelReservationForOrder } = useCancelReservationForOrder()

    // Sync local states when upstream usedPoints changes (e.g., voucher removed resets points to 0)
    useEffect(() => {
        setPointsInput(usedPoints)
        if (usedPoints === 0 && useAllPoints) {
            setUseAllPoints(false)
            setError(null)
        }
    }, [usedPoints, useAllPoints])

    const handleUseAllPointsToggle = (checked: boolean) => {
        setUseAllPoints(checked)
        if (checked) {
            // Apply maximum usable points when switch is on
            applyLoyaltyPoint({ orderSlug: orderSlug ?? '', pointsToUse: maxUsablePoints }, {
                onSuccess: () => {
                    onSuccess()
                }
            })
            setPointsInput(maxUsablePoints)
            setError(null)
        } else {
            // Reset to 0 when turning off use all points
            cancelReservationForOrder(orderSlug, {
                onSuccess: () => {
                    onSuccess()
                }
            })
            setPointsInput(0)
            setError(null)
        }
    }

    const handleCancelUsedPoints = () => {
        cancelReservationForOrder(orderSlug, {
            onSuccess: () => {
                onSuccess()
            }
        })
        setUseAllPoints(false)
        setPointsInput(0)
        setError(null)
    }

    // Một dòng gọn trong khung thanh toán: "Điểm tích lũy · khách có N điểm [Dùng điểm]".
    // Bấm mới mở phần nhập điểm — phần lớn đơn không dùng điểm nên không chiếm chỗ.
    return <div className="flex flex-col gap-3 px-5 py-3">
        <div className="flex gap-2.5 items-center">
            <Coins className="w-[18px] h-[18px] shrink-0 text-primary" aria-hidden="true" />
            <div className="flex flex-col flex-1 min-w-0 leading-tight">
                <span className="text-sm">{t('loyaltyPoint.title')}</span>
                <span className="text-xs text-muted-foreground">
                    {usedPoints > 0
                        ? t('loyaltyPoint.usedPointsShort', { points: usedPoints.toLocaleString() })
                        : t('loyaltyPoint.youHavePoints', { points: totalPoints.toLocaleString() })}
                </span>
            </div>
            {usedPoints > 0 ? (
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={handleCancelUsedPoints}>
                    {t('loyaltyPoint.removeUsedPoints')}
                </Button>
            ) : (
                totalPoints > 0 && (
                    <Button
                        variant="outline"
                        size="sm"
                        aria-expanded={isExpanded}
                        className="font-semibold border-primary text-primary hover:text-primary"
                        onClick={() => setIsExpanded((prev) => !prev)}
                    >
                        {isExpanded ? t('loyaltyPoint.collapse') : t('loyaltyPoint.usePoints')}
                    </Button>
                )
            )}
        </div>

        {isExpanded && usedPoints === 0 && (
            <div className="space-y-3">
                {maxUsablePoints < totalPoints && (
                    <p className="text-xs text-muted-foreground">
                        {t('loyaltyPoint.maximumCanBeUsed')}
                    </p>
                )}
                {/* Use All Points Switch */}
                <div className="flex justify-between items-center">
                    <Label htmlFor="use-all-switch" className="text-sm font-medium">
                        {t('loyaltyPoint.useAll')}
                    </Label>
                    <Switch
                        id="use-all-switch"
                        checked={useAllPoints}
                        onCheckedChange={handleUseAllPointsToggle}
                    />
                </div>

                {/* Conditional Controls - Only show when switch is off */}
                {!useAllPoints && (
                    <>
                        {/* Points Input */}
                        <div className="space-y-2">
                            <Label htmlFor="points-input" className="text-sm font-medium">
                                {t('loyaltyPoint.enterPointsToRedeem')}
                            </Label>
                            <div className='relative'>
                                <LoyaltyPointInput
                                    orderSlug={orderSlug}
                                    totalPoints={totalPoints}
                                    orderTotal={baseOrderTotal}
                                    value={pointsInput}
                                    onChange={(value) => {
                                        setPointsInput(value)
                                    }}
                                    placeholder={t('loyaltyPoint.enterPointsToRedeem')}
                                    onSuccess={onSuccess}
                                />
                            </div>
                            {error && <p className="text-xs text-destructive">{error}</p>}
                        </div>
                    </>
                )}
            </div>
        )}
        {/* Số điểm đã trừ hiện ở phần tổng tiền phía trên (dòng "Điểm tích lũy −…"), không lặp ở đây */}
    </div>
}