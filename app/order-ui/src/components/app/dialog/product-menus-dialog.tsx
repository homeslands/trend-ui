import { ReactNode, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import moment from 'moment'
import { AlertTriangle, CircleAlert, Loader2 } from 'lucide-react'

import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
} from '@/components/ui'
import {
  CloneMenuCreateProgress,
  CloneMenuCreateStatus,
  ICloneMenuCreateProgressLabels,
} from '@/components/app/form/clone-menu-create-progress'
import { addMenuItems, deleteMenuItem } from '@/api'
import { ROUTE } from '@/constants'
import { MENU_ITEM_MUTATION_KEY, useBranchMenus } from '@/hooks'
import {
  IAddMenuItemRequest,
  ICatalog,
  IMenu,
  IMenuItem,
  IProduct,
} from '@/types'
import {
  deleteMenuItemsSequentially,
  getErrorMessageKey,
  getMenuDayIndex,
  getMenuDeltaApiError,
  getProductMenuTargets,
  PRODUCT_NOT_IN_CHEF_AREA_CODE,
  showToast,
  toDateKey,
} from '@/utils'
import { cn } from '@/lib/utils'
import ChefAreaMissingNotice from './chef-area-missing-notice'
import DiscardChangesDialog from './discard-changes-dialog'

export type ProductMenusMode = 'add' | 'remove'

/** Phần của món mà dialog cần (wizard chỉ có slug, tên, giới hạn) */
export type ProductMenusProduct = Pick<IProduct, 'slug' | 'name' | 'isLimit'> & {
  catalog?: Pick<ICatalog, 'name'> | null
}

interface IProductMenusDialogProps {
  product: ProductMenusProduct
  mode: ProductMenusMode
  branchSlug: string
  trigger?: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

type Target = { menu: IMenu; menuItem?: IMenuItem; isToday: boolean }
type RowError = { code?: number; message?: string }
// Một thực đơn trong lượt gỡ: khoá = slug món trong thực đơn đó
type RemoveRow = { key: string; label: string }
type Phase = 'select' | 'running' | 'result'

// Số mỗi ngày mặc định khi thêm món có giới hạn
const DEFAULT_STOCK = '20'

const REMOVE_PROGRESS_LABELS: ICloneMenuCreateProgressLabels = {
  progress: 'menu.productMenusRemoveRunning',
  resultDone: 'menu.productMenusRemoveResultDone',
  resultFailed: 'menu.productMenusRemoveResultFailed',
  statusRunning: 'menu.productMenusRemoveStatusRunning',
}

const isValidStock = (value: string) => {
  const n = Number(value)
  return value !== '' && Number.isInteger(n) && n >= 1
}

/**
 * Thêm một món vào / gỡ một món khỏi nhiều thực đơn của chi nhánh.
 * Thêm: một lần `POST /menu-item/bulk` (BE chạy trọn gói). Gỡ: xoá lần lượt, thử lại chỉ thực đơn lỗi.
 */
export default function ProductMenusDialog({
  product,
  mode,
  branchSlug,
  trigger,
  open,
  onOpenChange,
}: IProductMenusDialogProps) {
  const { t } = useTranslation(['menu', 'common', 'toast'])
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const stockId = useId()
  const stockErrorId = useId()

  const [internalOpen, setInternalOpen] = useState(false)
  const isControlled = open !== undefined
  const isOpen = isControlled ? open : internalOpen
  const setOpen = (next: boolean) => {
    if (!isControlled) setInternalOpen(next)
    onOpenChange?.(next)
  }

  const isAdd = mode === 'add'
  // Bật truy vấn từ lần mở đầu và giữ bật: khi đóng, nội dung còn hiện ~200 ms (mờ dần);
  // tắt truy vấn lúc đó sẽ làm danh sách rỗng ("chưa có thực đơn") nháy lên
  const [activated, setActivated] = useState(isOpen)
  const { templates, datedMenus, isLoading, isError, refetch } =
    useBranchMenus(activated && branchSlug ? branchSlug : undefined)

  // Cùng khoá với các hook thêm / xoá món (thanh nhắc đồng bộ); lỗi hiện trong dialog
  const { mutateAsync: addItems, isPending: isAdding } = useMutation({
    mutationKey: MENU_ITEM_MUTATION_KEY,
    mutationFn: (items: IAddMenuItemRequest[]) => addMenuItems(items),
    meta: { ignoreGlobalError: true },
  })
  const { mutateAsync: removeItem } = useMutation({
    mutationKey: MENU_ITEM_MUTATION_KEY,
    mutationFn: (slug: string) => deleteMenuItem(slug),
    meta: { ignoreGlobalError: true },
  })

  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [stock, setStock] = useState(DEFAULT_STOCK)
  const [addError, setAddError] = useState<RowError | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [phase, setPhase] = useState<Phase>('select')
  // Danh sách chốt lúc bấm gỡ (dữ liệu thực đơn có thể làm mới giữa chừng)
  const [runRows, setRunRows] = useState<RemoveRow[]>([])
  const [statuses, setStatuses] = useState<
    Record<string, CloneMenuCreateStatus>
  >({})
  const [errors, setErrors] = useState<Record<string, RowError>>({})
  const runningRef = useRef(false)
  const removedRef = useRef<Set<string>>(new Set())

  // Mở lại → về trạng thái ban đầu. Đặt lại lúc MỞ (trong render), không lúc đóng:
  // lúc đóng nội dung còn hiện khi mờ dần, đặt lại sẽ làm màn kết quả / lựa chọn nháy
  const [wasOpen, setWasOpen] = useState(isOpen)
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    if (isOpen) {
      setActivated(true)
      setSelected(new Set())
      setStock(DEFAULT_STOCK)
      setAddError(null)
      setConfirmOpen(false)
      setPhase('select')
      setRunRows([])
      setStatuses({})
      setErrors({})
    }
  }

