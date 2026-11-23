import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Trash2 } from 'lucide-react'

import { Button, Checkbox, Switch } from '@/components/ui'
import { DeleteMenuItemDialog } from '@/components/app/dialog'
import { ProductImage } from '@/assets/images'
import { publicFileURL } from '@/constants'
import { useUpdateMenuItem } from '@/hooks'
import { cn } from '@/lib/utils'
import { IMenuItem } from '@/types'
import { showToast } from '@/utils'
import {
  MenuStockState,
  getMenuItemPriceLabel,
  getMenuItemStockState,
  hasProduct,
  menuHasItem,
  mergeUpdatedMenuItem,
} from '@/utils/menu-detail'

import { StockEditPopover, StockEditValues } from './stock-edit-popover'

const METER_COLOR: Record<Exclude<MenuStockState, 'unlimited'>, string> = {
  ok: 'bg-green-600 dark:bg-green-500',
  low: 'bg-amber-500 dark:bg-amber-400',
  out: 'bg-destructive',
}

interface MenuItemRowProps {
  item: IMenuItem
  menuSlug: string
  onChanged: () => void
  /** Chế độ chọn nhiều: ô tick đầu dòng, bấm dòng = tick, ô tồn kho chỉ đọc, ẩn công tắc + nút xoá */
  selectable?: boolean
  selected?: boolean
  onSelectedChange?: (selected: boolean) => void
}

// Lưới chung của dòng (chế độ chọn thêm cột ô tick đầu)
export const ROW_CLASS =
  'grid items-center gap-x-3 gap-y-2 border-t px-4 py-2.5 first:border-t-0'
export const ROW_GRID =
  'grid-cols-[48px_minmax(0,1fr)_36px] min-[720px]:grid-cols-[48px_minmax(0,1fr)_210px_116px_36px]'
const SELECT_ROW_GRID =
  'cursor-pointer select-none grid-cols-[20px_48px_minmax(0,1fr)] hover:bg-muted/50 min-[720px]:grid-cols-[20px_48px_minmax(0,1fr)_210px_116px_36px]'
const SELECTED_ROW = 'bg-primary/5 hover:bg-primary/10'

export function MenuItemRow(props: MenuItemRowProps) {
  // product null = sản phẩm đã bị xoá (dữ liệu cũ): dòng riêng, không sửa tồn kho / khoá
  return hasProduct(props.item) ? (
    <ProductMenuItemRow {...props} />
  ) : (
    <DeletedProductMenuItemRow {...props} />
  )
}

// Chỉ còn gỡ khỏi thực đơn: không ô tồn kho, không công tắc khoá
function DeletedProductMenuItemRow({
  item,
  onChanged,
  selectable = false,
  selected = false,
  onSelectedChange,
}: MenuItemRowProps) {
  const { t } = useTranslation(['menu'])
  const name = t('menu.deletedProductName')

  return (
    <div
      data-deleted-product=""
      data-selected={selectable ? selected : undefined}
      onClick={selectable ? () => onSelectedChange?.(!selected) : undefined}
      className={cn(
        ROW_CLASS,
        'text-muted-foreground',
        selectable ? SELECT_ROW_GRID : ROW_GRID,
        selectable && selected && SELECTED_ROW,
      )}
    >
      {selectable && (
        <Checkbox
          checked={selected}
          onCheckedChange={(v) => onSelectedChange?.(v === true)}
          onClick={(e) => e.stopPropagation()}
          aria-label={t('menu.bulkSelectItemAria', { name })}
          className="h-5 w-5 scroll-mb-32"
        />
      )}
      <img
        src={ProductImage}
        alt=""
        className="h-12 w-12 rounded-lg object-cover opacity-50 grayscale"
      />

      {/* phủ cả cột tồn kho + khoá (để trống) */}
      <div
        className={cn(
          'flex min-w-0 flex-col',
          selectable ? 'min-[720px]:col-span-4' : 'min-[720px]:col-span-3',
        )}
      >
        <span className="font-semibold italic [overflow-wrap:anywhere]">
          {name}
        </span>
        <span className="text-sm [overflow-wrap:anywhere]">
          {t('menu.deletedProductHint')}
        </span>
      </div>

      {!selectable && (
        <div className="flex justify-end">
          <DeleteMenuItemDialog
            menuItem={item}
            onSuccess={onChanged}
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t('menu.detailDeleteAria', { name })}
                title={t('menu.detailDeleteAria', { name })}
                className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            }
          />
        </div>
      )}
    </div>
  )
}

