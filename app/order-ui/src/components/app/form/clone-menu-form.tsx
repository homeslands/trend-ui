import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import moment from 'moment'
import { ArrowLeft, ArrowRight, CircleAlert, Loader2 } from 'lucide-react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
} from '@/components/ui'
import { ROUTE } from '@/constants'
import {
  useBranchMenus,
  useCloneMenu,
  useCreateBlankMenu,
  useMenuClock,
} from '@/hooks'
import { IApiErrorResponse, IMenu } from '@/types'
import {
  CloneDateStatus,
  CreateMenuFailure,
  countMenuProducts,
  createMenusSequentially,
  extractMenuDates,
  getBlankDateStatus,
  getCloneDateStatus,
  getCloneMenuLabel,
  getDefaultSourceMenu,
  getErrorMessageKey,
  getMenuDayIndex,
  getNextFreeDateForWeekday,
  showErrorToast,
  showToast,
  summarizeCloneDates,
  toDateKey,
} from '@/utils'
import { ICloneSelectionItem } from './clone-menu-selection-panel'
import {
  CloneMenuCreateProgress,
  CloneMenuCreateStatus,
} from './clone-menu-create-progress'
import WizardStepper from './create-product-wizard/wizard-stepper'
import {
  CloneMenuConfirmStep,
  CloneMenuContent,
  CloneMenuDatesStep,
  CloneMenuItemsStep,
  CloneMenuType,
  CloneMenuTypeStep,
  CloneQuickPick,
  CloneWizardStepId,
  getCloneWizardSteps,
} from './clone-menu-wizard'

const MAX_CLONE_DATES = 31
const MENU_EXISTS_CODE = 117008

/**
 * Mở sẵn từ tuần / dòng liên hệ: loại + ngày (theo ngày) hoặc thứ (mẫu).
 * `sourceSlug`: nguồn chép chọn sẵn (vd. mẫu của thứ đó); không có trong danh sách
 * hoặc không được chép → dùng nguồn mặc định như cũ
 */
export type CloneMenuInitialSelection =
  | { type: 'dated'; date: string; sourceSlug?: string }
  | { type: 'template'; dayIndex: number }

interface ICloneMenuFormProps {
  branchSlug: string
  /** Mở từ "Nhân bản thực đơn" của một dòng: nguồn cố định, không đổi được */
  lockedSource?: IMenu
  /** false: role không được nhân bản → không có bước "Món", chỉ "Bắt đầu trống" */
  canCopy: boolean
  onDone: () => void
  /** Nút "Hủy" ở bước đầu; mặc định gọi `onDone` */
  onCancel?: () => void
  /** Mặc định dùng `useNavigate` */
  onNavigate?: (path: string) => void
  /** true khi đang gửi / đang tạo lần lượt → dialog không cho đóng */
  onBusyChange?: (busy: boolean) => void
  /** true khi đã đổi loại / món / nguồn hoặc đã chọn ngày / thứ (chưa gửi) */
  onDirtyChange?: (dirty: boolean) => void
  /** Chọn sẵn loại + ngày / thứ khi mở (vẫn ở bước 1). Ngày / thứ bị khoá thì không chọn */
  initialSelection?: CloneMenuInitialSelection
}

interface IClonePayload {
  slug: string
  dates: string[]
  isTemplate: boolean
  overwrite: boolean
}

/** Lượt tạo thực đơn trống: danh sách việc giữ nguyên qua các lần thử lại */
interface IBlankRun {
  dates: string[]
  isTemplate: boolean
  statuses: Record<string, CloneMenuCreateStatus>
  failures: Record<string, CreateMenuFailure>
}

const formatDayMonth = (dates: string[]) =>
  dates.map((d) => moment(d).format('DD/MM')).join(', ')

const nextDays = (from: string, count: number) =>
  Array.from({ length: count }, (_, i) =>
    moment(from).add(i, 'day').format('YYYY-MM-DD'),
  )

