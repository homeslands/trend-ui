import { useState } from 'react'
import moment from 'moment'
import { useTranslation } from 'react-i18next'
import { Check, Copy, Info } from 'lucide-react'

import { LogoIcon } from '@/assets/images'
import { Button, Checkbox, Progress } from '@/components/ui'
import { VOUCHER_TYPE } from '@/constants'
import { cn } from '@/lib/utils'
import { IVoucher } from '@/types'
import { formatCurrency } from '@/utils'

/**
 * Hai kiểu chọn đang có trong các sheet voucher:
 * - `checkbox`: tick chọn rồi bấm "Hoàn tất" ở chân sheet (giỏ khách, màn thanh toán)
 * - `toggle`: bấm là áp / bỏ ngay (giỏ nhân viên, sửa đơn)
 */
export type VoucherTicketSelection =
  | { mode: 'checkbox'; checked: boolean; onCheckedChange: (checked: boolean) => void }
  | { mode: 'toggle'; onToggle: () => void }

interface IVoucherTicketCardProps {
  voucher: IVoucher
  isValid: boolean
  /** Lý do không dùng được (đỏ); rỗng nếu dùng được */
  errorMessage?: string
  /** Gợi ý sửa đơn để dùng được voucher */
  hint?: string
  /** Đang chọn / đang áp — viền và chữ "Đã chọn" */
  isSelected: boolean
  /** Voucher đang áp trên đơn: vẫn cho chọn dù đã hết lượt */
  isCurrentlyApplied?: boolean
  /** slug sản phẩm trong đơn — món áp dụng trùng thì in đậm và xếp lên đầu */
  cartProductSlugs?: Set<string>
  usageFrequencyText?: string
  onCopyCode: (code: string) => void
  selection: VoucherTicketSelection
}

/**
 * Thẻ voucher dạng vé dọc dùng chung cho mọi sheet chọn voucher: phần trên (giá trị, tên,
 * hiệu lực, lượt còn lại) · đường răng cưa có hai vết khuyết · phần dưới (mã, điều kiện, chọn).
 * Nền kem, mộc TREND in chìm ở góc.
 */