function ProductMenuItemRow({
  item,
  menuSlug,
  onChanged,
  selectable = false,
  selected = false,
  onSelectedChange,
}: MenuItemRowProps) {
  const { t } = useTranslation(['menu'])
  const queryClient = useQueryClient()
  // Một request cho cả công tắc khoá và khung sửa tồn kho: đang gửi thì khoá cả hai
  const { mutate: updateMenuItem, isPending } = useUpdateMenuItem()

  const name = item.product.name
  const state = getMenuItemStockState(item)
  const price = getMenuItemPriceLabel(item)
  const current = item.currentStock ?? 0
  const total = item.defaultStock ?? 0
  const percent = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0

  // Mỗi request gửi đủ isLocked + defaultStock nên phải lấy giá trị mới nhất:
  // ghi món BE trả về vào cache ngay, không chờ refetch
  const saveItem = (
    values: StockEditValues & { isLocked: boolean },
    onSuccess: () => void,
  ) => {
    if (isPending) return
    updateMenuItem(
      {
        slug: item.slug,
        menuSlug,
        productSlug: item.product.slug,
        productName: name,
        ...values,
      },
      {
        onSuccess: (response) => {
          const updated = response?.result
          if (updated) {
            queryClient.setQueriesData<Parameters<typeof mergeUpdatedMenuItem>[0]>(
              {
                queryKey: ['specific-menu'],
                predicate: (query) => menuHasItem(query.state.data, item.slug),
              },
              (old) => (old ? mergeUpdatedMenuItem(old, updated) : old),
            )
          }
          onSuccess()
          onChanged()
        },
      },
    )
  }

  const handleLockChange = (isLocked: boolean) => {
    saveItem(
      {
        defaultStock: item.defaultStock ?? 0,
        isLocked,
        isResetCurrentStock: false,
      },
      () =>
        showToast(
          t(isLocked ? 'menu.lockedToast' : 'menu.unlockedToast', { name }),
        ),
    )
  }

  const handleStockSave = (values: StockEditValues, onSuccess: () => void) =>
    saveItem({ ...values, isLocked: item.isLocked }, onSuccess)

  const stockText =
    state === 'out' ? (
      <span className="font-semibold text-destructive">
        {t('menu.detailStockOut', { total })}
      </span>
    ) : (
      <span>{t('menu.detailStockLeft', { current, total })}</span>
    )

  const stockMeter = state !== 'unlimited' && (
    <span
      data-testid="stock-meter"
      data-state={state}
      className="block h-1.5 overflow-hidden rounded-full bg-muted-foreground/15"
    >
      <span
        className={cn('block h-full', METER_COLOR[state])}
        style={{ width: `${percent}%` }}
      />
    </span>
  )

  return (
    // < 720px: 3 hàng (ảnh + tên + xoá / tồn kho / khoá); rộng hơn: một hàng.
    // Nút xoá đứng cuối DOM (Tab đi tồn kho → khoá → xoá); màn hẹp đặt nó lên hàng 1 bằng lưới.
    // Chế độ chọn: thêm cột ô tick đầu (giữ vị trí cột tồn kho), cả dòng là vùng bấm

    <div
      data-selected={selectable ? selected : undefined}
      onClick={selectable ? () => onSelectedChange?.(!selected) : undefined}
      className={cn(
        ROW_CLASS,
        selectable ? SELECT_ROW_GRID : ROW_GRID,
        selectable && selected && SELECTED_ROW,
      )}
    >
      {selectable && (
        <Checkbox
          checked={selected}
          onCheckedChange={(v) => onSelectedChange?.(v === true)}
          // dòng cũng bắt click → chặn để không đổi hai lần
          onClick={(e) => e.stopPropagation()}
          aria-label={t('menu.bulkSelectItemAria', { name })}
          // Tab tới ô tick: cuộn chừa chỗ cho thanh dính đáy (~120px ở 320px)
          className="h-5 w-5 scroll-mb-32"
        />
      )}
      <img
        src={
          item.product.image
            ? `${publicFileURL}/${item.product.image}`
            : ProductImage
        }
        alt=""
        className={cn(
          'h-12 w-12 rounded-lg object-cover',
          item.isLocked && 'opacity-50',
        )}
      />

      <div className={cn('flex min-w-0 flex-col', item.isLocked && 'opacity-50')}>
        <span className="font-semibold [overflow-wrap:anywhere]">
          {name}
          {item.isLocked && (
            <span className="ml-1.5 inline-block rounded px-1.5 align-middle text-[11px] font-semibold text-destructive bg-destructive/10">
              {t('menu.detailLockedBadge')}
            </span>
          )}
        </span>
        {price && (
          <span className="text-sm text-muted-foreground tabular-nums">
            {price}
          </span>
        )}
      </div>

      <div
        className={cn(
          'min-w-0 max-[719px]:row-start-2',
          selectable
            ? 'max-[719px]:col-span-2 max-[719px]:col-start-2'
            : 'col-span-3 min-[720px]:col-span-1',
        )}
      >
        {state === 'unlimited' ? (
          <span className="pl-2 text-sm text-muted-foreground">
            {t('menu.detailUnlimited')}
          </span>
        ) : selectable ? (
          <div className="flex flex-col gap-1 px-2 py-1.5">
            <span className="text-sm tabular-nums">{stockText}</span>
            {stockMeter}
          </div>
        ) : (
          <StockEditPopover
            item={item}
            isPending={isPending}
            onSave={handleStockSave}
          >
            <button
              type="button"
              aria-label={t('menu.detailStockEditAria', { name, current, total })}
              className="flex w-full flex-col gap-1 rounded-lg border border-dashed border-transparent px-2 py-1.5 text-left hover:border-border hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="flex justify-between gap-2 text-sm tabular-nums">
                {stockText}
                <span className="text-xs text-primary">
                  {t('menu.detailStockEdit')}
                </span>
              </span>
              {stockMeter}
            </button>
          </StockEditPopover>
        )}
      </div>

      {!selectable && (
        <>
          <div className="col-span-3 flex items-center gap-2 whitespace-nowrap text-sm max-[719px]:row-start-3 min-[720px]:col-span-1">
            <Switch
              checked={item.isLocked}
              disabled={isPending}
              onCheckedChange={handleLockChange}
              aria-label={t('menu.detailLockAria', { name })}
              className="data-[state=checked]:bg-destructive"
            />
            <span>
              {item.isLocked ? t('menu.detailLocked') : t('menu.detailSelling')}
            </span>
          </div>

          <div className="flex justify-end max-[719px]:col-start-3 max-[719px]:row-start-1">
            <DeleteMenuItemDialog
              menuItem={item}
              onSuccess={onChanged}
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('menu.detailDeleteAria', { name })}
                  title={t('menu.detailDeleteAria', { name })}
                  className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              }
            />
          </div>
        </>
      )}
    </div>
  )
}