  const today = toDateKey(new Date())
  const targets = useMemo(
    () =>
      getProductMenuTargets(
        product.slug,
        [...templates, ...datedMenus],
        today,
      ),
    [product.slug, templates, datedMenus, today],
  )
  const templateTargets = targets.filter((x) => x.menu.isTemplate)
  const datedTargets = targets.filter((x) => !x.menu.isTemplate)

  const isAvailable = (x: Target) => (isAdd ? !x.menuItem : !!x.menuItem)
  const selectedTargets = targets.filter(
    (x) => selected.has(x.menu.slug) && isAvailable(x),
  )
  const count = selectedTargets.length

  const isRunning = phase === 'running' || isAdding
  const needsStock = isAdd && !!product.isLimit
  const stockInvalid = needsStock && !isValidStock(stock)

  const getLabel = (menu: IMenu) => {
    const weekday = t(`dayOfWeek.${getMenuDayIndex(menu)}`, { ns: 'common' })
    return menu.isTemplate
      ? weekday
      : `${weekday} ${moment(menu.date).format('DD/MM')}`
  }

  const getErrorText = (error: RowError) => {
    const key = getErrorMessageKey(error.code)
    if (key) return t(key, { ns: 'toast' })
    return error.message?.trim() || t('toast.requestFailed', { ns: 'toast' })
  }

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['menus'] })
    queryClient.invalidateQueries({ queryKey: ['specific-menu'] })
    queryClient.invalidateQueries({ queryKey: ['specific-menu-infinite'] })
    queryClient.invalidateQueries({ queryKey: ['products'] })
  }

  const finish = () => {
    refresh()
    setOpen(false)
  }

  // Mọi cách đóng (Esc, ✕, bấm ra ngoài, Huỷ) đi qua đây
  const requestClose = () => {
    if (runningRef.current || isAdding) return
    if (phase === 'result') {
      finish()
      return
    }
    if (count > 0) {
      setConfirmOpen(true)
      return
    }
    setOpen(false)
  }

  const handleOpenChange = (next: boolean) => {
    if (next) setOpen(true)
    else requestClose()
  }

  const blockWhileRunning = (e: Event) => {
    if (runningRef.current || isAdding) e.preventDefault()
  }

  const toggle = (slug: string, checked: boolean) => {
    setAddError(null)
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(slug)
      else next.delete(slug)
      return next
    })
  }

  const selectGroup = (rows: Target[]) => {
    setAddError(null)
    setSelected((prev) => {
      const next = new Set(prev)
      for (const x of rows) if (isAvailable(x)) next.add(x.menu.slug)
      return next
    })
  }

  const openChefArea = () => {
    setOpen(false)
    navigate(ROUTE.STAFF_CHEF_AREA_MANAGEMENT)
  }

  const runAdd = async () => {
    const limited = !!product.isLimit
    const payload: IAddMenuItemRequest[] = selectedTargets.map(({ menu }) => ({
      menuSlug: menu.slug,
      productSlug: product.slug,
      productName: product.name,
      isLimit: limited,
      defaultStock: limited ? Number(stock) : 0,
    }))
    setAddError(null)
    try {
      await addItems(payload)
    } catch (error) {
      // Giữ lựa chọn để thử lại
      setAddError(getMenuDeltaApiError(error))
      return
    }
    showToast(
      t('menu.productMenusAddSuccess', {
        name: product.name,
        count: payload.length,
      }),
    )
    finish()
  }

  const runRemove = async (rows: RemoveRow[], keys: string[]) => {
    if (runningRef.current || keys.length === 0) return
    runningRef.current = true
    setPhase('running')
    // Thực đơn đã gỡ ở lượt trước giữ ✓; lượt này về "Đang chờ"
    setStatuses((prev) => ({
      ...prev,
      ...Object.fromEntries(keys.map((k) => [k, 'pending' as const])),
    }))
    setErrors((prev) => {
      const next = { ...prev }
      for (const k of keys) delete next[k]
      return next
    })

    try {
      const { succeeded, failed } = await deleteMenuItemsSequentially(
        keys,
        (slug) => removeItem(slug),
        (slug, status) => setStatuses((prev) => ({ ...prev, [slug]: status })),
      )
      for (const k of succeeded) removedRef.current.add(k)
      runningRef.current = false

      if (failed.length === 0) {
        showToast(
          t('menu.productMenusRemoveSuccess', {
            name: product.name,
            count: rows.filter((r) => removedRef.current.has(r.key)).length,
          }),
        )
        finish()
        return
      }

      setErrors((prev) => ({
        ...prev,
        ...Object.fromEntries(
          failed.map((f) => [f.slug, { code: f.code, message: f.message }]),
        ),
      }))
      setPhase('result')
    } finally {
      runningRef.current = false
    }
  }

  const handleSubmit = () => {
    if (count === 0 || isRunning || stockInvalid) return
    if (isAdd) {
      void runAdd()
      return
    }
    const rows = selectedTargets.map(({ menu, menuItem }) => ({
      key: menuItem!.slug,
      label: getLabel(menu),
    }))
    setRunRows(rows)
    removedRef.current = new Set()
    void runRemove(
      rows,
      rows.map((r) => r.key),
    )
  }

  const failedKeys = runRows
    .map((r) => r.key)
    .filter((k) => statuses[k] === 'failed')
  const handleRetry = () => runRemove(runRows, failedKeys)
  const processed = runRows.filter(
    (r) => statuses[r.key] === 'done' || statuses[r.key] === 'failed',
  ).length

  const subline = [
    product.catalog?.name,
    product.isLimit ? t('menu.productMenusLimited') : '',
  ]
    .filter(Boolean)
    .join(' · ')

  const renderRow = (x: Target) => {
    const { menu, menuItem, isToday } = x
    const available = isAvailable(x)
    const checked = selected.has(menu.slug) && available
    let note: ReactNode = null
    if (isAdd && menuItem) {
      note = (
        <span className="text-xs text-muted-foreground">
          {t('menu.productMenusHasItem')}
        </span>
      )
    } else if (!isAdd && !menuItem) {
      note = (
        <span className="text-xs text-muted-foreground">
          {t('menu.productMenusNoItem')}
        </span>
      )
    } else if (!isAdd && isToday) {
      note = (
        <span className="flex items-center gap-1 text-xs text-amber-600">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          {t('menu.productMenusTodayWarning')}
        </span>
      )
    }
    return (
      <div
        key={menu.slug}
        data-target={menu.slug}
        className={cn(
          'rounded-md px-2 py-2 text-sm transition-colors',
          checked && 'bg-primary/5',
          !available && 'opacity-60',
        )}
      >
        <label
          className={cn(
            'flex items-start gap-3',
            available && !isRunning ? 'cursor-pointer' : 'cursor-not-allowed',
          )}
        >
          <Checkbox
            className="mt-0.5"
            checked={checked}
            disabled={!available || isRunning}
            onCheckedChange={(v) => toggle(menu.slug, v === true)}
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-x-2">
              <span className="font-medium">{getLabel(menu)}</span>
              {isToday && (
                <span className="text-xs text-primary">{t('menu.today')}</span>
              )}
            </span>
            {note}
          </span>
        </label>
      </div>
    )
  }

  const renderGroup = (title: string, rows: Target[], selectLabel: string) =>
    rows.length > 0 && (
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase text-muted-foreground">
            {title}
          </div>
          <button
            type="button"
            disabled={isRunning || !rows.some(isAvailable)}
            onClick={() => selectGroup(rows)}
            className="rounded text-xs font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {selectLabel}
          </button>
        </div>
        <div className="flex flex-col rounded-md border p-1">
          {rows.map(renderRow)}
        </div>
      </div>
    )

  const renderSelect = () => {
    if (!branchSlug) {
      return (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t('menu.productMenusNoBranch')}
        </p>
      )
    }
    if (isLoading) {
      return (
        <p
          role="status"
          className="py-6 text-center text-sm text-muted-foreground"
        >
          {t('common.loading', { ns: 'common' })}
        </p>
      )
    }
    if (isError) {
      return (
        <div className="flex flex-col items-center gap-2 py-6 text-sm text-muted-foreground">
          <p>{t('menu.productMenusLoadFailed')}</p>
          <Button type="button" variant="outline" size="sm" onClick={refetch}>
            {t('menu.productMenusReload')}
          </Button>
        </div>
      )
    }
    return (
      <>
        {needsStock && (
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <label htmlFor={stockId} className="text-sm font-medium">
                {t('menu.productMenusStockLabel')}
              </label>
              <Input
                id={stockId}
                inputMode="numeric"
                autoComplete="off"
                className="h-9 w-24 text-right"
                value={stock}
                disabled={isRunning}
                aria-invalid={stockInvalid || undefined}
                aria-describedby={stockInvalid ? stockErrorId : undefined}
                onChange={(e) => {
                  setAddError(null)
                  setStock(e.target.value.replace(/\D/g, ''))
                }}
              />
              <span className="text-xs text-muted-foreground">
                {t('menu.productMenusStockHint')}
              </span>
            </div>
            {stockInvalid && (
              <p id={stockErrorId} className="text-xs text-destructive">
                {t('menu.productMenusStockInvalid')}
              </p>
            )}
          </div>
        )}
        {isAdd && !product.isLimit && (
          <p className="text-sm text-muted-foreground">
            {t('menu.productMenusUnlimited')}
          </p>
        )}
        {targets.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t('menu.productMenusEmpty')}
          </p>
        ) : (
          <>
            {renderGroup(
              t('menu.productMenusTemplates'),
              templateTargets,
              isAdd
                ? t('menu.productMenusSelectWeek')
                : t('menu.productMenusSelectAllTemplates'),
            )}
            {renderGroup(
              t('menu.productMenusDated'),
              datedTargets,
              t('menu.productMenusSelectAllDated'),
            )}
          </>
        )}
        <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
          {isAdd ? t('menu.productMenusNoteAdd') : t('menu.productMenusNoteRemove')}
        </p>
      </>
    )
  }

  const renderAddError = () => {
    if (!addError) return null
    const isChefArea = addError.code === PRODUCT_NOT_IN_CHEF_AREA_CODE
    return (
      <div
        role="alert"
        className="mx-4 mb-3 flex gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm sm:mx-6"
      >
        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        <p className="min-w-0 break-words">
          {isChefArea ? (
            <ChefAreaMissingNotice onOpenChefArea={openChefArea} />
          ) : (
            getErrorText(addError)
          )}
        </p>
      </div>
    )
  }

  const submitLabel = isAdding
    ? t('menu.productMenusAdding')
    : count === 0 && phase === 'select'
      ? t('menu.productMenusSubmitEmpty')
      : isAdd
        ? t('menu.productMenusSubmitAdd', { count })
        : t('menu.productMenusSubmitRemove', {
            count: phase === 'select' ? count : runRows.length,
          })

  const title = isAdd
    ? t('menu.productMenusTitleAdd', { name: product.name })
    : t('menu.productMenusTitleRemove', { name: product.name })

  return (
    <>
      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
        {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
        <DialogContent
          className="flex max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl flex-col gap-0 rounded-lg p-0"
          onEscapeKeyDown={blockWhileRunning}
          onPointerDownOutside={blockWhileRunning}
          onInteractOutside={blockWhileRunning}
        >
          <DialogHeader className="px-4 pb-3 pr-10 pt-5 text-left sm:px-6">
            <DialogTitle className="break-words leading-snug">{title}</DialogTitle>
            <DialogDescription className={cn(!subline && 'sr-only')}>
              {subline || title}
            </DialogDescription>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4 pt-1 sm:px-6">
            {phase === 'select' ? (
              renderSelect()
            ) : (
              <CloneMenuCreateProgress
                items={runRows.map((row) => {
                  const error = errors[row.key]
                  return {
                    key: row.key,
                    label: row.label,
                    status: statuses[row.key] ?? 'pending',
                    error: error ? getErrorText(error) : undefined,
                  }
                })}
                done={processed}
                total={runRows.length}
                running={phase === 'running'}
                failed={phase === 'running' ? 0 : failedKeys.length}
                labels={REMOVE_PROGRESS_LABELS}
              />
            )}
          </div>

          {renderAddError()}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-6">
            {phase === 'result' ? (
              <>
                <Button type="button" variant="outline" onClick={finish}>
                  {t('menu.productMenusClose')}
                </Button>
                <Button type="button" variant="destructive" onClick={handleRetry}>
                  {t('menu.productMenusRetry', { count: failedKeys.length })}
                </Button>
              </>
            ) : (
              <>
                <span className="min-w-0 flex-1 basis-full text-sm text-muted-foreground sm:basis-auto">
                  {phase === 'select' && count > 0
                    ? t('menu.productMenusSelectedCount', { count })
                    : ''}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isRunning}
                  onClick={requestClose}
                >
                  {t('menu.productMenusCancel')}
                </Button>
                <Button
                  type="button"
                  variant={isAdd ? 'default' : 'destructive'}
                  disabled={isRunning || count === 0 || stockInvalid}
                  onClick={handleSubmit}
                >
                  {isRunning && (
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                  )}
                  {submitLabel}
                </Button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <DiscardChangesDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('menu.productMenusDiscardTitle')}
        description={t('menu.productMenusDiscardDescription')}
        continueLabel={t('menu.productMenusDiscardContinue')}
        discardLabel={t('menu.productMenusDiscardConfirm')}
        onDiscard={() => {
          setConfirmOpen(false)
          setOpen(false)
        }}
      />
    </>
  )
}
