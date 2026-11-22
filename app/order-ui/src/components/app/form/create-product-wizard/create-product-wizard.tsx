import { useCallback, useEffect, useRef, useState } from 'react'
import { useForm, useWatch, type Resolver } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  Loader2,
} from 'lucide-react'

import {
  addMultipleProductsToChefArea,
  createProduct,
  createProductVariant,
  deleteProduct,
  getProductBySlug,
  uploadMultipleProductImages,
  uploadProductImage,
} from '@/api'
import { Button, Form } from '@/components/ui'
// Import thẳng file (không qua index dialog): create-product-dialog → wizard → index → vòng lặp
import ProductMenusDialog, {
  type ProductMenusProduct,
} from '@/components/app/dialog/product-menus-dialog'
import { ROUTE } from '@/constants'
import { useSize } from '@/hooks'
import {
  CREATE_PRODUCT_WIZARD_DEFAULTS,
  useCreateProductWizardSchema,
  WIZARD_STEP_FIELDS,
  type TCreateProductWizardFormValues,
  type TCreateProductWizardSchema,
} from '@/schemas'
import { useBranchStore, useUserStore } from '@/stores'
import { getErrorMessageKey, showErrorToast } from '@/utils'
import {
  canUploadProductImages,
  EMPTY_CREATE_PRODUCT_PROGRESS,
  getCreateProductJobs,
  isForbiddenError,
  runCreateProduct,
  type CreateProductJobId,
  type CreateProductJobStatus,
  type ICreateProductApi,
  type ICreateProductError,
  type ICreateProductProgress,
  type ICreateProductWizardInput,
} from '@/utils/create-product-wizard'
import CreateProductStepChefArea from './step-chef-area'
import CreateProductStepImages from './step-images'
import CreateProductStepInfo from './step-info'
import CreateProductStepPrice from './step-price'
import CreateProductStepReview from './step-review'
import CreateProductSubmitProgress, {
  CreateProductSubmitDone,
} from './submit-progress'
import { STEP_CHEF_AREA, STEP_IMAGES } from './wizard-steps'
import WizardStepper from './wizard-stepper'

const STEP_LABEL_KEYS = [
  'product.wizardStepInfo',
  'product.wizardStepPrice',
  'product.wizardStepChefArea',
  'product.wizardStepImages',
  'product.wizardStepReview',
]
const LAST_STEP = STEP_LABEL_KEYS.length - 1
// "Tạo món" nằm đúng chỗ nút "Tiếp tục"/"Bỏ qua": bỏ qua click đến quá sớm sau khi vào bước Xem lại
const REVIEW_ARM_DELAY_MS = 400
const PRODUCT_NAME_EXISTS_CODE = 115001
// Nhóm nút bên phải chân dialog: luôn dạt phải, kể cả khi xuống dòng
const FOOTER_RIGHT = 'ml-auto flex flex-wrap justify-end gap-2'

// Bọc hàm để chỉ đọc import khi gọi (không đọc lúc nạp module)
const createProductApi: ICreateProductApi = {
  createProduct: (data) => createProduct(data),
  createProductVariant: (data) => createProductVariant(data),
  addProductToChefArea: (data) => addMultipleProductsToChefArea(data),
  uploadProductImage: (slug, file) => uploadProductImage(slug, file),
  uploadMultipleProductImages: (slug, files) =>
    uploadMultipleProductImages(slug, files),
  getProductBySlug: (slug) => getProductBySlug(slug),
}

// edit: đang điền các bước · running: đang gửi · failed: lỗi ở bước giá / khu bếp / ảnh · done: đã tạo
type TWizardPhase = 'edit' | 'running' | 'failed' | 'done'
type TJobStatuses = Partial<Record<CreateProductJobId, CreateProductJobStatus>>

interface IWizardFailure extends ICreateProductError {
  job: CreateProductJobId
}