export function CloneMenuForm({
  branchSlug,
  lockedSource,
  canCopy,
  onDone,
  onCancel,
  onNavigate,
  onBusyChange,
  onDirtyChange,
  initialSelection,
}: ICloneMenuFormProps) {
  const { t } = useTranslation(['menu', 'common', 'toast'])
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { mutateAsync: cloneMenu } = useCloneMenu()
  const { mutateAsync: createMenu } = useCreateBlankMenu()
  const {
    templates,
    datedMenus,
    isLoading,
    isError: isMenusError,
    refetch: refetchMenus,
  } = useBranchMenus(branchSlug)

  // hôm nay theo giờ server (múi giờ VN) — khớp với chế độ "Theo tuần"
  const { today } = useMenuClock()
  const allMenus = useMemo(
    () => [...templates, ...datedMenus],
    [templates, datedMenus],
  )

  const [sourceSlug, setSourceSlug] = useState<string | undefined>(
    lockedSource?.slug,
  )
  // Chỉ đọc lúc mở (mount): dialog đóng là form bị gỡ, mở lại là lựa chọn mới
  const [initial] = useState(initialSelection)
  const initialDate =
    initial?.type === 'dated' ? toDateKey(initial.date) : undefined
  const initialSourceSlug =
    initial?.type === 'dated' ? initial.sourceSlug : undefined
  const [cloneType, setCloneType] = useState<CloneMenuType>(
    initial?.type ?? 'dated',
  )
  const [contentChoice, setContentChoice] = useState<CloneMenuContent>('copy')
  const [selectedDates, setSelectedDates] = useState<string[]>([])
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [blankRun, setBlankRun] = useState<IBlankRun | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  // chống bấm đúp: state chưa kịp cập nhật giữa hai lần bấm
  const creatingRef = useRef(false)
  const [conflict, setConflict] = useState<{
    payload: IClonePayload
    dates: string[]
  } | null>(null)

  // ----- bước -----
  const steps = useMemo(
    () => getCloneWizardSteps({ canCopy, isDuplicate: !!lockedSource }),
    [canCopy, lockedSource],
  )
  const [stepIndex, setStepIndex] = useState(0)
  const stepId: CloneWizardStepId = steps[stepIndex]
  // Thông báo ở đầu bước Ngày (bị bỏ ngày / đổi loại); cái mới thay cái cũ
  const [notice, setNotice] = useState<string | null>(null)
  // Người dùng đã tự đổi loại / món / nguồn (không tính nguồn mặc định tự chọn khi tải xong)
  const [hasEdited, setHasEdited] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const prevStepRef = useRef(stepIndex)
  // Tháng lịch giữ ở đây để không mất khi rời bước Ngày; mở sẵn ngày → mở đúng tháng đó
  const [calendarMonth, setCalendarMonth] = useState<Date | undefined>(() =>
    initialDate && !moment(initialDate).isSame(moment(today), 'month')
      ? moment(initialDate).startOf('month').toDate()
      : undefined,
  )
  // Ngày / thứ đã chọn sẵn: chọn sẵn chưa phải là "đã sửa" (đóng không cần hỏi lại)
  const [baseline, setBaseline] = useState<{
    dates: string[]
    weekdays: number[]
  }>({ dates: [], weekdays: [] })
  const initialAppliedRef = useRef(!initial)

  // Đổi bước: nút vừa bấm có thể biến mất (Tiếp tục → Tạo, bước trên thanh bước)
  // → đưa focus về tiêu đề bước mới để bàn phím / trình đọc màn hình không lạc
  useEffect(() => {
    if (prevStepRef.current === stepIndex) return
    prevStepRef.current = stepIndex
    bodyRef.current?.querySelector<HTMLElement>('h3')?.focus({
      preventScroll: true,
    })
  }, [stepIndex])

  const sourceOptions = useMemo(() => {
    const templateOptions = [...templates].sort(
      (a, b) => getMenuDayIndex(a) - getMenuDayIndex(b),
    )
    const datedOptions = datedMenus
      .filter((m) => toDateKey(m.date) >= today || m.slug === sourceSlug)
      .sort((a, b) => toDateKey(a.date).localeCompare(toDateKey(b.date)))
    return { templateOptions, datedOptions }
  }, [templates, datedMenus, today, sourceSlug])
  const hasSourceOptions =
    sourceOptions.templateOptions.length + sourceOptions.datedOptions.length > 0

  // nguồn mặc định chỉ tính một lần, khi đã có danh sách menu;
  // nguồn chọn sẵn (mở từ ô "Chưa tạo") thắng nếu có trong danh sách và được chép
  useEffect(() => {
    if (sourceSlug !== undefined || isLoading) return
    const preferred =
      canCopy && initialSourceSlug
        ? [...sourceOptions.templateOptions, ...sourceOptions.datedOptions].find(
            (m) => m.slug === initialSourceSlug,
          )
        : undefined
    const fallback =
      preferred ??
      getDefaultSourceMenu(allMenus, today) ??
      sourceOptions.templateOptions[0] ??
      sourceOptions.datedOptions[0]
    if (fallback) setSourceSlug(fallback.slug)
  }, [
    sourceSlug,
    isLoading,
    canCopy,
    initialSourceSlug,
    allMenus,
    today,
    sourceOptions,
  ])

  const source = useMemo<IMenu | undefined>(() => {
    if (!sourceSlug) return undefined
    return (
      allMenus.find((m) => m.slug === sourceSlug) ??
      (lockedSource?.slug === sourceSlug ? lockedSource : undefined) ??
      ({ slug: sourceSlug } as IMenu)
    )
  }, [allMenus, sourceSlug, lockedSource])

  // Không được chép / chi nhánh chưa có gì để chép → chỉ còn "Bắt đầu trống".
  // Tải danh sách lỗi thì chưa biết có gì để chép → không khoá thẻ, hiện "Thử lại".
  const copyUnavailable =
    !lockedSource && !isLoading && !isMenusError && !hasSourceOptions
  const content: CloneMenuContent = lockedSource
    ? 'copy'
    : !canCopy || copyUnavailable
      ? 'blank'
      : contentChoice
  const isTemplate = cloneType === 'template'
  const isBlank = content === 'blank'
  const busy = isSubmitting || isCreating
  // Đang soạn: chưa gửi, chưa sang màn tiến trình → được đổi bước
  const editing = !busy && !blankRun

  useEffect(() => {
    onBusyChange?.(busy)
  }, [busy, onBusyChange])

  // Giống wizard tạo món: đã đổi bất kỳ lựa chọn nào (loại, món, nguồn, ngày / thứ) là đang soạn dở.
  // Đã sang màn tiến trình thì thực đơn đã được tạo → không còn gì "đang soạn dở"
  const sameAsBaseline = <T,>(list: T[], base: T[]) =>
    list.length === base.length && list.every((v) => base.includes(v))
  const dirty =
    !blankRun &&
    (hasEdited ||
      !sameAsBaseline(selectedDates, baseline.dates) ||
      !sameAsBaseline(selectedWeekdays, baseline.weekdays))
  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  const statusFor = (
    date: string,
    src: IMenu | undefined,
    blank: boolean,
  ): CloneDateStatus => {
    if (blank) return getBlankDateStatus(date, allMenus, today)
    return src
      ? getCloneDateStatus(date, allMenus, false, src, today)
      : 'blocked'
  }
  const getStatus = (date: string) => statusFor(date, source, isBlank)

  const templateByDate = useMemo(
    () => new Map(templates.map((m) => [toDateKey(m.date), m])),
    [templates],
  )
  const templateDays = useMemo(
    () => new Set(templates.map((m) => getMenuDayIndex(m))),
    [templates],
  )

  // Chọn sẵn ngày / thứ một lần, khi đã biết trạng thái: danh sách đã tải và (chép) đã có nguồn.
  // Người dùng đổi gì trước đó thì thôi không chọn sẵn nữa.
  const initialStatusReady =
    !isLoading && !isMenusError && (isTemplate || isBlank || !!source)
  const initialDateStatus =
    initialDate && initialStatusReady ? getStatus(initialDate) : undefined
  const hasSelection = selectedDates.length + selectedWeekdays.length > 0
  useEffect(() => {
    if (initialAppliedRef.current || !initialStatusReady) return
    initialAppliedRef.current = true
    if (hasEdited || hasSelection || !initial) return
    if (initial.type === 'template') {
      if (templateDays.has(initial.dayIndex)) return
      setSelectedWeekdays([initial.dayIndex])
      setBaseline({ dates: [], weekdays: [initial.dayIndex] })
      return
    }
    if (!initialDate || initialDateStatus === 'blocked') return
    setSelectedDates([initialDate])
    setBaseline({ dates: [initialDate], weekdays: [] })
  }, [
    initialStatusReady,
    hasEdited,
    hasSelection,
    initial,
    initialDate,
    initialDateStatus,
    templateDays,
  ])

  const getTargetDate = (dayIndex: number) =>
    getNextFreeDateForWeekday(dayIndex, allMenus, today)

  // Chế độ mẫu chỉ tạo cho thứ chưa có mẫu (thứ đã có mẫu bị khoá)
  const targetDates = useMemo(() => {
    if (!isTemplate) return [...selectedDates].sort()
    return selectedWeekdays
      .filter((dayIndex) => !templateDays.has(dayIndex))
      .map((dayIndex) => getNextFreeDateForWeekday(dayIndex, allMenus, today))
      .sort()
  }, [
    isTemplate,
    selectedDates,
    selectedWeekdays,
    templateDays,
    allMenus,
    today,
  ])

  const summary = useMemo(() => {
    if (isBlank) {
      const create = isTemplate
        ? targetDates
        : targetDates.filter(
            (d) => getBlankDateStatus(d, allMenus, today) === 'create',
          )
      return { create, overwrite: [] as string[] }
    }
    if (!source) return { create: [], overwrite: [] }
    return summarizeCloneDates(targetDates, allMenus, isTemplate, source, today)
  }, [isBlank, isTemplate, source, targetDates, allMenus, today])

  const willResetTodayStock = !isTemplate && summary.overwrite.includes(today)
  const createCount = summary.create.length
  const overwriteCount = summary.overwrite.length
  const total = createCount + overwriteCount
  const isAtMax = selectedDates.length >= MAX_CLONE_DATES

  const weekdayName = (dayIndex: number) =>
    t(`dayOfWeek.${dayIndex}`, { ns: 'common' })
  const getMenuLabel = (menu: IMenu) => getCloneMenuLabel(menu, t, today)

  const getBlockedReason = (date: string) => {
    const template = templateByDate.get(date)
    if (template)
      return t('menu.cloneBlockedTemplateDay', {
        day: weekdayName(getMenuDayIndex(template)),
      })
    if (isBlank) {
      return date >= today
        ? t('menu.cloneBlockedBlankHasMenu')
        : t('menu.cloneBlockedOther')
    }
    if (source?.date && toDateKey(source.date) === date)
      return t('menu.cloneBlockedSource')
    return t('menu.cloneBlockedOther')
  }

  // ----- điều hướng giữa các bước -----
  const goTo = (index: number) => {
    if (!editing || index < 0 || index >= steps.length || index === stepIndex)
      return
    // Thông báo chỉ sống trong bước Ngày: rời bước (bằng bất kỳ cách nào) là mất
    if (stepId === 'dates') setNotice(null)
    setStepIndex(index)
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }

  const stepLabel = (id: CloneWizardStepId) => {
    switch (id) {
      case 'type':
        return t('menu.wizardStepType')
      case 'items':
        return t('menu.wizardStepItems')
      case 'dates':
        return t(isTemplate ? 'menu.wizardStepWeekdays' : 'menu.wizardStepDates')
      default:
        return t('menu.wizardStepConfirm')
    }
  }

  // Đổi nguồn / cách lấy món: bỏ các ngày vừa thành không chọn được và báo lại
  const pruneDates = (src: IMenu | undefined, blank: boolean) => {
    const dropped = selectedDates
      .filter((d) => statusFor(d, src, blank) === 'blocked')
      .sort()
    if (dropped.length === 0) return
    setSelectedDates((prev) => prev.filter((d) => !dropped.includes(d)))
    setNotice(
      t('menu.wizardNoticeDropped', { dates: formatDayMonth(dropped) }),
    )
  }

  const handleSourceChange = (slug: string) => {
    setHasEdited(true)
    setSourceSlug(slug)
    pruneDates(
      allMenus.find((m) => m.slug === slug),
      false,
    )
  }

  const handleContentChange = (value: CloneMenuContent) => {
    setHasEdited(true)
    setContentChoice(value)
    pruneDates(source, value === 'blank')
  }

  const handleTypeChange = (value: CloneMenuType) => {
    setHasEdited(true)
    const hadSelection = selectedDates.length + selectedWeekdays.length > 0
    setCloneType(value)
    setSelectedDates([])
    setSelectedWeekdays([])
    setNotice(hadSelection ? t('menu.wizardNoticeTypeChanged') : null)
  }

  const addQuickDates = (dates: string[]) => {
    setSelectedDates((prev) => {
      const next = new Set(prev)
      for (const d of dates) {
        if (next.size >= MAX_CLONE_DATES) break
        if (getStatus(d) !== 'blocked') next.add(d)
      }
      return [...next].sort()
    })
  }

  const nextWeekMonday = moment(today)
    .startOf('isoWeek')
    .add(1, 'week')
    .format('YYYY-MM-DD')

  const handleQuickPick = (pick: CloneQuickPick) =>
    addQuickDates(
      pick === 'next7Days' ? nextDays(today, 7) : nextDays(nextWeekMonday, 7),
    )

  const toggleWeekday = (dayIndex: number) => {
    setSelectedWeekdays((prev) =>
      prev.includes(dayIndex)
        ? prev.filter((d) => d !== dayIndex)
        : [...prev, dayIndex],
    )
  }

  const openTemplate = (template: IMenu) => {
    const go = onNavigate ?? navigate
    onDone()
    go(`${ROUTE.STAFF_MENU_AND_PRODUCT_MANAGEMENT}/${template.slug}`)
  }

  const finish = (created: number, overwritten: number) => {
    showToast(
      overwritten === 0
        ? t('menu.cloneBlankSuccess', { count: created })
        : t('menu.cloneSuccess', { create: created, overwrite: overwritten }),
    )
    queryClient.invalidateQueries({ queryKey: ['menus'] })
    onDone()
  }

  const submit = async (payload: IClonePayload, overwritten: number) => {
    setIsSubmitting(true)
    try {
      await cloneMenu(payload)
      finish(payload.dates.length - overwritten, overwritten)
    } catch (error) {
      const data = isAxiosError<IApiErrorResponse>(error)
        ? error.response?.data
        : undefined
      // Chế độ mẫu không bao giờ thay món của mẫu đã có → không hỏi lại
      if (
        data?.statusCode === MENU_EXISTS_CODE &&
        !payload.overwrite &&
        !payload.isTemplate
      ) {
        setConflict({ payload, dates: extractMenuDates(data.message) })
        return
      }
      showErrorToast(data?.statusCode ?? 0, data?.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  // ----- "Bắt đầu trống": mỗi ngày một lần POST /menu, tuần tự -----
  const runBlank = async (dates: string[], runIsTemplate: boolean) => {
    if (creatingRef.current || dates.length === 0) return
    creatingRef.current = true
    setIsCreating(true)
    // lỗi không thử lại được từ lượt trước vẫn còn → chưa thể coi là xong hết
    const remainingFailures = blankRun
      ? Object.keys(blankRun.failures).filter((d) => !dates.includes(d)).length
      : 0
    const allDates = blankRun?.dates ?? dates
    setBlankRun((prev) => {
      const base = prev ?? {
        dates,
        isTemplate: runIsTemplate,
        statuses: {},
        failures: {},
      }
      const failures = { ...base.failures }
      for (const d of dates) delete failures[d]
      return {
        ...base,
        failures,
        statuses: {
          ...base.statuses,
          ...Object.fromEntries(dates.map((d) => [d, 'pending' as const])),
        },
      }
    })
    const setStatus = (date: string, status: CloneMenuCreateStatus) =>
      setBlankRun((prev) =>
        prev
          ? { ...prev, statuses: { ...prev.statuses, [date]: status } }
          : prev,
      )
    try {
      const { succeeded, failed } = await createMenusSequentially(
        dates,
        (date) => createMenu({ date, branchSlug, isTemplate: runIsTemplate }),
        setStatus,
      )
      if (succeeded.length > 0) {
        queryClient.invalidateQueries({ queryKey: ['menus'] })
      }
      if (failed.length === 0 && remainingFailures === 0) {
        creatingRef.current = false
        setIsCreating(false)
        showToast(t('menu.cloneBlankSuccess', { count: allDates.length }))
        onDone()
        return
      }
      setBlankRun((prev) =>
        prev
          ? {
              ...prev,
              failures: {
                ...prev.failures,
                ...Object.fromEntries(failed.map((f) => [f.date, f])),
              },
            }
          : prev,
      )
    } finally {
      creatingRef.current = false
      setIsCreating(false)
    }
  }

  const retryableDates = blankRun
    ? blankRun.dates.filter((d) => blankRun.failures[d]?.retryable)
    : []

  const handleRetry = () => {
    if (!blankRun) return
    runBlank(retryableDates, blankRun.isTemplate)
  }

  const getFailureText = (failure: CreateMenuFailure) => {
    const key = getErrorMessageKey(failure.code)
    if (key) return t(key, { ns: 'toast' })
    return failure.message?.trim() || t('toast.requestFailed', { ns: 'toast' })
  }

  const canSubmit = !!branchSlug && total > 0 && (isBlank || !!source)

  const handleSubmit = () => {
    if (!canSubmit || busy) return
    if (isBlank) {
      runBlank(summary.create, isTemplate)
      return
    }
    if (!source) return
    submit(
      {
        slug: source.slug,
        dates: [...summary.create, ...summary.overwrite].sort(),
        isTemplate,
        overwrite: !isTemplate && overwriteCount > 0,
      },
      overwriteCount,
    )
  }

  const handleConfirmOverwrite = () => {
    if (!conflict) return
    const { payload, dates } = conflict
    setConflict(null)
    const overwritten = new Set([
      ...summary.overwrite,
      ...dates.filter((d) => payload.dates.includes(d)),
    ]).size
    submit({ ...payload, overwrite: true }, overwritten)
  }

  // ----- danh sách "Đã chọn" -----
  const toDatedItem = (date: string): ICloneSelectionItem => ({
    key: date,
    label: `${weekdayName(moment(date).isoWeekday() - 1)}, ${moment(date).format('DD/MM')}`,
    onRemove: () => setSelectedDates((prev) => prev.filter((d) => d !== date)),
  })

  const toWeekdayItem = (date: string): ICloneSelectionItem => {
    const dayIndex = moment(date).isoWeekday() - 1
    return {
      key: date,
      label: `${weekdayName(dayIndex)} · ${moment(date).format('DD/MM')}`,
      onRemove: () =>
        setSelectedWeekdays((prev) => prev.filter((d) => d !== dayIndex)),
    }
  }

  const toItem = isTemplate ? toWeekdayItem : toDatedItem
  const createItems = summary.create.map(toItem)
  const overwriteItems = summary.overwrite.map(toItem)

  const verb = lockedSource
    ? 'cloneSubmitDuplicate'
    : isBlank
      ? 'cloneSubmitCreateBlank'
      : 'cloneSubmitCreate'
  const submitLabel = t(`menu.${verb}`, { count: total })

  const summaryText =
    total === 0
      ? ''
      : overwriteCount === 0
        ? t('menu.cloneSummaryCreateOnly', { create: createCount })
        : createCount === 0
          ? t('menu.cloneSummaryOverwriteOnly', { overwrite: overwriteCount })
          : t('menu.cloneSummary', {
              create: createCount,
              overwrite: overwriteCount,
            })

  const renderBlankProgress = (run: IBlankRun) => {
    const toLabel = (date: string) =>
      (run.isTemplate ? toWeekdayItem : toDatedItem)(date).label
    const statuses = run.dates.map((d) => run.statuses[d] ?? 'pending')
    const failedCount = statuses.filter((st) => st === 'failed').length
    const processed = statuses.filter(
      (st) => st === 'done' || st === 'failed',
    ).length
    return (
      <CloneMenuCreateProgress
        items={run.dates.map((date) => {
          const failure = run.failures[date]
          return {
            key: date,
            label: toLabel(date),
            status: run.statuses[date] ?? 'pending',
            error: failure ? getFailureText(failure) : undefined,
          }
        })}
        done={processed}
        total={run.dates.length}
        running={isCreating}
        failed={failedCount}
      />
    )
  }

  // Thông báo đầu thân: chưa có chi nhánh / không tải được danh sách thực đơn
  const renderNotices = () => {
    if (!branchSlug) {
      return (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-[13px] text-destructive"
        >
          <CircleAlert className="mt-px h-4 w-4 shrink-0" />
          {t('menu.cloneNoBranch')}
        </p>
      )
    }
    if (!isMenusError) return null
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-[13px] text-destructive"
      >
        <span className="flex min-w-0 flex-1 items-start gap-2">
          <CircleAlert className="mt-px h-4 w-4 shrink-0" />
          {t('menu.cloneMenusLoadError')}
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={refetchMenus}
        >
          {t('menu.cloneMenusLoadRetry')}
        </Button>
      </div>
    )
  }

  const renderStep = () => {
    switch (stepId) {
      case 'type':
        return (
          <CloneMenuTypeStep
            value={cloneType}
            onChange={handleTypeChange}
            disabled={busy}
          />
        )
      case 'items':
        return (
          <CloneMenuItemsStep
            content={content}
            onContentChange={handleContentChange}
            canCopy={canCopy}
            copyUnavailable={copyUnavailable}
            sourceSlug={sourceSlug}
            source={source}
            datedOptions={sourceOptions.datedOptions}
            templateOptions={sourceOptions.templateOptions}
            onSourceChange={handleSourceChange}
            getMenuLabel={getMenuLabel}
            isLoading={isLoading}
            disabled={busy}
          />
        )
      case 'dates':
        return (
          <CloneMenuDatesStep
            isTemplate={isTemplate}
            isBlank={isBlank}
            sourceLabel={source && !isBlank ? getMenuLabel(source) : undefined}
            maxDates={MAX_CLONE_DATES}
            notice={notice}
            onDismissNotice={() => setNotice(null)}
            calendarMonth={calendarMonth}
            onCalendarMonthChange={setCalendarMonth}
            isLoading={isLoading}
            disabled={busy}
            today={today}
            selectedDates={selectedDates}
            isAtMax={isAtMax}
            getStatus={getStatus}
            getBlockedReason={getBlockedReason}
            onDatesChange={(dates) =>
              setSelectedDates(dates.slice(0, MAX_CLONE_DATES))
            }
            onQuickPick={handleQuickPick}
            onClearDates={() => setSelectedDates([])}
            templates={templates}
            selectedWeekdays={selectedWeekdays}
            getTargetDate={getTargetDate}
            onToggleWeekday={toggleWeekday}
            onOpenTemplate={openTemplate}
            createItems={createItems}
            overwriteItems={overwriteItems}
          />
        )
      default: {
        const existingCount = (date: string) => {
          const existing = datedMenus.find((m) => toDateKey(m.date) === date)
          return existing ? countMenuProducts(existing) : 0
        }
        return (
          <CloneMenuConfirmStep
            type={cloneType}
            today={today}
            copySource={isBlank ? undefined : source}
            createLabels={createItems.map((item) => item.label)}
            overwriteRows={overwriteItems.map((item) => ({
              label: item.label,
              from: existingCount(item.key),
              to: source ? countMenuProducts(source) : 0,
            }))}
            showTodayStockWarning={willResetTodayStock}
            canEditItems={steps.includes('items')}
            onEdit={(id) => goTo(steps.indexOf(id))}
            disabled={busy}
          />
        )
      }
    }
  }

  // Màn tiến trình "Bắt đầu trống": giữ chân như trước (Hủy + Đang tạo / Đóng + Thử lại)
  const renderBlankRunActions = () => {
    if (isCreating) {
      return (
        <>
          <Button type="button" variant="outline" disabled>
            {t('menu.cancel')}
          </Button>
          <Button type="button" disabled>
            <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
            {t('menu.cloneCreateStatusRunning')}
          </Button>
        </>
      )
    }
    if (retryableDates.length === 0) {
      return (
        <Button type="button" onClick={onDone}>
          {t('menu.close')}
        </Button>
      )
    }
    return (
      <>
        <Button type="button" variant="outline" onClick={onDone}>
          {t('menu.close')}
        </Button>
        <Button type="button" onClick={handleRetry}>
          {t('menu.retryCount', { count: retryableDates.length })}
        </Button>
      </>
    )
  }

  const renderFooter = () => {
    if (blankRun) {
      return (
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t pt-4 [&>button]:grow sm:[&>button]:grow-0">
          {renderBlankRunActions()}
        </div>
      )
    }

    // Trái: "Hủy" ở bước đầu (và khi đang gửi, như trước) / "Quay lại" — cùng kiểu wizard tạo món
    const left =
      stepIndex === 0 || isSubmitting ? (
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={onCancel ?? onDone}
        >
          {t('menu.cancel')}
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          onClick={() => goTo(stepIndex - 1)}
        >
          <ArrowLeft />
          {t('menu.wizardBack')}
        </Button>
      )

    // Phải: "Tiếp tục" / nút khoá khi chưa chọn ngày / nút gửi ở Xác nhận
    let right
    if (stepId === 'confirm') {
      right = (
        <Button
          key="submit"
          type="button"
          disabled={isLoading || busy || !canSubmit}
          onClick={handleSubmit}
        >
          {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {submitLabel}
        </Button>
      )
    } else if (stepId === 'dates' && total === 0) {
      right = (
        <Button key="empty" type="button" disabled>
          {t(
            isTemplate
              ? 'menu.cloneSubmitEmptyTemplate'
              : 'menu.cloneSubmitEmpty',
          )}
        </Button>
      )
    } else {
      // "Chép" mà chưa có nguồn (đang tải / tải lỗi) → chưa đi tiếp được
      const blocked = stepId === 'items' && !isBlank && !source
      right = (
        <Button
          key="next"
          type="button"
          disabled={blocked}
          onClick={() => goTo(stepIndex + 1)}
        >
          {t('menu.wizardNext')}
          <ArrowRight />
        </Button>
      )
    }

    const showSummary =
      (stepId === 'dates' || stepId === 'confirm') && !!summaryText

    // Mobile: tóm tắt một hàng riêng ở trên, hai nút chia đôi hàng dưới.
    // Desktop: tóm tắt bên trái; không có tóm tắt thì nút trái / phải dạt hai bên.
    return (
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2.5 border-t pt-4">
        {showSummary && (
          <p className="basis-full text-sm text-muted-foreground sm:min-w-0 sm:flex-1 sm:basis-auto">
            {summaryText}
          </p>
        )}
        <div className="flex flex-1 sm:flex-none [&>button]:flex-1">{left}</div>
        <div className="flex flex-1 sm:ml-auto sm:flex-none [&>button]:flex-1">
          {right}
        </div>
      </div>
    )
  }

  return (
    // Thanh bước và chân cố định; chỉ phần thân cuộn. -mx/px để thanh cuộn
    // nằm sát mép dialog, py để viền focus của ô đầu / cuối không bị cắt.
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0">
        <WizardStepper
          steps={steps.map(stepLabel)}
          current={stepIndex}
          onJump={editing ? (i) => i < stepIndex && goTo(i) : undefined}
          jumpLabel={(name) => t('menu.wizardStepJump', { name })}
        />
      </div>

      <div
        ref={bodyRef}
        className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:-mx-6 sm:px-6"
      >
        {blankRun ? (
          renderBlankProgress(blankRun)
        ) : (
          <div className="flex flex-col gap-4">
            {renderNotices()}
            {renderStep()}
          </div>
        )}
      </div>

      {renderFooter()}

      <AlertDialog
        open={!!conflict}
        onOpenChange={(open) => !open && setConflict(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('menu.cloneConfirmTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {conflict?.dates.length
                ? t('menu.cloneConfirmOverwrite', {
                    dates: formatDayMonth(conflict.dates),
                  })
                : t('menu.cloneConfirmOverwriteGeneric')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('menu.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmOverwrite}>
              {t('menu.cloneConfirmAction')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