export default function VoucherTicketCard({
  voucher,
  isValid,
  errorMessage = '',
  hint,
  isSelected,
  isCurrentlyApplied = false,
  cartProductSlugs,
  usageFrequencyText,
  onCopyCode,
  selection,
}: IVoucherTicketCardProps) {
  const { t } = useTranslation('voucher')
  const [isConditionOpen, setIsConditionOpen] = useState(false)

  const isOutOfStockError = errorMessage === t('voucher.outOfStock')
  const isSelectedButInvalid = isSelected && !isValid
  const canSelect = (isValid && voucher.remainingUsage > 0) || isCurrentlyApplied
  const isDimmed = !isValid && !isCurrentlyApplied
  const usagePercentage = voucher.maxUsage > 0 ? Math.round((voucher.remainingUsage / voucher.maxUsage) * 100) : 0
  const isSamePrice = voucher.type === VOUCHER_TYPE.SAME_PRICE_PRODUCT
  const valueText = voucher.type === VOUCHER_TYPE.PERCENT_ORDER ? `${voucher.value}%` : formatCurrency(voucher.value)
  const valueCaption = isSamePrice ? t('voucher.samePriceShort') : t('voucher.discountShort')
  const endMoment = moment.utc(voucher.endDate).local()
  const notchBorderClass = isSelected
    ? isSelectedButInvalid
      ? 'border-2 border-destructive'
      : 'border-2 border-amber-600'
    : ''
  // id = slug: các test hiện có của sheet bấm vào `#<slug>`
  const checkboxId = voucher.slug
  const isCheckbox = selection.mode === 'checkbox'

  // Món áp dụng: món có trong đơn lên đầu và in đậm
  const voucherProducts = [...(voucher.voucherProducts ?? [])].sort(
    (a, b) =>
      Number(!!cartProductSlugs?.has(b.product.slug)) - Number(!!cartProductSlugs?.has(a.product.slug)),
  )

  const expiryText = () => {
    const diff = moment.duration(endMoment.diff(moment()))
    if (diff.asSeconds() <= 0) return t('voucher.expiresInHoursMinutes', { hours: 0, minutes: 0 })
    if (diff.asHours() < 24) {
      return t('voucher.expiresInHoursMinutes', {
        hours: Math.floor(diff.asHours()),
        minutes: Math.floor(diff.asMinutes()) % 60,
      })
    }
    // Từ 24h trở lên: chỉ ghi số ngày — giờ phút lẻ không giúp gì khi còn nhiều ngày
    return t('voucher.expiresInDays', { days: Math.floor(diff.asDays()) })
  }

  // Nội dung phần trên; kiểu checkbox thì cả phần này là nhãn của ô chọn (bấm vào là chọn)
  const topContent = (
    <>
      <span className={cn('flex flex-wrap gap-x-1.5 items-baseline', isDimmed ? 'text-muted-foreground' : 'text-amber-800 dark:text-amber-300')}>
        {isSamePrice && <span className="text-base font-bold">{valueCaption}</span>}
        <span className="text-2xl font-extrabold tracking-tight">{valueText}</span>
        {!isSamePrice && <span className="text-xl font-bold">{valueCaption}</span>}
      </span>
      <span className="text-sm font-medium break-words text-foreground">{voucher.title}</span>
      <span className="text-xs text-muted-foreground">
        {t('voucher.validUntil', { date: endMoment.format('DD/MM/YYYY HH:mm') })}
        <span className={isDimmed ? '' : 'text-amber-700 dark:text-amber-400'}> · {expiryText()}</span>
      </span>
      <span className="text-xs text-muted-foreground">
        {t('voucher.minOrderShort', { value: formatCurrency(voucher.minOrderValue) })}
      </span>
      <span className="flex gap-2 items-center mt-1">
        {isOutOfStockError ? (
          <span className="text-xs text-destructive">{t('voucher.outOfStock')}</span>
        ) : (
          <>
            <Progress value={usagePercentage} className="flex-1 h-1.5 bg-amber-100 dark:bg-amber-900" />
            <span className="text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
              {t('voucher.remainingShort', { percent: usagePercentage })}
            </span>
          </>
        )}
      </span>
      {errorMessage && !isOutOfStockError && <span className="text-xs text-destructive">{errorMessage}</span>}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </>
  )

  const topClass = 'flex relative flex-col gap-1 px-5 pt-4 pb-3'

  return (
    <div
      data-testid="voucher-ticket-card"
      className={cn(
        'overflow-hidden relative rounded-lg transition-colors',
        'has-[[role=checkbox]:focus-visible]:ring-2 has-[[role=checkbox]:focus-visible]:ring-inset has-[[role=checkbox]:focus-visible]:ring-amber-600',
        isDimmed ? 'bg-muted/60 opacity-70' : 'bg-amber-50 dark:bg-amber-950/40',
        isSelected && (isSelectedButInvalid ? 'ring-2 ring-inset ring-destructive' : 'ring-2 ring-inset ring-amber-600'),
      )}
    >
      {/* Mộc TREND in chìm ở góc trên phải như dấu đóng tràn mép */}
      <div
        aria-hidden="true"
        className="flex absolute -top-10 -right-8 justify-center items-center w-52 h-52 rounded-full border-4 border-amber-800 opacity-[0.06] -rotate-[15deg] pointer-events-none select-none dark:border-amber-300"
      >
        <div className="flex justify-center items-center w-44 h-44 rounded-full border-2 border-dashed border-amber-800 dark:border-amber-300">
          <img src={LogoIcon} alt="" className="object-contain w-40 h-40 mix-blend-multiply" />
        </div>
      </div>

      {selection.mode === 'checkbox' && (
        <Checkbox
          id={checkboxId}
          checked={selection.checked}
          onCheckedChange={(checked) => selection.onCheckedChange(checked === true)}
          disabled={!canSelect}
          aria-label={voucher.title}
          className="sr-only"
        />
      )}

      {isCheckbox ? (
        <label htmlFor={checkboxId} className={cn(topClass, canSelect ? 'cursor-pointer' : 'cursor-not-allowed')}>
          {topContent}
        </label>
      ) : (
        <div className={topClass}>{topContent}</div>
      )}

      {/* Đường răng cưa + hai vết khuyết ở mép trái / phải; khi chọn, vết khuyết có viền cùng màu
          viền thẻ để viền chạy vòng theo vết khuyết thay vì bị đứt */}
      <div className="relative mx-5 border-t-2 border-dashed border-amber-300/80 dark:border-amber-800" aria-hidden="true">
        <span className={cn('absolute -left-7 -top-[9px] w-4 h-4 rounded-full bg-background', notchBorderClass)} />
        <span className={cn('absolute -right-7 -top-[9px] w-4 h-4 rounded-full bg-background', notchBorderClass)} />
      </div>

      <div className="flex relative gap-2 items-center px-5 py-2">
        <span className="inline-flex gap-1 items-center text-xs text-muted-foreground">
          {t('voucher.code')}:
          <span className="font-semibold tracking-wide text-foreground">{voucher.code}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="w-6 h-6 hover:bg-amber-100"
            aria-label={t('voucher.copyCode')}
            title={t('voucher.copyCode')}
            onClick={() => onCopyCode(voucher.code)}
          >
            <Copy className="w-3.5 h-3.5 text-amber-700" />
          </Button>
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={isConditionOpen}
          className="gap-1 px-1.5 h-7 text-xs font-normal text-muted-foreground hover:bg-amber-100"
          onClick={() => setIsConditionOpen((open) => !open)}
        >
          {t('voucher.condition')}
          <Info className="w-3.5 h-3.5" />
        </Button>
        <div className="flex-1" />

        {selection.mode === 'checkbox' ? (
          <label
            htmlFor={checkboxId}
            className={cn(
              'inline-flex gap-1 items-center text-sm font-semibold underline underline-offset-4',
              !canSelect
                ? 'no-underline cursor-not-allowed text-muted-foreground'
                : isSelected
                  ? 'cursor-pointer text-amber-800 dark:text-amber-300'
                  : 'cursor-pointer text-amber-700 dark:text-amber-400',
            )}
          >
            {!canSelect ? (
              t('voucher.cardUnavailable')
            ) : isSelected ? (
              <>
                <Check className="w-4 h-4" />
                {t('voucher.cardSelected')}
              </>
            ) : (
              t('voucher.cardSelect')
            )}
          </label>
        ) : isSelected ? (
          // Đang áp: luôn cho bỏ, kể cả khi voucher đã thành không hợp lệ
          <button
            type="button"
            onClick={selection.onToggle}
            className="text-sm font-semibold underline underline-offset-4 text-destructive"
          >
            {t('voucher.remove')}
          </button>
        ) : canSelect ? (
          <button
            type="button"
            onClick={selection.onToggle}
            className="text-sm font-semibold text-amber-700 underline underline-offset-4 dark:text-amber-400"
          >
            {t('voucher.use')}
          </button>
        ) : (
          <span className="text-sm font-semibold text-muted-foreground">{t('voucher.cardUnavailable')}</span>
        )}
      </div>

      {isConditionOpen && (
        <ul className="flex relative flex-col gap-1 px-5 pb-3 pl-9 text-xs list-disc text-muted-foreground">
          {voucher.isVerificationIdentity && <li>{t('voucher.needVerifyIdentity')}</li>}
          {voucher.numberOfUsagePerUser && (
            <li>
              {t('voucher.numberOfUsagePerUser')}: {voucher.numberOfUsagePerUser}
            </li>
          )}
          {voucher.maxItems && voucher.maxItems > 0 && <li>{t('voucher.maxItemsDetail', { value: voucher.maxItems })}</li>}
          {usageFrequencyText && (
            <li>
              {t('voucher.usageFrequencyUnit')}: {usageFrequencyText}
            </li>
          )}
          {voucherProducts.length > 0 && (
            <li>
              {t('voucher.products')}:{' '}
              {voucherProducts.map((vp, index) => (
                <span key={vp.product.slug}>
                  <span className={cartProductSlugs?.has(vp.product.slug) ? 'font-semibold text-foreground' : ''}>
                    {vp.product.name}
                  </span>
                  {index < voucherProducts.length - 1 && ', '}
                </span>
              ))}
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
