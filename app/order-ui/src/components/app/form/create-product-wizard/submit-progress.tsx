import { useTranslation } from 'react-i18next'
import { Check, Loader2 } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { ISize } from '@/types'
import { formatCurrency } from '@/utils'
import type {
  CreateProductJobId,
  CreateProductJobStatus,
  ICreateProductWizardInput,
} from '@/utils/create-product-wizard'
import { ChefAreaPairList } from './chef-area-names'

const STATUS_KEYS: Record<CreateProductJobStatus, string> = {
  pending: 'product.wizardJobStatusPending',
  running: 'product.wizardJobStatusRunning',
  done: 'product.wizardJobStatusDone',
  failed: 'product.wizardJobStatusFailed',
}

const getSizeName = (sizes: ISize[], slug: string) =>
  sizes.find((s) => s.slug === slug)?.name ?? slug

interface IJobDotProps {
  status: CreateProductJobStatus
  index: number
}

export function JobDot({ status, index }: IJobDotProps) {
  return (
    <span
      aria-hidden
      className={cn(
        'mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums',
        status === 'pending' && 'bg-muted text-muted-foreground',
        status === 'running' && 'bg-primary/15 text-primary',
        status === 'done' && 'bg-primary text-primary-foreground',
        status === 'failed' && 'bg-destructive text-destructive-foreground',
      )}
    >
      {status === 'running' && (
        <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />
      )}
      {status === 'done' && <Check className="h-3 w-3" strokeWidth={3} />}
      {status === 'failed' && '!'}
      {status === 'pending' && index + 1}
    </span>
  )
}

interface ICreateProductSubmitProgressProps {
  input: ICreateProductWizardInput
  jobs: CreateProductJobId[]
  statuses: Partial<Record<CreateProductJobId, CreateProductJobStatus>>
  sizes: ISize[]
  // Lý do lỗi hiện ở dòng việc bị lỗi
  failedMessage?: string
  // Hộp thông báo dưới danh sách (lỗi ở bước giá / khu bếp / ảnh, xoá lỗi)
  children?: React.ReactNode
}

export default function CreateProductSubmitProgress({
  input,
  jobs,
  statuses,
  sizes,
  failedMessage,
  children,
}: ICreateProductSubmitProgressProps) {
  const { t } = useTranslation(['product'])

  const describe = (
    job: CreateProductJobId,
  ): { title: string; hint: React.ReactNode } => {
    if (job === 'product')
      return {
        title: t('product.wizardJobProduct'),
        hint: input.product.name,
      }
    if (job === 'variants')
      return {
        title: t('product.wizardJobVariants', { count: input.variants.length }),
        hint: input.variants
          .map((v) =>
            t('product.wizardReviewSize', { name: getSizeName(sizes, v.size) }),
          )
          .join(' · '),
      }
    if (job === 'chefAreas')
      return {
        title: t('product.wizardJobChefAreas', {
          count: input.chefAreas.length,
        }),
        hint: <ChefAreaPairList items={input.chefAreas} separator=" · " />,
      }
    return {
      title: t('product.wizardJobImages', { count: input.images.length }),
      hint: t('product.wizardJobImagesHint'),
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-2.5" aria-live="polite">
        {jobs.map((job, i) => {
          const status = statuses[job] ?? 'pending'
          const { title, hint } = describe(job)
          return (
            <li
              key={job}
              className={cn(
                'flex items-start gap-3 rounded-md border px-3 py-2.5 transition-colors',
                status === 'running' && 'border-primary/40',
                status === 'failed' && 'border-destructive bg-destructive/5',
              )}
            >
              <JobDot status={status} index={i} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  className={cn(
                    'text-sm font-medium',
                    status === 'pending' && 'text-muted-foreground',
                  )}
                >
                  {title}
                  <span className="sr-only"> · {t(STATUS_KEYS[status])}</span>
                </span>
                <span
                  className={cn(
                    'break-words text-xs text-muted-foreground',
                    status === 'failed' && 'text-destructive',
                  )}
                >
                  {status === 'failed' ? (failedMessage ?? hint) : hint}
                </span>
              </div>
            </li>
          )
        })}
      </ol>
      {children}
    </div>
  )
}

interface ICreateProductSubmitDoneProps {
  input: ICreateProductWizardInput
  sizes: ISize[]
}

export function CreateProductSubmitDone({
  input,
  sizes,
}: ICreateProductSubmitDoneProps) {
  const { t } = useTranslation(['product'])
  const facts: React.ReactNode[] = [
    ...input.variants.map((v) =>
      t('product.wizardDoneSize', {
        name: getSizeName(sizes, v.size),
        price: formatCurrency(v.price),
      }),
    ),
    input.chefAreas.length > 0 ? (
      <>
        {t('product.wizardDoneChefAreas')}{' '}
        <ChefAreaPairList items={input.chefAreas} separator=", " />
      </>
    ) : (
      t('product.wizardReviewNoChefArea')
    ),
    input.images.length > 0
      ? t('product.wizardDoneImages', { count: input.images.length })
      : t('product.wizardReviewNoImages'),
  ]

  return (
    <div
      role="status"
      className="flex flex-col items-center gap-3 px-2 py-8 text-center sm:py-10"
    >
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary">
        <Check className="h-6 w-6" strokeWidth={2.5} />
      </span>
      <h3 className="max-w-full break-words text-base font-semibold">
        {t('product.wizardDoneTitle', { name: input.product.name })}
      </h3>
      <ul className="flex max-w-full flex-wrap justify-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        {facts.map((fact, i) => (
          <li key={i} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden>·</span>}
            {fact}
          </li>
        ))}
      </ul>
    </div>
  )
}
