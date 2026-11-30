import { useEffect, useRef, useState } from 'react'
import { useForm, type Resolver } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react'

import {
  deleteProductImage,
  updateProduct,
  uploadMultipleProductImages,
  uploadProductImage,
} from '@/api'
import {
  Button,
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
} from '@/components/ui'
import { QUERYKEY } from '@/constants'
import {
  EDIT_PRODUCT_INFO_FIELDS,
  getEditProductInfoDefaults,
  needsDefaultQuantity,
  useEditProductWizardSchema,
} from '@/schemas'
import { useCatalogs } from '@/hooks'
import { useUserStore } from '@/stores'
import type { IProduct } from '@/types'
import { getErrorMessageKey, showToast } from '@/utils'
import {
  canUpdateProduct,
  canUploadProductImages,
  isForbiddenError,
} from '@/utils/create-product-wizard'
import {
  EMPTY_EDIT_PRODUCT_PROGRESS,
  getEditProductJobs,
  getEffectiveMainIndex,
  getImageChanges,
  getInfoChanges,
  getInitialImagesDraft,
  runEditProduct,
  type EditProductJobId,
  type IEditProductApi,
  type IEditProductImagesDraft,
  type IEditProductProgress,
  type IEditProductRunInput,
  type TEditProductInfoValues,
} from '@/utils/edit-product-wizard'
import CreateProductStepInfo from '../create-product-wizard/step-info'
import WizardStepper from '../create-product-wizard/wizard-stepper'
import EditProductSaveProgress from './save-progress'
import EditProductStepImages from './step-images'
import EditProductStepReview from './step-review'

const STEP_LABEL_KEYS = [
  'product.wizardStepInfo',
  'product.wizardStepImages',
  'product.wizardStepReview',
]
const STEP_INFO = 0
const STEP_IMAGES = 1
const STEP_REVIEW = 2
const ALL_STEPS = [STEP_INFO, STEP_IMAGES, STEP_REVIEW]
// Không có quyền sửa thông tin (PATCH /products/:slug): chỉ còn Ảnh → Xem lại
const IMAGES_ONLY_STEPS = [STEP_IMAGES, STEP_REVIEW]
// "Lưu thay đổi" nằm đúng chỗ nút "Tiếp tục": bỏ qua click đến quá sớm sau khi vào bước Xem lại
const REVIEW_ARM_DELAY_MS = 400
const PRODUCT_NAME_EXISTS_CODE = 115001
// Nhóm nút bên phải chân dialog: luôn dạt phải, kể cả khi xuống dòng
const FOOTER_RIGHT = 'ml-auto flex flex-wrap justify-end gap-2'

// Bọc hàm để chỉ đọc import khi gọi (không đọc lúc nạp module)
const editProductApi: IEditProductApi = {
  updateProduct: (data) => updateProduct(data),
  // Tên ảnh nằm trong đường dẫn → mã hoá
  deleteProductImage: (slug, name) =>
    deleteProductImage(slug, encodeURIComponent(name)),
  uploadProductImage: (slug, file) => uploadProductImage(slug, file),
  uploadMultipleProductImages: (slug, files) =>
    uploadMultipleProductImages(slug, files),
}

// edit: đang sửa các bước · running: đang lưu · failed: dừng ở việc lỗi
type TWizardPhase = 'edit' | 'running' | 'failed'
type TJobStatus = 'pending' | 'running' | 'done' | 'failed'
type TJobStatuses = Partial<Record<EditProductJobId, TJobStatus>>

interface IWizardFailure {
  job: EditProductJobId
  code?: number
  message?: string
}

// Gửi đủ trường như form cũ; giữ nguyên trạng thái bán của món
const toUpdatePayload = (
  product: IProduct,
  data: TEditProductInfoValues,
): NonNullable<IEditProductRunInput['info']> => ({
  slug: product.slug,
  name: data.name.trim(),
  description: (data.description ?? '').trim(),
  catalog: data.catalog,
  isLimit: data.isLimit,
  isTopSell: data.isTopSell,
  isNew: data.isNew,
  isCombo: data.isCombo,
  isGift: data.isGift,
  isCustomPrice: data.isCustomPrice,
  isActive: product.isActive,
  ...(needsDefaultQuantity(product, data.isLimit) &&
  data.defaultQuantity !== undefined
    ? { defaultQuantity: data.defaultQuantity }
    : {}),
})

