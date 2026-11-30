import { isAxiosError } from 'axios'

import { Role } from '@/constants'

import type {
  IApiErrorResponse,
  IApiResponse,
  ICreateChefAreaProductRequest,
  ICreateProductRequest,
  ICreateProductVariantRequest,
  IProduct,
  ISize,
} from '@/types'

const VARIANT_EXISTS_CODE = 127001
const PRODUCT_CHEF_AREA_EXISTS_CODE = 154002

export type CreateProductJobId = 'product' | 'variants' | 'chefAreas' | 'images'
export type CreateProductJobStatus = 'pending' | 'running' | 'done' | 'failed'

export interface ICreateProductWizardVariant {
  size: string
  price: number
  costPrice?: number
}

export interface ICreateProductWizardChefArea {
  branch: string
  chefArea: string
}

export interface ICreateProductWizardInput {
  product: ICreateProductRequest
  variants: ICreateProductWizardVariant[]
  images: File[]
  chefAreas: ICreateProductWizardChefArea[]
}

export interface ICreateProductProgress {
  productSlug?: string
  createdVariantSizes: string[]
  mainImageUploaded: boolean
  galleryUploaded: boolean
  imagesAttempted: boolean
  assignedChefAreaBranches: string[]
}

export const EMPTY_CREATE_PRODUCT_PROGRESS: ICreateProductProgress = {
  createdVariantSizes: [],
  mainImageUploaded: false,
  galleryUploaded: false,
  imagesAttempted: false,
  assignedChefAreaBranches: [],
}

export interface ICreateProductApi {
  createProduct(d: ICreateProductRequest): Promise<IApiResponse<IProduct>>
  createProductVariant(d: ICreateProductVariantRequest): Promise<unknown>
  addProductToChefArea(data: ICreateChefAreaProductRequest): Promise<unknown>
  uploadProductImage(slug: string, file: File): Promise<unknown>
  uploadMultipleProductImages(slug: string, files: File[]): Promise<unknown>
  getProductBySlug(slug: string): Promise<IApiResponse<IProduct>>
}

export interface ICreateProductRunResult {
  progress: ICreateProductProgress
  failedJob?: CreateProductJobId
  error?: ICreateProductError
}

// code: statusCode trong body BE · status: mã HTTP
export interface ICreateProductError {
  code?: number
  status?: number
  message?: string
}

export const getCreateProductJobs = (
  input: ICreateProductWizardInput,
): CreateProductJobId[] => {
  const jobs: CreateProductJobId[] = ['product', 'variants']
  if (input.chefAreas.length > 0) jobs.push('chefAreas')
  if (input.images.length > 0) jobs.push('images')
  return jobs
}

const extractError = (error: unknown): ICreateProductError => {
  if (isAxiosError<IApiErrorResponse>(error)) {
    return {
      code: error.response?.data?.statusCode,
      status: error.response?.status,
      message: error.response?.data?.message,
    }
  }
  return { message: error instanceof Error ? error.message : undefined }
}

export const runCreateProduct = async (
  input: ICreateProductWizardInput,
  progress: ICreateProductProgress,
  api: ICreateProductApi,
  onJob?: (job: CreateProductJobId, status: CreateProductJobStatus) => void,
): Promise<ICreateProductRunResult> => {
  const state: ICreateProductProgress = {
    ...progress,
    createdVariantSizes: [...progress.createdVariantSizes],
    assignedChefAreaBranches: [...progress.assignedChefAreaBranches],
  }
  let currentJob: CreateProductJobId = 'product'

  try {
    // 1. product
    if (!state.productSlug) {
      onJob?.('product', 'running')
      const res = await api.createProduct(input.product)
      state.productSlug = res.result.slug
    }
    onJob?.('product', 'done')
    const slug = state.productSlug

    // 2. variants
    currentJob = 'variants'
    onJob?.('variants', 'running')
    for (const variant of input.variants) {
      if (state.createdVariantSizes.includes(variant.size)) continue
      try {
        await api.createProductVariant({
          price: variant.price,
          costPrice: variant.costPrice,
          size: variant.size,
          product: slug,
        })
      } catch (error) {
        if (extractError(error).code !== VARIANT_EXISTS_CODE) throw error
      }
      state.createdVariantSizes.push(variant.size)
    }
    onJob?.('variants', 'done')

    // 3. chefAreas
    if (input.chefAreas.length > 0) {
      currentJob = 'chefAreas'
      onJob?.('chefAreas', 'running')
      for (const { branch, chefArea } of input.chefAreas) {
        if (state.assignedChefAreaBranches.includes(branch)) continue
        try {
          await api.addProductToChefArea({ chefArea, products: [slug] })
        } catch (error) {
          if (extractError(error).code !== PRODUCT_CHEF_AREA_EXISTS_CODE) throw error
        }
        state.assignedChefAreaBranches.push(branch)
      }
      onJob?.('chefAreas', 'done')
    }

    // 4. images
    if (input.images.length > 0) {
      currentJob = 'images'
      onJob?.('images', 'running')
      if (state.imagesAttempted) {
        const res = await api.getProductBySlug(slug)
        if (res.result.image) state.mainImageUploaded = true
        if ((res.result.images?.length ?? 0) >= input.images.length - 1) {
          state.galleryUploaded = true
        }
      }
      state.imagesAttempted = true
      if (!state.mainImageUploaded) {
        await api.uploadProductImage(slug, input.images[0])
        state.mainImageUploaded = true
      }
      if (input.images.length > 1 && !state.galleryUploaded) {
        await api.uploadMultipleProductImages(slug, input.images.slice(1))
        state.galleryUploaded = true
      }
      onJob?.('images', 'done')
    }

    return { progress: state }
  } catch (error) {
    onJob?.(currentJob, 'failed')
    return { progress: state, failedJob: currentJob, error: extractError(error) }
  }
}

