import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import moment from 'moment'
import {
  AlertTriangle,
  Check,
  CircleAlert,
  Clock,
  Copy,
  ListChecks,
  Loader2,
} from 'lucide-react'

import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Progress,
  ScrollArea,
} from '@/components/ui'
import { ChoiceCardGroup, IChoiceCardOption } from '@/components/app/radio'
import {
  MENU_ITEM_MUTATION_KEY,
  MenuSyncRow,
  useCopyMenuItems,
  useMenuSyncTargets,
} from '@/hooks'
import {
  addMenuItems,
  bulkDeleteMenuItems,
  getSpecificMenu,
  updateMenuItem,
} from '@/api'
import {
  IAddMenuItemRequest,
  IBulkMenuItemsRequest,
  IUpdateMenuItemRequest,
} from '@/types'
import {
  MenuDeltaChange,
  MenuDeltaPlan,
  applyCopyItemsSequentially,
  getErrorMessageKey,
  getMenuDeltaApiError,
  getMenuDayIndex,
  isEmptyMenuDeltaPlan,
  planMenuDelta,
  PRODUCT_NOT_IN_CHEF_AREA_CODE,
  runMenuDeltaPlan,
  showToast,
} from '@/utils'
import { ROUTE } from '@/constants'
import { cn } from '@/lib/utils'
import ChefAreaMissingNotice from './chef-area-missing-notice'

