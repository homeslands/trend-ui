import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'
import { PRODUCT_FLAGS, type ProductFlag } from '@/utils'

const FLAG_KEYS: Record<ProductFlag, string> = {
  noPrice: 'product.listFlagNoPrice',
  noImage: 'product.listFlagNoImage',
  isLimit: 'product.listFlagIsLimit',
  isTopSell: 'product.listFlagIsTopSell',
  isNew: 'product.listFlagIsNew',
  isCombo: 'product.listFlagIsCombo',
  isGift: 'product.listFlagIsGift',
  isCustomPrice: 'product.listFlagIsCustomPrice',
}

// Nhãn "thiếu" → viền đứt màu destructive
const WARN_FLAGS: ProductFlag[] = ['noPrice', 'noImage']

const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

// w-0 + min-w-full: hàng chip không góp bề rộng nội dung lên cha (kể cả cha display:table
// như ScrollArea ở /system/product) → cuộn ngang bên trong thay vì nới rộng trang
const rowClass = 'flex w-0 min-w-full gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:thin]'
const labelClass = 'mr-0.5 flex-none self-center text-xs text-muted-foreground'
const chipBase =
  'flex-none whitespace-nowrap rounded-full border px-3 py-1 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'

function Chip({
  label,
  count,
  pressed,
  onClick,
  className,
  countClassName,
}: {
  label: string
  count: number
  pressed: boolean
  onClick: () => void
  className: string
  countClassName: string
}) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} className={cn(chipBase, className)}>
      {label}{' '}
      <span className={cn('ml-0.5 tabular-nums', countClassName)}>{count}</span>
    </button>
  )
}

type Props = {
  catalogs: { slug: string; name: string; count: number }[]
  catalogAllCount: number
  selectedCatalog: string | null
  onCatalogChange: (slug: string | null) => void
  flagCounts: Record<ProductFlag, number>
  selectedFlags: ProductFlag[]
  onFlagToggle: (flag: ProductFlag) => void
}

export function ProductListFilters({
  catalogs,
  catalogAllCount,
  selectedCatalog,
  onCatalogChange,
  flagCounts,
  selectedFlags,
  onFlagToggle,
}: Props) {
  const { t } = useTranslation(['product'])

  const catalogChip = (pressed: boolean) =>
    pressed
      ? { className: 'border-foreground bg-foreground text-background', countClassName: 'opacity-70' }
      : { className: 'bg-background hover:bg-muted', countClassName: 'text-muted-foreground' }

  const flagChip = (flag: ProductFlag, pressed: boolean) => {
    if (WARN_FLAGS.includes(flag)) {
      return pressed
        ? { className: 'border-destructive bg-destructive/10 text-destructive', countClassName: '' }
        : {
            className: 'border-dashed border-destructive bg-background text-destructive hover:bg-destructive/5',
            countClassName: '',
          }
    }
    return pressed
      ? { className: 'border-primary bg-primary/15 text-foreground', countClassName: 'opacity-70' }
      : { className: 'bg-background hover:bg-muted', countClassName: 'text-muted-foreground' }
  }

  // Nhãn có số 0 và chưa chọn thì ẩn
  const visibleFlags = PRODUCT_FLAGS.filter(
    (f) => flagCounts[f] > 0 || selectedFlags.includes(f),
  )

  return (
    <>
      {catalogs.length > 0 && (
        <div className={rowClass}>
          <span className={labelClass} aria-hidden>
            {t('product.listCatalogLabel')}
          </span>
          <div role="group" aria-label={t('product.listCatalogLabel')} className="flex gap-1.5">
            <Chip
              label={t('product.listCatalogAll')}
              count={catalogAllCount}
              pressed={selectedCatalog === null}
              onClick={() => onCatalogChange(null)}
              {...catalogChip(selectedCatalog === null)}
            />
            {catalogs.map((c) => (
              <Chip
                key={c.slug}
                label={capitalize(c.name)}
                count={c.count}
                pressed={selectedCatalog === c.slug}
                onClick={() => onCatalogChange(c.slug)}
                {...catalogChip(selectedCatalog === c.slug)}
              />
            ))}
          </div>
        </div>
      )}
      {visibleFlags.length > 0 && (
        <div className={rowClass}>
          <span className={labelClass} aria-hidden>
            {t('product.listFilterLabel')}
          </span>
          <div role="group" aria-label={t('product.listFilterAria')} className="flex gap-1.5">
            {visibleFlags.map((f) => {
              const pressed = selectedFlags.includes(f)
              return (
                <Chip
                  key={f}
                  label={t(FLAG_KEYS[f])}
                  count={flagCounts[f]}
                  pressed={pressed}
                  onClick={() => onFlagToggle(f)}
                  {...flagChip(f, pressed)}
                />
              )
            })}
          </div>
        </div>
      )}
    </>
  )
}