const toWizardInput = (
  data: TCreateProductWizardSchema,
  images: File[],
): ICreateProductWizardInput => ({
  product: {
    name: data.name,
    description: data.description?.trim() || undefined,
    catalog: data.catalog,
    isLimit: data.isLimit,
    isTopSell: data.isTopSell,
    isNew: data.isNew,
    isCombo: data.isCombo,
    isGift: data.isGift,
    isCustomPrice: data.isCustomPrice,
  },
  variants: data.variants.map(({ size, price, costPrice }) =>
    costPrice === undefined ? { size, price } : { size, price, costPrice },
  ),
  images,
  chefAreas: data.chefAreas.map(({ branch, chefArea }) => ({
    branch,
    chefArea,
  })),
})

interface ICreateProductWizardProps {
  onClose: () => void
  // Báo cho dialog khi không được đóng (đang gửi, lỗi ở bước giá, đang xoá món)
  onBusyChange?: (busy: boolean) => void
  // Báo cho dialog khi đang nhập dở (đóng lúc này phải hỏi lại)
  onDirtyChange?: (dirty: boolean) => void
}

export default function CreateProductWizard({
  onClose,
  onBusyChange,
  onDirtyChange,
}: ICreateProductWizardProps) {
  const { t } = useTranslation(['product', 'menu'])
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const schema = useCreateProductWizardSchema()
  // Một form cho cả wizard: quay lại bước trước không mất dữ liệu
  const form = useForm<
    TCreateProductWizardFormValues,
    unknown,
    TCreateProductWizardSchema
  >({
    // zodResolver (không raw) trả về giá trị đã parse; bản 3.x chưa tách kiểu input / output
    resolver: zodResolver(schema) as unknown as Resolver<
      TCreateProductWizardFormValues,
      unknown,
      TCreateProductWizardSchema
    >,
    defaultValues: CREATE_PRODUCT_WIZARD_DEFAULTS,
    mode: 'onTouched',
  })
  const { data: sizeData } = useSize()
  const canUpload = canUploadProductImages(
    useUserStore((s) => s.userInfo?.role?.name),
  )
  // Chi nhánh đang chọn: thực đơn để thêm món vừa tạo
  const selectedBranchSlug = useBranchStore((s) => s.branch?.slug)
  const userBranchSlug = useUserStore((s) => s.userInfo?.branch?.slug)
  const branchSlug = selectedBranchSlug ?? userBranchSlug ?? ''
  const [menusOpen, setMenusOpen] = useState(false)
  const [step, setStep] = useState(0)
  const [images, setImages] = useState<File[]>([])
  // Bước Giá báo đã sẵn sàng (size tải xong và có ít nhất 1 size)
  const [priceReady, setPriceReady] = useState(false)
  // Bước Khu bếp đã tự tích chi nhánh của người tạo (một lần cho mỗi món)
  const [chefAreaInitialized, setChefAreaInitialized] = useState(false)
  const chefAreas = useWatch({ control: form.control, name: 'chefAreas' })
  const bodyRef = useRef<HTMLDivElement>(null)
  // Thời điểm vào bước Xem lại (timestamp, không cần render lại)
  const reviewEnteredAtRef = useRef(0)

  const [phase, setPhase] = useState<TWizardPhase>('edit')
  const [submitted, setSubmitted] = useState<ICreateProductWizardInput | null>(
    null,
  )
  const [progress, setProgress] = useState<ICreateProductProgress>(
    EMPTY_CREATE_PRODUCT_PROGRESS,
  )
  const [statuses, setStatuses] = useState<TJobStatuses>({})
  const [failure, setFailure] = useState<IWizardFailure | null>(null)
  const [deleteState, setDeleteState] = useState<
    'idle' | 'deleting' | 'failed'
  >('idle')
  // Đang có một lượt gửi / xoá: bỏ qua mọi lần bấm Tạo món / Thử lại / Xoá tiếp theo
  const busyRef = useRef(false)

  const busy =
    phase === 'running' ||
    deleteState === 'deleting' ||
    (phase === 'failed' &&
      failure?.job === 'variants' &&
      deleteState !== 'failed')

  useEffect(() => {
    onBusyChange?.(busy)
  }, [busy, onBusyChange])

  // Đang nhập dở: chỉ ở các bước nhập liệu, khi form đã đổi hoặc đã chọn ảnh.
  // Sau khi đã gửi (đang chạy / lỗi / xong) thì món đã được tạo, không hỏi lại.
  const { isDirty } = form.formState
  const hasUnsavedInput = phase === 'edit' && (isDirty || images.length > 0)
  useEffect(() => {
    onDirtyChange?.(hasUnsavedInput)
  }, [hasUnsavedInput, onDirtyChange])

  const goTo = (target: number) => {
    // Bước Giá không tự đặt lại khi unmount → shell đặt lại, bước Giá báo lại khi mount
    setPriceReady(false)
    if (target === LAST_STEP) reviewEnteredAtRef.current = Date.now()
    setStep(target)
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }

  const handleNext = async () => {
    if (step === 0 || step === 1 || step === STEP_CHEF_AREA) {
      if (step === 1 && !priceReady) return
      const valid = await form.trigger(WIZARD_STEP_FIELDS[step], {
        shouldFocus: true,
      })
      if (!valid) return
    }
    if (step < LAST_STEP) goTo(step + 1)
  }

  const resetSubmission = () => {
    setProgress(EMPTY_CREATE_PRODUCT_PROGRESS)
    setStatuses({})
    setFailure(null)
    setDeleteState('idle')
  }

  // Gọi khi đã giữ busyRef; chạy (hoặc chạy tiếp) các việc còn thiếu
  const execute = async (
    input: ICreateProductWizardInput,
    from: ICreateProductProgress,
  ) => {
    try {
      setSubmitted(input)
      setFailure(null)
      setDeleteState('idle')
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

      const result = await runCreateProduct(
        input,
        from,
        createProductApi,
        (job, status) => setStatuses((prev) => ({ ...prev, [job]: status })),
      )

      if (result.progress.productSlug) {
        void queryClient.invalidateQueries({ queryKey: ['products'] })
      }

      if (!result.failedJob) {
        setProgress(result.progress)
        setPhase('done')
        return
      }

      if (result.failedJob === 'product') {
        // Chưa có gì được tạo: về bước 1 để sửa
        resetSubmission()
        setPhase('edit')
        goTo(0)
        if (result.error?.code === PRODUCT_NAME_EXISTS_CODE) {
          form.setError('name', {
            type: 'server',
            message: t('product.wizardNameExists'),
          })
        } else {
          showErrorToast(result.error?.code ?? 0, result.error?.message)
        }
        return
      }

      setProgress(result.progress)
      setFailure({ job: result.failedJob, ...result.error })
      setPhase('failed')
    } finally {
      busyRef.current = false
    }
  }

  const handleCreate = form.handleSubmit(
    (data) =>
      execute(
        toWizardInput(data, canUpload ? images : []),
        EMPTY_CREATE_PRODUCT_PROGRESS,
      ),
    (errors) => {
      busyRef.current = false
      if (errors.name || errors.catalog || errors.description) goTo(0)
      else if (errors.variants) goTo(1)
      else goTo(STEP_CHEF_AREA)
    },
  )

  const handleCreateClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    // Click thứ 2 trở đi của double-click (detail > 1), hoặc click ngay sau khi đổi bước
    if (e.detail > 1) return
    if (Date.now() - reviewEnteredAtRef.current < REVIEW_ARM_DELAY_MS) return
    if (busyRef.current) return
    busyRef.current = true
    void handleCreate(e)
  }

  const handleRetry = () => {
    if (busyRef.current || !submitted) return
    busyRef.current = true
    void execute(submitted, progress)
  }

  const handleDeleteCreated = async () => {
    const slug = progress.productSlug
    if (busyRef.current || !slug) return
    busyRef.current = true
    setDeleteState('deleting')
    try {
      await deleteProduct(slug)
      void queryClient.invalidateQueries({ queryKey: ['products'] })
      // Về bước Xem lại, dữ liệu form và ảnh giữ nguyên
      resetSubmission()
      setPhase('edit')
      goTo(LAST_STEP)
    } catch {
      setDeleteState('failed')
    } finally {
      busyRef.current = false
    }
  }

  const handleCreateAnother = () => {
    form.reset(CREATE_PRODUCT_WIZARD_DEFAULTS)
    setChefAreaInitialized(false)
    setImages([])
    setSubmitted(null)
    resetSubmission()
    setPhase('edit')
    goTo(0)
  }

  // Truyền xuống bước Khu bếp: ổn định để effect bên trong không chạy lại
  const handleChefAreaInitialized = useCallback(
    () => setChefAreaInitialized(true),
    [],
  )

  const handleViewProduct = () => {
    const slug = progress.productSlug
    onClose()
    if (slug) navigate(`${ROUTE.STAFF_PRODUCT_MANAGEMENT}/${slug}`)
  }

  // BE từ chối tải ảnh (403): thử lại cũng vô ích, chỉ cho đóng
  const imagesForbidden =
    failure?.job === 'images' && isForbiddenError(failure)

  const failedMessage = (() => {
    if (imagesForbidden) return t('product.wizardImagesNotAllowed')
    const key = getErrorMessageKey(failure?.code)
    return key ? t(key, { ns: 'toast' }) : t('product.wizardJobFailed')
  })()

  // Món vừa tạo cho dialog thêm vào thực đơn (danh mục chỉ có slug → không hiện)
  const createdProduct: ProductMenusProduct | null =
    submitted && progress.productSlug
      ? {
          slug: progress.productSlug,
          name: submitted.product.name,
          isLimit: submitted.product.isLimit,
        }
      : null

  const steps = STEP_LABEL_KEYS.map((key) => t(key))
  const sizes = sizeData?.result ?? []
  const productName = submitted?.product.name ?? ''

  const renderBody = () => {
    if (phase === 'done' && submitted) {
      return <CreateProductSubmitDone input={submitted} sizes={sizes} />
    }
    if ((phase === 'running' || phase === 'failed') && submitted) {
      return (
        <CreateProductSubmitProgress
          input={submitted}
          jobs={getCreateProductJobs(submitted)}
          statuses={statuses}
          sizes={sizes}
          failedMessage={failedMessage}
        >
          {phase === 'failed' && failure?.job === 'variants' && (
            <div
              role="alert"
              className="flex gap-2.5 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div className="flex min-w-0 flex-col gap-1.5 break-words">
                <p>
                  {t('product.wizardVariantsFailedNotice', {
                    name: productName,
                  })}
                </p>
                {deleteState === 'failed' && (
                  <>
                    <p className="font-medium text-destructive">
                      {t('product.wizardDeleteFailed')}
                    </p>
                    <p className="font-medium">
                      {t('product.wizardNoPriceWarning', { name: productName })}
                    </p>
                  </>
                )}
              </div>
            </div>
          )}
          {phase === 'failed' && failure?.job === 'chefAreas' && (
            <div
              role="alert"
              className="break-words rounded-md bg-muted px-3 py-2.5 text-sm"
            >
              {submitted && submitted.images.length > 0
                ? t('product.wizardChefAreasFailedWithImagesNotice', {
                    count: submitted.images.length,
                  })
                : t('product.wizardChefAreasFailedNotice')}
            </div>
          )}
          {phase === 'failed' && failure?.job === 'images' && (
            <div
              role="alert"
              className="break-words rounded-md bg-muted px-3 py-2.5 text-sm"
            >
              {imagesForbidden
                ? t('product.wizardImagesForbiddenNotice', {
                    name: productName,
                  })
                : t('product.wizardImagesFailedNotice', { name: productName })}
            </div>
          )}
        </CreateProductSubmitProgress>
      )
    }
    return (
      <>
        {step === 0 && <CreateProductStepInfo />}
        {step === 1 && <CreateProductStepPrice onReadyChange={setPriceReady} />}
        {step === STEP_CHEF_AREA && (
          <CreateProductStepChefArea
            initialized={chefAreaInitialized}
            onInitialized={handleChefAreaInitialized}
          />
        )}
        {step === STEP_IMAGES && (
          <CreateProductStepImages
            images={images}
            onChange={setImages}
            canUpload={canUpload}
          />
        )}
        {step === LAST_STEP && (
          <CreateProductStepReview
            images={images}
            sizes={sizes}
            onEdit={goTo}
          />
        )}
      </>
    )
  }

  const renderFooter = () => {
    if (phase === 'running') {
      return (
        <p className="flex min-h-10 items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" />
          {t('product.wizardRunningHint')}
        </p>
      )
    }

    if (phase === 'failed' && failure?.job === 'variants') {
      const deleting = deleteState === 'deleting'
      return (
        <>
          <div>
            {deleteState === 'failed' && (
              <Button type="button" variant="ghost" onClick={onClose}>
                {t('product.wizardClose')}
              </Button>
            )}
          </div>
          <div className={FOOTER_RIGHT}>
            <Button
              type="button"
              variant="outline"
              className="text-destructive hover:text-destructive"
              disabled={deleting}
              onClick={() => void handleDeleteCreated()}
            >
              {deleting && (
                <Loader2 className="animate-spin motion-reduce:animate-none" />
              )}
              {t('product.wizardDeleteCreated')}
            </Button>
            <Button type="button" disabled={deleting} onClick={handleRetry}>
              {t('product.wizardRetry')}
            </Button>
          </div>
        </>
      )
    }

    if (phase === 'failed') {
      return (
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {failure?.job === 'chefAreas'
              ? t('product.wizardCloseAssignChefAreaLater')
              : t('product.wizardCloseAddImagesLater')}
          </Button>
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

    if (phase === 'done') {
      return (
        <>
          <Button type="button" variant="ghost" onClick={handleViewProduct}>
            {t('product.wizardViewProduct')}
          </Button>
          <div className={FOOTER_RIGHT}>
            {phase === 'done' && createdProduct && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setMenusOpen(true)}
              >
                <CalendarPlus />
                {t('menu.productMenusAddButton', { ns: 'menu' })}
              </Button>
            )}
            <Button type="button" onClick={handleCreateAnother}>
              {t('product.wizardCreateAnother')}
            </Button>
          </div>
        </>
      )
    }

    // Bước Khu bếp không tích chi nhánh nào / bước Ảnh chưa có ảnh → "Bỏ qua"
    const skippable =
      (step === STEP_CHEF_AREA &&
        chefAreaInitialized &&
        chefAreas.length === 0) ||
      (step === STEP_IMAGES && images.length === 0)

    return (
      <>
        {step === 0 ? (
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
          {step < LAST_STEP ? (
            <Button
              key="next"
              type="submit"
              variant={skippable ? 'outline' : 'default'}
              disabled={step === 1 && !priceReady}
            >
              {skippable ? t('product.wizardSkip') : t('product.wizardNext')}
              <ArrowRight />
            </Button>
          ) : (
            <Button key="create" type="button" onClick={handleCreateClick}>
              {t('product.wizardSubmit')}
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
          if (phase === 'edit' && step < LAST_STEP) void handleNext()
        }}
      >
        <WizardStepper
          steps={steps}
          // Đang gửi / lỗi: dừng ở bước Xem lại · đã xong: mọi bước đã qua; không bấm quay lại được
          current={
            phase === 'edit' ? step : phase === 'done' ? steps.length : LAST_STEP
          }
          onJump={phase === 'edit' ? (i) => i < step && goTo(i) : undefined}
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
      {/* Luôn gắn để mờ dần khi đóng; chỉ tải thực đơn từ lần mở đầu */}
      {createdProduct && (
        <ProductMenusDialog
          product={createdProduct}
          mode="add"
          branchSlug={branchSlug}
          open={menusOpen}
          onOpenChange={setMenusOpen}
        />
      )}
    </Form>
  )
}