// data = null: không gửi thông tin món (chỉ lưu ảnh)
const toRunInput = (
  product: IProduct,
  data: TEditProductInfoValues | null,
  draft: IEditProductImagesDraft,
): { input: IEditProductRunInput; counts: { remove: number; add: number } } => {
  // jobs và input dựng từ cùng một lần tính
  const infoChanged = !!data && getInfoChanges(product, data).length > 0
  const imageChanges = getImageChanges(product, draft)
  const mainIndex = getEffectiveMainIndex(product, draft)
  return {
    input: {
      slug: product.slug,
      jobs: getEditProductJobs(infoChanged, imageChanges),
      info: infoChanged && data ? toUpdatePayload(product, data) : undefined,
      removeNames: [...draft.removed],
      mainFile: mainIndex !== null ? draft.added[mainIndex] : undefined,
      addFiles: draft.added.filter((_, i) => i !== mainIndex),
    },
    counts: { remove: imageChanges.remove, add: imageChanges.add },
  }
}

function DefaultQuantityField() {
  const { t } = useTranslation(['product'])
  return (
    <FormField
      name="defaultQuantity"
      render={({ field }) => (
        <FormItem className="pb-1.5">
          <FormLabel className="font-normal">
            {t('product.editDefaultQuantity')}{' '}
            <span className="text-destructive">*</span>
          </FormLabel>
          <FormControl>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              value={field.value ?? ''}
              onChange={(e) =>
                field.onChange(
                  e.target.value === '' ? undefined : Number(e.target.value),
                )
              }
            />
          </FormControl>
          <FormDescription className="text-xs">
            {t('product.editDefaultQuantityHint')}
          </FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

interface IEditProductWizardProps {
  product: IProduct
  initialStep: 'info' | 'images'
  // Huỷ khi đang sửa (dialog tự hỏi nếu có thay đổi)
  onClose: () => void
  // Đã lưu xong, hoặc đóng sau khi đã lưu được một phần: đóng không hỏi
  onDone: () => void
  // Báo cho dialog khi không được đóng (đang lưu)
  onBusyChange?: (busy: boolean) => void
  // Báo cho dialog khi có thay đổi chưa lưu (đóng lúc này phải hỏi lại)
  onDirtyChange?: (dirty: boolean) => void
}

export default function EditProductWizard({
  product,
  initialStep,
  onClose,
  onDone,
  onBusyChange,
  onDirtyChange,
}: IEditProductWizardProps) {
  const { t } = useTranslation(['product'])
  const queryClient = useQueryClient()
  // Mở từ trang chi tiết thì chưa có danh mục trong cache: tải khi dialog mở
  const { data: catalogs } = useCatalogs()
  const schema = useEditProductWizardSchema(product)
  const form = useForm<TEditProductInfoValues>({
    resolver: zodResolver(schema) as unknown as Resolver<TEditProductInfoValues>,
    defaultValues: getEditProductInfoDefaults(product),
    mode: 'onTouched',
  })
  const roleName = useUserStore((s) => s.userInfo?.role?.name)
  const canUpload = canUploadProductImages(roleName)
  // Vai trò chỉ được sửa ảnh: không có bước Thông tin, không bao giờ gọi updateProduct.
  // Chốt lúc mở: store đổi giữa chừng không làm mất thông tin đang sửa
  const [imagesOnly] = useState(() => !canUpdateProduct(roleName))
  const visibleSteps = imagesOnly ? IMAGES_ONLY_STEPS : ALL_STEPS
  const [step, setStep] = useState(
    imagesOnly || initialStep === 'images' ? STEP_IMAGES : STEP_INFO,
  )
  const [draft, setDraft] = useState<IEditProductImagesDraft>(() =>
    getInitialImagesDraft(product),
  )
  const bodyRef = useRef<HTMLDivElement>(null)
  // Thời điểm vào bước Xem lại (timestamp, không cần render lại)
  const reviewEnteredAtRef = useRef(0)

  const [phase, setPhase] = useState<TWizardPhase>('edit')
  const [submitted, setSubmitted] = useState<IEditProductRunInput | null>(null)
  const [counts, setCounts] = useState({ remove: 0, add: 0 })
  const [progress, setProgress] = useState<IEditProductProgress>(
    EMPTY_EDIT_PRODUCT_PROGRESS,
  )
  const [statuses, setStatuses] = useState<TJobStatuses>({})
  const [failure, setFailure] = useState<IWizardFailure | null>(null)
  // Đang có một lượt lưu: bỏ qua mọi lần bấm Lưu / Thử lại tiếp theo
  const busyRef = useRef(false)

  const values = form.watch()
  const infoChanges = imagesOnly ? [] : getInfoChanges(product, values)
  const hasChanges =
    infoChanges.length > 0 || draft.added.length > 0 || draft.removed.length > 0
  const showQuantity = needsDefaultQuantity(product, values.isLimit)
  // Chưa lưu được phần nào (vd. lỗi ngay ở việc đầu tiên) → vẫn quay lại sửa được
  const nothingSaved =
    progress.done.length === 0 && progress.removedNames.length === 0

  const busy = phase === 'running'
  useEffect(() => {
    onBusyChange?.(busy)
  }, [busy, onBusyChange])

  const dirty =
    (phase === 'edit' || (phase === 'failed' && nothingSaved)) && hasChanges
  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  const goTo = (target: number) => {
    if (target === STEP_REVIEW) reviewEnteredAtRef.current = Date.now()
    setStep(target)
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }

  const handleNext = async () => {
    if (step === STEP_INFO) {
      const valid = await form.trigger(EDIT_PRODUCT_INFO_FIELDS, {
        shouldFocus: true,
      })
      if (!valid) return
    }
    if (step < STEP_REVIEW) goTo(step + 1)
  }

  const resetSubmission = () => {
    setProgress(EMPTY_EDIT_PRODUCT_PROGRESS)
    setStatuses({})
    setFailure(null)
  }

  // Gọi khi đã giữ busyRef; chạy (hoặc chạy tiếp) các việc còn thiếu
  const execute = async (
    input: IEditProductRunInput,
    from: IEditProductProgress,
  ) => {
    try {
      setSubmitted(input)
      setFailure(null)
      // Việc lỗi lần trước quay về "chờ"; việc đã xong giữ nguyên
      setStatuses((prev) =>
        Object.fromEntries(
          Object.entries(prev).map(([job, status]) => [
            job,
            status === 'failed' ? 'pending' : status,
          ]),
        ),
      )
      setPhase('running')

      const result = await runEditProduct(
        input,
        from,
        editProductApi,
        (job, status) => setStatuses((prev) => ({ ...prev, [job]: status })),
      )

      // Đã lưu được ít nhất một phần → làm mới danh sách và trang chi tiết
      if (
        result.progress.done.length > 0 ||
        result.progress.removedNames.length > 0
      ) {
        void queryClient.invalidateQueries({ queryKey: ['products'] })
        void queryClient.invalidateQueries({
          queryKey: [QUERYKEY.specificProduct, product.slug],
        })
      }

      if (!result.failedJob) {
        showToast(t('product.editSaveSuccess'))
        onDone()
        return
      }

      setProgress(result.progress)
      setFailure({ job: result.failedJob, ...result.error })
      setPhase('failed')
    } finally {
      busyRef.current = false
    }
  }

  // data = null: chỉ lưu ảnh (bỏ qua kiểm tra và gửi thông tin món)
  const submit = (data: TEditProductInfoValues | null) => {
    const { input, counts: jobCounts } = toRunInput(
      product,
      data,
      canUpload ? draft : getInitialImagesDraft(product),
    )
    if (input.jobs.length === 0) {
      busyRef.current = false
      return
    }
    setCounts(jobCounts)
    return execute(input, EMPTY_EDIT_PRODUCT_PROGRESS)
  }

  const handleSave = form.handleSubmit(
    (data) => submit(data),
    () => {
      busyRef.current = false
      goTo(STEP_INFO)
    },
  )

  const handleSaveClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    // Click thứ 2 trở đi của double-click (detail > 1), hoặc click ngay sau khi đổi bước
    if (e.detail > 1) return
    if (Date.now() - reviewEnteredAtRef.current < REVIEW_ARM_DELAY_MS) return
    if (busyRef.current) return
    busyRef.current = true
    void (imagesOnly ? submit(null) : handleSave(e))
  }

  const handleRetry = () => {
    if (busyRef.current || !submitted) return
    busyRef.current = true
    void execute(submitted, progress)
  }

  // Chưa lưu được gì: về bước có lỗi để sửa, dữ liệu giữ nguyên
  const handleBackToEdit = () => {
    const failed = failure
    resetSubmission()
    setPhase('edit')
    goTo(failed?.job === 'info' ? STEP_INFO : STEP_IMAGES)
    if (failed?.job === 'info' && failed.code === PRODUCT_NAME_EXISTS_CODE) {
      form.setError('name', {
        type: 'server',
        message: t('product.wizardNameExists'),
      })
    }
  }

  // BE từ chối tải / xoá ảnh (403): thử lại cũng vô ích
  const imagesForbidden =
    !!failure && failure.job !== 'info' && isForbiddenError(failure)

  const failedMessage = (() => {
    if (imagesForbidden) return t('product.editImagesNotAllowed')
    const key = getErrorMessageKey(failure?.code)
    return key ? t(key, { ns: 'toast' }) : t('product.wizardJobFailed')
  })()

  const steps = visibleSteps.map((i) => t(STEP_LABEL_KEYS[i]))

  const renderBody = () => {
    if (phase !== 'edit' && submitted) {
      return (
        <EditProductSaveProgress
          jobs={submitted.jobs}
          statuses={statuses}
          counts={counts}
          failedMessage={failedMessage}
          canRetry={!imagesForbidden}
          nothingSaved={nothingSaved}
        />
      )
    }
    return (
      <>
        {step === STEP_INFO && (
          <CreateProductStepInfo
            // CatalogSelect chỉ đọc danh mục lúc mount → dựng lại khi danh mục về
            key={catalogs ? 'ready' : 'loading'}
            limitSlot={showQuantity ? <DefaultQuantityField /> : undefined}
            defaultOpen={showQuantity}
          />
        )}
        {step === STEP_IMAGES && (
          <EditProductStepImages
            product={product}
            draft={draft}
            onChange={setDraft}
            canUpload={canUpload}
          />
        )}
        {step === STEP_REVIEW && (
          <EditProductStepReview
            product={product}
            infoChanges={infoChanges}
            draft={draft}
            showInfo={!imagesOnly}
            onEdit={(target) =>
              goTo(target === 'info' ? STEP_INFO : STEP_IMAGES)
            }
          />
        )}
      </>
    )
  }

  const renderFooter = () => {
    if (phase === 'running') {
      return (
        <div className={FOOTER_RIGHT}>
          <Button type="button" disabled>
            <Loader2 className="animate-spin motion-reduce:animate-none" />
            {t('product.editSave')}
          </Button>
        </div>
      )
    }

    if (phase === 'failed') {
      return (
        <>
          {nothingSaved ? (
            <Button type="button" variant="outline" onClick={handleBackToEdit}>
              <ArrowLeft />
              {t('product.wizardBack')}
            </Button>
          ) : (
            <Button type="button" variant="ghost" onClick={onDone}>
              {t('product.wizardClose')}
            </Button>
          )}
          {!imagesForbidden && (
            <div className={FOOTER_RIGHT}>
              <Button type="button" onClick={handleRetry}>
                {t('product.wizardRetry')}
              </Button>
            </div>
          )}
        </>
      )
    }

    const infoIncomplete = !values.name?.trim() || !values.catalog

    return (
      <>
        {step === visibleSteps[0] ? (
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('product.wizardCancel')}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            onClick={() => goTo(step - 1)}
          >
            <ArrowLeft />
            {t('product.wizardBack')}
          </Button>
        )}

        <div className={FOOTER_RIGHT}>
          {step < STEP_REVIEW ? (
            <Button
              key="next"
              type="submit"
              disabled={step === STEP_INFO && infoIncomplete}
            >
              {t('product.wizardNext')}
              <ArrowRight />
            </Button>
          ) : (
            <Button
              key="save"
              type="button"
              disabled={!hasChanges}
              onClick={handleSaveClick}
            >
              {t('product.editSave')}
            </Button>
          )}
        </div>
      </>
    )
  }

  return (
    <Form {...form}>
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault()
          if (phase === 'edit' && step < STEP_REVIEW) void handleNext()
        }}
      >
        <WizardStepper
          steps={steps}
          // Đang lưu / lỗi: dừng ở bước Xem lại, không bấm quay lại được
          current={visibleSteps.indexOf(phase === 'edit' ? step : STEP_REVIEW)}
          onJump={
            phase === 'edit'
              ? (i) => visibleSteps[i] < step && goTo(visibleSteps[i])
              : undefined
          }
        />

        <div
          ref={bodyRef}
          className="-mx-1 min-h-[min(280px,40vh)] flex-1 overflow-y-auto px-1 py-5"
        >
          {renderBody()}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          {renderFooter()}
        </div>
      </form>
    </Form>
  )
}
