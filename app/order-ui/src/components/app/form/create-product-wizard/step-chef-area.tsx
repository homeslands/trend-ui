import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useFieldArray, useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Info } from 'lucide-react'

import {
  Button,
  Checkbox,
  FormControl,
  FormField,
  FormItem,
  FormMessage,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui'
import { useBranch, useGetChefAreas } from '@/hooks'
import { cn } from '@/lib/utils'
import type { TCreateProductWizardFormValues } from '@/schemas'
import { useUserStore } from '@/stores'
import type { IBranch } from '@/types'

interface IChefAreaRowProps {
  branch: IBranch
  // Vị trí trong mảng chefAreas, -1 khi chưa tích
  index: number
  autoSelect: boolean
  onToggle: (branchSlug: string, checked: boolean, defaultChefArea?: string) => void
  onAutoSelect: (branchSlug: string, chefArea: string | null) => void
}

function ChefAreaRow({ branch, index, autoSelect, onToggle, onAutoSelect }: IChefAreaRowProps) {
  const { t } = useTranslation(['product'])
  const { control } = useFormContext<TCreateProductWizardFormValues>()
  const { data, isLoading, isError, refetch } = useGetChefAreas(branch.slug)
  const checkboxId = useId()

  const areas = data?.result ?? []
  const loaded = !isLoading && !!data
  const failed = isError && !data
  const defaultChefArea = areas[0]?.slug
  const empty = loaded && areas.length === 0
  const checked = index >= 0
  const selectAria = t('product.wizardChefAreaSelectAria', { name: branch.name })

  useEffect(() => {
    if (autoSelect && loaded) onAutoSelect(branch.slug, defaultChefArea ?? null)
  }, [autoSelect, loaded, defaultChefArea, branch.slug, onAutoSelect])

  let right: React.ReactNode
  if (isLoading) {
    right = (
      <div
        data-testid="chef-area-row-loading"
        aria-busy="true"
        className="h-9 w-full animate-pulse rounded-md bg-muted"
      />
    )
  } else if (failed) {
    right = (
      <div className="flex items-center justify-between gap-2 text-sm sm:justify-end">
        <span className="min-w-0 break-words text-destructive">
          {t('product.wizardChefAreaLoadError')}
        </span>
        <Button type="button" variant="outline" size="sm" onClick={() => refetch()}>
          {t('product.wizardChefAreaRetry')}
        </Button>
      </div>
    )
  } else if (empty) {
    right = (
      <span className="text-sm text-muted-foreground sm:block sm:text-right">
        {t('product.wizardChefAreaEmpty')}
      </span>
    )
  } else if (checked) {
    right = (
      <FormField
        control={control}
        name={`chefAreas.${index}.chefArea`}
        render={({ field }) => (
          <FormItem className="min-w-0">
            <Select value={field.value} onValueChange={field.onChange}>
              <FormControl>
                <SelectTrigger aria-label={selectAria}>
                  <SelectValue placeholder={t('product.wizardChefAreaPlaceholder')} />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {areas.map((a) => (
                  <SelectItem key={a.slug} value={a.slug}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
    )
  } else {
    // Chưa tích: ô chọn khoá lại
    right = (
      <Select disabled>
        <SelectTrigger aria-label={selectAria}>
          <SelectValue placeholder={t('product.wizardChefAreaPlaceholder')} />
        </SelectTrigger>
      </Select>
    )
  }

  return (
    <li
      className={cn(
        'flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4',
        empty && 'opacity-60',
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Checkbox
          id={checkboxId}
          checked={checked}
          // Bỏ tích luôn được; tích chỉ khi đã có khu bếp
          disabled={!checked && !(loaded && areas.length > 0)}
          aria-label={t('product.wizardChefAreaSellAt', { name: branch.name })}
          onCheckedChange={(v) => onToggle(branch.slug, v === true, defaultChefArea)}
        />
        <label htmlFor={checkboxId} className="min-w-0 break-words text-sm font-medium">
          {branch.name}
        </label>
      </div>
      <div className="w-full min-w-0 pl-[26px] sm:w-56 sm:shrink-0 sm:pl-0">
        {right}
      </div>
    </li>
  )
}

interface ICreateProductStepChefAreaProps {
  // Đã chạy tự tích chi nhánh của người tạo (một lần cho cả wizard)
  initialized: boolean
  onInitialized: () => void
}

export default function CreateProductStepChefArea({
  initialized,
  onInitialized,
}: ICreateProductStepChefAreaProps) {
  const { t } = useTranslation(['product'])
  const { control, getValues } = useFormContext<TCreateProductWizardFormValues>()
  const { fields, append, remove } = useFieldArray({ control, name: 'chefAreas' })
  const userBranch = useUserStore((s) => s.userInfo?.branch?.slug)
  const { data, isLoading, isError, refetch } = useBranch()

  const branches = data?.result ?? []
  const branchesLoaded = !isLoading && !!data
  const hasUserBranch = !!userBranch && branches.some((b) => b.slug === userBranch)

  const autoDoneRef = useRef(initialized)
  const [autoDone, setAutoDone] = useState(initialized)

  const resolveAutoSelect = useCallback(
    (branchSlug: string | null, chefArea: string | null) => {
      if (autoDoneRef.current) return
      autoDoneRef.current = true
      if (
        branchSlug &&
        chefArea &&
        !getValues('chefAreas').some((c) => c.branch === branchSlug)
      ) {
        append({ branch: branchSlug, chefArea }, { shouldFocus: false })
      }
      setAutoDone(true)
      onInitialized()
    },
    [append, getValues, onInitialized],
  )

  // Người tạo không có chi nhánh (hoặc chi nhánh không còn trong danh sách): không tự tích gì
  useEffect(() => {
    if (branchesLoaded && !hasUserBranch) resolveAutoSelect(null, null)
  }, [branchesLoaded, hasUserBranch, resolveAutoSelect])

  const handleToggle = (branchSlug: string, next: boolean, defaultChefArea?: string) => {
    const i = fields.findIndex((f) => f.branch === branchSlug)
    if (next && i < 0 && defaultChefArea) {
      append({ branch: branchSlug, chefArea: defaultChefArea }, { shouldFocus: false })
    }
    if (!next && i >= 0) remove(i)
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <div className="h-10 animate-pulse rounded-md bg-muted" />
        <div className="h-10 animate-pulse rounded-md bg-muted" />
      </div>
    )
  }

  if (isError && !data) {
    return (
      <div className="flex flex-col items-start gap-2 text-sm">
        <span className="text-destructive">{t('product.wizardBranchesLoadError')}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => refetch()}>
          {t('product.wizardChefAreaRetry')}
        </Button>
      </div>
    )
  }

  if (branches.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('product.wizardBranchesEmpty')}</p>
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-md border">
        <div className="flex items-center justify-between gap-4 bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          <span>{t('product.wizardChefAreaSellColumn')}</span>
          <span className="hidden sm:block sm:w-56">{t('product.wizardChefAreaColumn')}</span>
        </div>
        <ul className="divide-y border-t">
          {branches.map((b) => (
            <ChefAreaRow
              key={b.slug}
              branch={b}
              index={fields.findIndex((f) => f.branch === b.slug)}
              autoSelect={!initialized && b.slug === userBranch}
              onToggle={handleToggle}
              onAutoSelect={resolveAutoSelect}
            />
          ))}
        </ul>
      </div>
      {fields.length === 0 && autoDone && (
        <div role="note" className="flex gap-2.5 rounded-md bg-muted px-3 py-2.5 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p className="min-w-0 break-words">{t('product.wizardChefAreaNoneWarning')}</p>
        </div>
      )}
    </div>
  )
}