interface ApplyMenuItemsDialogProps {
  sourceSlug: string
  sourceLabel: string
  /** Thay đổi trong lần sửa này (trang chi tiết); rỗng → chỉ chép toàn bộ */
  changes?: MenuDeltaChange[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onApplied?: () => void
  /** Slug các đích chọn sẵn khi mở (thay cho chọn sẵn mặc định); chỉ chọn đích
   * có trong danh sách và có tác động theo cách áp dụng hiện tại */
  initialTargets?: string[]
}

type RowError = { code?: number; message?: string }
type RowStatus = 'pending' | 'running' | 'done' | 'failed'
type ApplyMode = 'delta' | 'copy'

const EMPTY_CHANGES: MenuDeltaChange[] = []

export default function ApplyMenuItemsDialog({
  sourceSlug,
  sourceLabel,
  changes = EMPTY_CHANGES,
  open,
  onOpenChange,
  onApplied,
  initialTargets,
}: ApplyMenuItemsDialogProps) {
  const { t } = useTranslation(['menu', 'common', 'toast'])
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { mutateAsync: copyMenuItems } = useCopyMenuItems()
  // Cùng khoá với các hook thêm / sửa / xoá món (thanh nhắc đồng bộ); lỗi hiện trên dòng
  const { mutateAsync: addItems } = useMutation({
    mutationKey: MENU_ITEM_MUTATION_KEY,
    mutationFn: (items: IAddMenuItemRequest[]) => addMenuItems(items),
    meta: { ignoreGlobalError: true },
  })
  const { mutateAsync: removeItems } = useMutation({
    mutationKey: MENU_ITEM_MUTATION_KEY,
    mutationFn: (req: IBulkMenuItemsRequest) => bulkDeleteMenuItems(req),
    meta: { ignoreGlobalError: true },
  })
  const { mutateAsync: updateItem } = useMutation({
    mutationKey: MENU_ITEM_MUTATION_KEY,
    mutationFn: (req: IUpdateMenuItemRequest) => updateMenuItem(req),
    meta: { ignoreGlobalError: true },
  })
  const { templateRows, datedRows, isLoading } = useMenuSyncTargets(
    open ? sourceSlug : undefined,
  )

  const [selected, setSelected] = useState<Set<string>>(new Set())
  // Trạng thái từng thực đơn trong lượt chạy gần nhất (chỉ các dòng đã gửi đi)
  const [statuses, setStatuses] = useState<Record<string, RowStatus>>({})
  const [errors, setErrors] = useState<Record<string, RowError>>({})
  const [isRunning, setIsRunning] = useState(false)
  // Số thực đơn của lượt chạy gần nhất (để hiện x/N cả khi đã xong)
  const [runTotal, setRunTotal] = useState(0)
  const [progress, setProgress] = useState(0)
  const runningRef = useRef(false)
  const initializedRef = useRef(false)
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({})

  // Cách áp dụng + thay đổi được tick: chọn lại mỗi lần mở (trong render để không nháy thẻ)
  const [mode, setMode] = useState<ApplyMode>('copy')
  const [chosenChangeIds, setChosenChangeIds] = useState<Set<string>>(
    () => new Set(),
  )
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setMode(changes.length > 0 ? 'delta' : 'copy')
      setChosenChangeIds(new Set(changes.map((c) => c.id)))
    }
  }
  const effectiveMode: ApplyMode = changes.length > 0 ? mode : 'copy'
  const isDelta = effectiveMode === 'delta'
  // Kế hoạch đã chạy xong của từng đích (để ghi tóm tắt + ghi chú bỏ qua tồn kho)
  const [results, setResults] = useState<Record<string, MenuDeltaPlan>>({})
  // Chạy delta xong không lỗi nhưng có ghi chú → giữ dialog với nút "Xong"
  const [isFinished, setIsFinished] = useState(false)

  const allRows = useMemo(
    () => [...templateRows, ...datedRows],
    [templateRows, datedRows],
  )

  const activeChanges = useMemo(
    () => changes.filter((c) => chosenChangeIds.has(c.id)),
    [changes, chosenChangeIds],
  )
  const plans = useMemo(() => {
    const map: Record<string, MenuDeltaPlan> = {}
    if (!isDelta) return map
    for (const r of allRows)
      map[r.menu.slug] = planMenuDelta(r.menu, activeChanges)
    return map
  }, [isDelta, allRows, activeChanges])
  const hasDeltaEffect = (slug: string) => {
    const plan = plans[slug]
    return !!plan && !isEmptyMenuDeltaPlan(plan)
  }

  // Đích không có gì để áp: nói rõ là "phần vừa sửa đã có sẵn ở đây", không phải "đã giống hệt"
  // (đích vẫn có thể khác nguồn ở các món khác)
  const singleChange = activeChanges.length === 1 ? activeChanges[0] : null
  const alreadyAppliedLabel =
    singleChange?.type === 'remove'
      ? t('menu.deltaAlreadyNoItem', { ns: 'menu', name: singleChange.product.name })
      : singleChange?.type === 'add'
        ? t('menu.deltaAlreadyHasItem', { ns: 'menu', name: singleChange.product.name })
        : t('menu.deltaAlreadyApplied', { ns: 'menu' })

  // Có đích bị khoá vì phần vừa sửa không đổi gì, nhưng vẫn khác nguồn → gợi ý "Chép toàn bộ"
  const hasBlockedButDifferent =
    isDelta &&
    allRows.some((r) => !r.diff.isSame && !hasDeltaEffect(r.menu.slug))

  // reset trạng thái khi đóng dialog — chỉ phụ thuộc `open`, không phụ thuộc allRows
  useEffect(() => {
    if (open) return
    initializedRef.current = false
    setStatuses({})
    setErrors({})
    setProgress(0)
    setRunTotal(0)
    setResults({})
    setIsFinished(false)
  }, [open])

  // chép toàn bộ: chọn sẵn mọi dòng đang khác; chỉ phần vừa sửa: chưa chọn đích nào.
  // Có `initialTargets`: chỉ chọn các đích đó (có trong danh sách và có tác động)
  const getDefaultSelection = useCallback(
    (forMode: ApplyMode, forChanges: MenuDeltaChange[]) => {
      const hasEffect = (r: MenuSyncRow) =>
        forMode === 'copy'
          ? !r.diff.isSame
          : !isEmptyMenuDeltaPlan(planMenuDelta(r.menu, forChanges))
      if (initialTargets) {
        const wanted = new Set(initialTargets)
        return new Set(
          allRows
            .filter((r) => wanted.has(r.menu.slug) && hasEffect(r))
            .map((r) => r.menu.slug),
        )
      }
      return forMode === 'copy'
        ? new Set(allRows.filter(hasEffect).map((r) => r.menu.slug))
        : new Set<string>()
    },
    [allRows, initialTargets],
  )

  // chỉ một lần mỗi lần mở dialog
  useEffect(() => {
    if (!open || isLoading || initializedRef.current) return
    initializedRef.current = true
    setSelected(getDefaultSelection(effectiveMode, activeChanges))
  }, [open, isLoading, effectiveMode, activeChanges, getDefaultSelection])

  const selectedCount = selected.size
  const failedCount = Object.keys(errors).length
  const hasError = failedCount > 0
  const hasRows = allRows.length > 0
  const showProgress = isRunning || hasError || isFinished
  // Đã chạy ít nhất một lượt: không đổi cách áp dụng / thay đổi nữa (chỉ thử lại)
  const hasRun = runTotal > 0

  const handleOpenChange = (next: boolean) => {
    if (runningRef.current) return
    onOpenChange(next)
  }

  // Lỗi 113006 ở một đích (chỉ phần vừa sửa): đóng rồi sang trang khu bếp
  const openChefArea = () => {
    if (runningRef.current) return
    onOpenChange(false)
    navigate(ROUTE.STAFF_CHEF_AREA_MANAGEMENT)
  }

  const toggle = (slug: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(slug)
      else next.delete(slug)
      return next
    })
  }

  const selectAll = () => setSelected(new Set(allRows.map((r) => r.menu.slug)))

  // Chỉ giữ các đích còn tác động theo các thay đổi đang tick
  const keepSelectedWithEffect = (next: MenuDeltaChange[]) =>
    setSelected((prev) => {
      const keep = new Set(
        allRows
          .filter((r) => !isEmptyMenuDeltaPlan(planMenuDelta(r.menu, next)))
          .map((r) => r.menu.slug),
      )
      const filtered = new Set([...prev].filter((slug) => keep.has(slug)))
      return filtered.size === prev.size ? prev : filtered
    })

  const changeMode = (next: ApplyMode) => {
    setMode(next)
    // chép toàn bộ: chọn sẵn mọi dòng đang khác như trước giờ (hoặc các đích chọn sẵn)
    if (next === 'copy') {
      setSelected(getDefaultSelection('copy', activeChanges))
      return
    }
    keepSelectedWithEffect(activeChanges)
  }

  const toggleChange = (id: string, checked: boolean) => {
    const next = new Set(chosenChangeIds)
    if (checked) next.add(id)
    else next.delete(id)
    setChosenChangeIds(next)
    keepSelectedWithEffect(changes.filter((c) => next.has(c.id)))
  }

  const selectWithEffect = (rows: MenuSyncRow[]) =>
    setSelected((prev) => {
      const next = new Set(prev)
      for (const r of rows)
        if (hasDeltaEffect(r.menu.slug)) next.add(r.menu.slug)
      return next
    })

  const setStatus = (slug: string, status: RowStatus) => {
    setStatuses((prev) => ({ ...prev, [slug]: status }))
    // Đưa dòng đang chạy vào tầm nhìn (jsdom không có scrollIntoView)
    if (status === 'running') {
      rowRefs.current[slug]?.scrollIntoView?.({ block: 'nearest' })
    }
  }

  // Một đích: đọc lại thực đơn (dữ liệu mới, cả khi thử lại) → lập kế hoạch → chạy
  const runDeltaTarget = async (
    slug: string,
    toApply: MenuDeltaChange[],
  ): Promise<
    { ok: true; plan: MenuDeltaPlan } | ({ ok: false } & RowError)
  > => {
    let menu
    try {
      const res = await getSpecificMenu({ slug, hasPaging: false })
      menu = res.result?.items?.[0]
    } catch (error) {
      return { ok: false, ...getMenuDeltaApiError(error) }
    }
    if (!menu) return { ok: false }
    const plan = planMenuDelta(menu, toApply)
    const result = await runMenuDeltaPlan(slug, plan, {
      addItems,
      removeItems: (menuSlug, menuItemSlugs) =>
        removeItems({ menuSlug, menuItemSlugs }),
      updateItem,
    })
    return result.ok ? { ok: true, plan } : result
  }

  const handleDeltaApply = async () => {
    if (runningRef.current || selectedCount === 0 || activeChanges.length === 0)
      return
    runningRef.current = true
    setIsRunning(true)
    setProgress(0)
    setErrors({})
    const toApply = activeChanges
    const targets = allRows
      .map((r) => r.menu.slug)
      .filter((slug) => selected.has(slug))
    setRunTotal(targets.length)
    setStatuses((prev) => ({
      ...prev,
      ...Object.fromEntries(targets.map((s) => [s, 'pending' as const])),
    }))
    const failed: ({ slug: string } & RowError)[] = []
    const nextResults = { ...results }
    try {
      let done = 0
      for (const slug of targets) {
        setStatus(slug, 'running')
        const res = await runDeltaTarget(slug, toApply)
        if (res.ok) {
          nextResults[slug] = res.plan
          setStatus(slug, 'done')
        } else {
          delete nextResults[slug]
          failed.push({ slug, code: res.code, message: res.message })
          setStatus(slug, 'failed')
        }
        setResults({ ...nextResults })
        done++
        setProgress(done)
      }
      queryClient.invalidateQueries({ queryKey: ['menus'] })
      queryClient.invalidateQueries({ queryKey: ['specific-menu'] })
      queryClient.invalidateQueries({ queryKey: ['specific-menu-infinite'] })

      if (failed.length === 0) {
        showToast(
          t('menu.applySuccess', {
            ns: 'menu',
            count: targets.length - failed.length,
          }),
        )
        onApplied?.()
        const hasNotes = Object.values(nextResults).some(
          (plan) => plan.skippedStock.length > 0,
        )
        if (!hasNotes) {
          runningRef.current = false
          setIsRunning(false)
          onOpenChange(false)
          return
        }
        setIsFinished(true)
        return
      }

      setSelected(new Set(failed.map((f) => f.slug)))
      setErrors(
        Object.fromEntries(
          failed.map((f) => [f.slug, { code: f.code, message: f.message }]),
        ),
      )
    } finally {
      runningRef.current = false
      setIsRunning(false)
    }
  }

  const handleApply = () => (isDelta ? handleDeltaApply() : handleCopyApply())

  const handleCopyApply = async () => {
    if (runningRef.current || selectedCount === 0) return
    runningRef.current = true
    setIsRunning(true)
    setProgress(0)
    setErrors({})
    const targets = allRows
      .map((r) => r.menu.slug)
      .filter((slug) => selected.has(slug))
    setRunTotal(targets.length)
    // Dòng đã xong ở lượt trước giữ ✓; các dòng lượt này về "Đang chờ"
    setStatuses((prev) => ({
      ...prev,
      ...Object.fromEntries(targets.map((s) => [s, 'pending' as const])),
    }))
    try {
      const { succeeded, failed } = await applyCopyItemsSequentially(
        targets,
        async (slug) => {
          setStatus(slug, 'running')
          try {
            await copyMenuItems({ slug, sourceMenuSlug: sourceSlug })
            setStatus(slug, 'done')
          } catch (error) {
            setStatus(slug, 'failed')
            throw error
          }
        },
        setProgress,
      )
      queryClient.invalidateQueries({ queryKey: ['menus'] })
      queryClient.invalidateQueries({ queryKey: ['specific-menu'] })
      queryClient.invalidateQueries({ queryKey: ['specific-menu-infinite'] })

      if (failed.length === 0) {
        runningRef.current = false
        setIsRunning(false)
        showToast(
          t('menu.applySuccess', { ns: 'menu', count: succeeded.length }),
        )
        onOpenChange(false)
        onApplied?.()
        return
      }

      setSelected(new Set(failed.map((f) => f.slug)))
      setErrors(
        Object.fromEntries(
          failed.map((f) => [f.slug, { code: f.code, message: f.message }]),
        ),
      )
    } finally {
      runningRef.current = false
      setIsRunning(false)
    }
  }

  const getRowLabel = ({ menu }: MenuSyncRow) => {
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

  const renderStatus = (status: RowStatus | undefined) => {
    if (!status) return null
    const label = t(
      {
        pending: 'menu.applyStatusPending',
        running: 'menu.applyStatusRunning',
        done: 'menu.applyStatusDone',
        failed: 'menu.applyStatusFailed',
      }[status],
      { ns: 'menu' },
    )
    const icon = {
      pending: <Clock className="h-4 w-4 text-muted-foreground" />,
      running: (
        <Loader2 className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none" />
      ),
      done: <Check className="h-4 w-4 text-green-600" />,
      failed: <CircleAlert className="h-4 w-4 text-destructive" />,
    }[status]
    return (
      <span
        className="ml-auto flex shrink-0 items-center"
        data-status={status}
        title={label}
      >
        {icon}
        <span className="sr-only">{label}</span>
      </span>
    )
  }

  const renderPlanTags = (plan: MenuDeltaPlan) => (
    <>
      {plan.add.map((a) => (
        <span
          key={`add-${a.productSlug}`}
          className="rounded bg-green-600/10 px-1.5 text-xs font-semibold text-green-700 dark:text-green-400"
        >
          {t('menu.deltaEffectAdd', { ns: 'menu', name: a.productName })}
        </span>
      ))}
      {plan.remove.map((r) => (
        <span
          key={`rm-${r.menuItemSlug}`}
          className="rounded bg-destructive/10 px-1.5 text-xs font-semibold text-destructive"
        >
          {t('menu.deltaEffectRemove', { ns: 'menu', name: r.productName })}
        </span>
      ))}
      {plan.stock.map(({ menuItem }) => (
        <span
          key={`st-${menuItem.slug}`}
          className="rounded bg-amber-500/15 px-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300"
        >
          {t('menu.deltaEffectStock', {
            ns: 'menu',
            name: menuItem.product.name,
          })}
        </span>
      ))}
    </>
  )

  const renderSkippedNotes = (plan: MenuDeltaPlan) =>
    plan.skippedStock.map((s) => (
      <span
        key={`skip-${s.productName}`}
        className="flex items-center gap-1 text-xs text-amber-600"
      >
        <AlertTriangle className="h-3 w-3 shrink-0" />
        {t('menu.deltaSkippedStock', {
          ns: 'menu',
          name: s.productName,
          current: s.current,
        })}
      </span>
    ))

  // Tóm tắt việc đã làm ở một đích (sau khi chạy)
  const renderResult = (plan: MenuDeltaPlan) => {
    const parts = [
      ...plan.add.map((a) =>
        t('menu.deltaEffectAdd', { ns: 'menu', name: a.productName }),
      ),
      ...plan.remove.map((r) =>
        t('menu.deltaEffectRemove', { ns: 'menu', name: r.productName }),
      ),
      ...plan.stock.map(({ menuItem }) =>
        t('menu.deltaEffectStock', {
          ns: 'menu',
          name: menuItem.product.name,
        }),
      ),
    ]
    return (
      <>
        <span className="text-xs text-green-600">
          {parts.length > 0
            ? parts.join(' · ')
            : t('menu.deltaResultNothing', { ns: 'menu' })}
        </span>
        {renderSkippedNotes(plan)}
      </>
    )
  }

  const renderDeltaInfo = (slug: string) => {
    const result = results[slug]
    if (result && statuses[slug] === 'done') return renderResult(result)
    const plan = plans[slug]
    if (!plan) return null
    return (
      <>
        {isEmptyMenuDeltaPlan(plan) ? (
          <span className="text-xs text-muted-foreground">
            {alreadyAppliedLabel}
          </span>
        ) : (
          renderPlanTags(plan)
        )}
        {renderSkippedNotes(plan)}
      </>
    )
  }

  const renderCopyInfo = ({ diff, isToday }: MenuSyncRow) => (
    <>
      {diff.isSame ? (
        <span className="text-xs text-muted-foreground">
          {t('menu.alreadySame', { ns: 'menu' })}
        </span>
      ) : (
        <>
          {diff.added > 0 && (
            <span className="text-xs text-green-600">
              {t('menu.itemsAdded', { ns: 'menu', count: diff.added })}
            </span>
          )}
          {diff.removed > 0 && (
            <span className="text-xs text-destructive">
              {t('menu.itemsRemoved', { ns: 'menu', count: diff.removed })}
            </span>
          )}
        </>
      )}
      {isToday && diff.stockReset > 0 && (
        <span className="flex items-center gap-1 text-xs text-amber-600">
          <AlertTriangle className="h-3 w-3" />
          {t('menu.stockResetWarning', {
            ns: 'menu',
            count: diff.stockReset,
          })}
        </span>
      )}
    </>
  )

  const renderRow = (row: MenuSyncRow) => {
    const { menu, diff, isToday } = row
    const slug = menu.slug
    const error = errors[slug]
    const status = statuses[slug]
    const isSelected = selected.has(slug)
    const noEffect = isDelta ? !hasDeltaEffect(slug) : diff.isSame
    const dimmed = noEffect && !isSelected && !status
    // chỉ phần vừa sửa: đích không có tác động không chọn được (vẫn bỏ chọn được)
    const disabled =
      isRunning || isFinished || (isDelta && noEffect && !isSelected)
    return (
      <div
        key={slug}
        ref={(el) => {
          rowRefs.current[slug] = el
        }}
        data-target={slug}
        className={cn(
          'flex flex-col gap-1 rounded-md px-2 py-2 text-sm transition-colors',
          dimmed && 'opacity-50',
          status === 'running' && 'bg-primary/5',
          error && 'bg-destructive/5',
        )}
      >
        <label className="flex items-start gap-3">
          <Checkbox
            data-row="true"
            className="mt-0.5"
            checked={isSelected}
            disabled={disabled}
            onCheckedChange={(v) => toggle(slug, v === true)}
          />
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium">{getRowLabel(row)}</span>
            {isToday && (
              <span className="text-xs text-primary">
                {t('menu.today', { ns: 'menu' })}
              </span>
            )}
            {isDelta ? renderDeltaInfo(slug) : renderCopyInfo(row)}
          </span>
          {renderStatus(status)}
        </label>
        {error && (
          <p className="pl-7 text-xs text-destructive">
            {isDelta && error.code === PRODUCT_NOT_IN_CHEF_AREA_CODE ? (
              <ChefAreaMissingNotice onOpenChefArea={openChefArea} />
            ) : (
              getErrorText(error)
            )}
          </p>
        )}
      </div>
    )
  }

  const renderGroup = (
    title: string,
    rows: MenuSyncRow[],
    selectAllLabel?: string,
  ) =>
    rows.length > 0 && (
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase text-muted-foreground">
            {title}
          </div>
          {isDelta && selectAllLabel && !hasRun && (
            <button
              type="button"
              disabled={
                isRunning || !rows.some((r) => hasDeltaEffect(r.menu.slug))
              }
              onClick={() => selectWithEffect(rows)}
              className="rounded text-xs font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {selectAllLabel}
            </button>
          )}
        </div>
        {rows.map(renderRow)}
      </div>
    )

  const modeOptions: IChoiceCardOption<ApplyMode>[] = [
    {
      value: 'delta',
      icon: <ListChecks />,
      title: t('menu.deltaModeDeltaTitle', { ns: 'menu' }),
      description: t('menu.deltaModeDeltaDescription', { ns: 'menu' }),
      disabled: changes.length === 0,
      disabledReason: t('menu.deltaNoChanges', { ns: 'menu' }),
    },
    {
      value: 'copy',
      icon: <Copy />,
      title: t('menu.deltaModeCopyTitle', { ns: 'menu' }),
      description: t('menu.deltaModeCopyDescription', { ns: 'menu' }),
    },
  ]

  const describeChange = (change: MenuDeltaChange) => {
    const name = change.product.name
    if (change.type === 'add') {
      return change.isLimit
        ? t('menu.deltaChangeAdd', {
            ns: 'menu',
            name,
            stock: change.defaultStock ?? 0,
          })
        : t('menu.deltaChangeAddUnlimited', { ns: 'menu', name })
    }
    if (change.type === 'remove') {
      return t('menu.deltaChangeRemove', { ns: 'menu', name })
    }
    return t('menu.deltaChangeStock', {
      ns: 'menu',
      name,
      from: change.from,
      to: change.to,
    })
  }

  const changeMark = { add: '+', remove: '−', stock: '~' } as const
  const changeMarkClass = {
    add: 'bg-green-600/10 text-green-700 dark:text-green-400',
    remove: 'bg-destructive/10 text-destructive',
    stock: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  } as const

  const buttonLabel = isRunning
    ? t('menu.applying', { ns: 'menu', done: progress, total: runTotal })
    : hasError
      ? t('menu.retryCount', { ns: 'menu', count: selectedCount })
      : t('menu.applyToCount', { ns: 'menu', count: selectedCount })

  // Đang chạy: tỷ lệ đã xử lý. Xong mà có lỗi: tỷ lệ thành công (không tô đỏ cả thanh)
  const percent =
    runTotal === 0
      ? 0
      : Math.round(
          ((isRunning ? progress : runTotal - failedCount) / runTotal) * 100,
        )

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="flex max-h-[90vh] w-[calc(100%-2rem)] max-w-xl flex-col gap-4 rounded-lg"
        onEscapeKeyDown={(e) => isRunning && e.preventDefault()}
        onPointerDownOutside={(e) => isRunning && e.preventDefault()}
        onInteractOutside={(e) => isRunning && e.preventDefault()}
      >
        <DialogHeader className="pr-6 text-left">
          <DialogTitle>
            {t('menu.applyMenuItemsTitle', { ns: 'menu', name: sourceLabel })}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {t('menu.applyToOtherMenus', { ns: 'menu' })}
          </DialogDescription>
        </DialogHeader>

        {/* Tiến trình: hiện khi đang chạy, và giữ lại sau lượt chạy có lỗi */}
        {showProgress && (
          <div className="flex flex-col gap-2" aria-live="polite">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-medium">
                {isRunning ? (
                  t('menu.applyProgress', {
                    ns: 'menu',
                    done: progress,
                    total: runTotal,
                  })
                ) : (
                  <>
                    {t('menu.applyResultDone', {
                      ns: 'menu',
                      done: runTotal - failedCount,
                      total: runTotal,
                    })}
                    {hasError && (
                      <>
                        {' · '}
                        <span className="text-destructive">
                          {t('menu.applyResultFailed', {
                            ns: 'menu',
                            count: failedCount,
                          })}
                        </span>
                      </>
                    )}
                  </>
                )}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {percent}%
              </span>
            </div>
            <Progress
              value={percent}
              aria-label={t('menu.applyStatusRunning', { ns: 'menu' })}
              className="h-2"
            />
          </div>
        )}

        {!isLoading && !hasRows ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t('menu.allMenusSame', { ns: 'menu' })}
          </p>
        ) : (
          // Giới hạn cao đặt ở viewport: Root chỉ có max-h thì viewport (h-full) cao bằng nội dung,
          // Root overflow-hidden cắt mất phần thừa → không cuộn được khi danh sách dài.
          <ScrollArea className="min-h-0 [&>[data-radix-scroll-area-viewport]]:max-h-[50vh]">
            <div className="flex flex-col gap-3 pr-3">
              {!hasRun && (
                <ChoiceCardGroup
                  value={effectiveMode}
                  onChange={changeMode}
                  options={modeOptions}
                  ariaLabel={t('menu.deltaModeAria', { ns: 'menu' })}
                  disabled={isRunning}
                />
              )}
              {isDelta && !hasRun && (
                <div className="flex flex-col gap-1">
                  <div className="text-xs font-semibold uppercase text-muted-foreground">
                    {t('menu.deltaChangesTitle', { ns: 'menu' })}
                  </div>
                  {changes.map((change) => (
                    <label
                      key={change.id}
                      data-change={change.id}
                      className="flex items-start gap-3 rounded-md px-2 py-2 text-sm"
                    >
                      <Checkbox
                        className="mt-0.5"
                        checked={chosenChangeIds.has(change.id)}
                        disabled={isRunning}
                        onCheckedChange={(v) =>
                          toggleChange(change.id, v === true)
                        }
                      />
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                        {describeChange(change)}
                      </span>
                      <span
                        aria-hidden="true"
                        className={cn(
                          'min-w-[22px] shrink-0 rounded px-1.5 text-center text-xs font-bold',
                          changeMarkClass[change.type],
                        )}
                      >
                        {changeMark[change.type]}
                      </span>
                    </label>
                  ))}
                </div>
              )}
              {renderGroup(
                t('menu.templateMenus', { ns: 'menu' }),
                templateRows,
                t('menu.deltaSelectAllTemplates', { ns: 'menu' }),
              )}
              {renderGroup(
                t('menu.datedMenus', { ns: 'menu' }),
                datedRows,
                t('menu.deltaSelectAllDated', { ns: 'menu' }),
              )}
              {hasBlockedButDifferent && !hasRun && (
                <p
                  data-testid="delta-copy-hint"
                  className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground"
                >
                  {t('menu.deltaCopyHint', { ns: 'menu', name: sourceLabel })}{' '}
                  <button
                    type="button"
                    className="font-medium text-primary hover:underline disabled:opacity-50"
                    disabled={isRunning}
                    onClick={() => changeMode('copy')}
                  >
                    {t('menu.deltaCopyHintAction', { ns: 'menu' })}
                  </button>
                </p>
              )}
              {isDelta && !hasRun && (
                <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
                  {t('menu.deltaNote', { ns: 'menu' })}
                </p>
              )}
            </div>
          </ScrollArea>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          {isFinished ? (
            <Button className="sm:ml-auto" onClick={() => onOpenChange(false)}>
              {t('menu.deltaClose', { ns: 'menu' })}
            </Button>
          ) : (
            <>
              {isDelta ? (
                <span />
              ) : (
                <Button
                  variant="ghost"
                  disabled={isRunning || !hasRows}
                  onClick={selectAll}
                >
                  {t('menu.selectAll', { ns: 'menu' })}
                </Button>
              )}
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button
                  variant="outline"
                  disabled={isRunning}
                  onClick={() => handleOpenChange(false)}
                >
                  {t('menu.stockEditCancel', { ns: 'menu' })}
                </Button>
                <Button
                  disabled={
                    isRunning ||
                    selectedCount === 0 ||
                    (isDelta && activeChanges.length === 0)
                  }
                  onClick={handleApply}
                >
                  {isRunning && (
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                  )}
                  {buttonLabel}
                </Button>
              </div>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