// Giá trị dòng trên form trước khi validate
export interface ICreateProductWizardVariantDraft {
  size: string
  price?: number
  costPrice?: number
}

export const getDefaultVariants = (
  sizes: ISize[],
): ICreateProductWizardVariantDraft[] =>
  sizes.length === 0
    ? []
    : [{ size: sizes[0].slug, price: undefined, costPrice: undefined }]

export const getUnusedSizes = (
  sizes: ISize[],
  variants: { size: string }[],
): ISize[] => sizes.filter((s) => !variants.some((v) => v.size === s.slug))

// Giới hạn tải ảnh của BE: mỗi file 5MB; 1 ảnh đại diện + 20 ảnh bộ sưu tập
export const MAX_PRODUCT_IMAGE_SIZE = 5 * 1024 * 1024
export const MAX_PRODUCT_IMAGES = 21

export type TWizardImageRejectReason = 'type' | 'size' | 'limit'

export interface IWizardImageRejection {
  file: File
  reason: TWizardImageRejectReason
}

export const addWizardImages = (
  current: File[],
  incoming: File[],
): { images: File[]; rejected: IWizardImageRejection[] } => {
  const images = [...current]
  const rejected: IWizardImageRejection[] = []
  for (const file of incoming) {
    if (!file.type.startsWith('image/')) {
      rejected.push({ file, reason: 'type' })
    } else if (file.size > MAX_PRODUCT_IMAGE_SIZE) {
      rejected.push({ file, reason: 'size' })
    } else if (images.length >= MAX_PRODUCT_IMAGES) {
      rejected.push({ file, reason: 'limit' })
    } else {
      images.push(file)
    }
  }
  return { images, rejected }
}

export const moveImageToFront = (images: File[], index: number): File[] =>
  index <= 0 || index >= images.length
    ? [...images]
    : [images[index], ...images.filter((_, i) => i !== index)]

// Khoá React ổn định theo đúng đối tượng File (đổi thứ tự không làm mount lại ảnh)
const wizardFileKeys = new WeakMap<File, number>()
let nextWizardFileKey = 0

export const getWizardFileKey = (file: File): number => {
  let key = wizardFileKeys.get(file)
  if (key === undefined) {
    key = ++nextWizardFileKey
    wizardFileKeys.set(file, key)
  }
  return key
}

// Quyền tạo / xoá món (khớp @HasRoles của POST /products và DELETE /products/:slug)
const CREATE_PRODUCT_ROLES: string[] = [Role.MANAGER, Role.ADMIN, Role.SUPER_ADMIN]

export const canCreateProduct = (roleName?: string): boolean =>
  !!roleName && CREATE_PRODUCT_ROLES.includes(roleName)

// Quyền sửa thông tin món (khớp @HasRoles của PATCH /products/:slug — cùng nhóm với tạo / xoá)
export const canUpdateProduct = (roleName?: string): boolean =>
  !!roleName && CREATE_PRODUCT_ROLES.includes(roleName)

// Món chưa có biến thể (size + giá) nào → chưa bán được
export const hasNoPrice = (product: Pick<IProduct, 'variants'>): boolean =>
  !product.variants?.length

// Quyền tải ảnh món (khớp @HasRoles của PATCH /products/:slug/upload và /uploads — không có SUPER_ADMIN)
const UPLOAD_PRODUCT_IMAGE_ROLES: string[] = [
  Role.MANAGER,
  Role.ADMIN,
  Role.CHEF,
  Role.STAFF,
  Role.WAITER,
]

export const canUploadProductImages = (roleName?: string): boolean =>
  !!roleName && UPLOAD_PRODUCT_IMAGE_ROLES.includes(roleName)

export const isForbiddenError = (
  error?: Pick<ICreateProductError, 'code' | 'status'>,
): boolean => error?.status === 403 || error?.code === 403

// Quyền nhập món từ file / xuất tất cả món (khớp @HasRoles của POST /products/multi và GET /products/export — không có SUPER_ADMIN)
const PRODUCT_EXCEL_ROLES: string[] = [
  Role.MANAGER,
  Role.ADMIN,
  Role.STAFF,
  Role.WAITER,
  Role.CHEF,
]

export const canImportExportProducts = (roleName?: string): boolean =>
  !!roleName && PRODUCT_EXCEL_ROLES.includes(roleName)
