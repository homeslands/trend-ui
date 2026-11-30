import { isAxiosError } from 'axios'

import type { IApiErrorResponse, IProduct, IUpdateProductRequest } from '@/types'

export interface IEditProductImagesDraft {
  removed: string[] // tên ảnh phụ sẽ xoá
  added: File[]
  mainFileIndex: number | null // chỉ số trong `added` làm ảnh đại diện; null = giữ ảnh cũ
}

export type TEditProductInfoValues = {
  name: string
  catalog: string
  description: string
  isLimit: boolean
  isTopSell: boolean
  isNew: boolean
  isCombo: boolean
  isGift: boolean
  isCustomPrice: boolean
  defaultQuantity?: number
}

export type EditProductInfoChange = {
  field:
    | 'name'
    | 'catalog'
    | 'description'
    | 'defaultQuantity'
    | 'isLimit'
    | 'isTopSell'
    | 'isNew'
    | 'isCombo'
    | 'isGift'
    | 'isCustomPrice'
  from: string | number | boolean | null
  to: string | number | boolean | null
}

export type EditProductJobId = 'info' | 'removeImages' | 'replaceMain' | 'addImages'
export type EditProductJobStatus = 'running' | 'done' | 'failed'

export interface IEditProductImageChanges {
  replaceMain: boolean
  add: number
  remove: number
}

export interface IEditProductProgress {
  done: EditProductJobId[]
  removedNames: string[]
}

export const EMPTY_EDIT_PRODUCT_PROGRESS: IEditProductProgress = {
  done: [],
  removedNames: [],
}

type TEditProductInfoRequest = IUpdateProductRequest & { defaultQuantity?: number }

export interface IEditProductApi {
  updateProduct(data: TEditProductInfoRequest): Promise<unknown>
  deleteProductImage(slug: string, name: string): Promise<unknown>
  uploadProductImage(slug: string, file: File): Promise<unknown>
  uploadMultipleProductImages(slug: string, files: File[]): Promise<unknown>
}

export interface IEditProductRunInput {
  slug: string
  jobs: EditProductJobId[]
  info?: TEditProductInfoRequest
  removeNames: string[]
  mainFile?: File
  addFiles: File[]
}

export interface IEditProductRunResult {
  progress: IEditProductProgress
  failedJob?: EditProductJobId
  error?: { code?: number; status?: number; message?: string }
}

export const getInitialImagesDraft = (
  _product: Pick<IProduct, 'image'>,
): IEditProductImagesDraft => ({ removed: [], added: [], mainFileIndex: null })

export const getEffectiveMainIndex = (
  product: Pick<IProduct, 'image'>,
  draft: IEditProductImagesDraft,
): number | null =>
  !product.image && draft.added.length > 0 && draft.mainFileIndex === null
    ? 0
    : draft.mainFileIndex

export const countImagesAfterSave = (
  product: Pick<IProduct, 'image' | 'images'>,
  draft: IEditProductImagesDraft,
): number => {
  const mainIndex = getEffectiveMainIndex(product, draft)
  const hasMain = !!product.image || mainIndex !== null
  const gallery =
    (product.images?.length ?? 0) -
    draft.removed.length +
    draft.added.length -
    (mainIndex !== null ? 1 : 0)
  return (hasMain ? 1 : 0) + gallery
}

export const getInfoChanges = (
  product: IProduct,
  values: TEditProductInfoValues,
): EditProductInfoChange[] => {
  const changes: EditProductInfoChange[] = []

  const name = values.name.trim()
  if (name !== (product.name ?? '').trim()) {
    changes.push({ field: 'name', from: product.name, to: name })
  }
  if (values.catalog !== (product.catalog?.slug ?? '')) {
    changes.push({ field: 'catalog', from: product.catalog?.slug || null, to: values.catalog })
  }
  const oldDescription = (product.description ?? '').trim()
  const newDescription = (values.description ?? '').trim()
  if (newDescription !== oldDescription) {
    changes.push({ field: 'description', from: oldDescription, to: newDescription })
  }
  if (values.isLimit !== !!product.isLimit) {
    changes.push({ field: 'isLimit', from: !!product.isLimit, to: values.isLimit })
  }
  if (values.isLimit && !product.isLimit && values.defaultQuantity !== undefined) {
    changes.push({ field: 'defaultQuantity', from: null, to: values.defaultQuantity })
  }
  const flags = ['isTopSell', 'isNew', 'isCombo', 'isGift', 'isCustomPrice'] as const
  for (const field of flags) {
    if (values[field] !== !!product[field]) {
      changes.push({ field, from: !!product[field], to: values[field] })
    }
  }
  return changes
}

export const getImageChanges = (
  product: Pick<IProduct, 'image'>,
  draft: IEditProductImagesDraft,
): IEditProductImageChanges => {
  const replaceMain = getEffectiveMainIndex(product, draft) !== null
  return {
    replaceMain,
    add: draft.added.length - (replaceMain ? 1 : 0),
    remove: draft.removed.length,
  }
}

export const getEditProductJobs = (
  infoChanged: boolean,
  imageChanges: IEditProductImageChanges,
): EditProductJobId[] => {
  const jobs: EditProductJobId[] = []
  if (infoChanged) jobs.push('info')
  if (imageChanges.remove > 0) jobs.push('removeImages')
  if (imageChanges.replaceMain) jobs.push('replaceMain')
  if (imageChanges.add > 0) jobs.push('addImages')
  return jobs
}

const extractError = (
  error: unknown,
): { code?: number; status?: number; message?: string } => {
  if (isAxiosError<IApiErrorResponse>(error)) {
    return {
      code: error.response?.data?.statusCode,
      status: error.response?.status,
      message: error.response?.data?.message,
    }
  }
  return { message: error instanceof Error ? error.message : undefined }
}

export const runEditProduct = async (
  input: IEditProductRunInput,
  progress: IEditProductProgress,
  api: IEditProductApi,
  onJob?: (job: EditProductJobId, status: EditProductJobStatus) => void,
): Promise<IEditProductRunResult> => {
  const state: IEditProductProgress = {
    done: [...progress.done],
    removedNames: [...progress.removedNames],
  }
  let currentJob: EditProductJobId = 'info'

  try {
    for (const job of input.jobs) {
      if (state.done.includes(job)) continue
      currentJob = job
      onJob?.(job, 'running')
      if (job === 'info') {
        if (input.info) await api.updateProduct(input.info)
      } else if (job === 'removeImages') {
        for (const name of input.removeNames) {
          if (state.removedNames.includes(name)) continue
          await api.deleteProductImage(input.slug, name)
          state.removedNames.push(name)
        }
      } else if (job === 'replaceMain') {
        if (input.mainFile) await api.uploadProductImage(input.slug, input.mainFile)
      } else if (job === 'addImages') {
        if (input.addFiles.length > 0) {
          await api.uploadMultipleProductImages(input.slug, input.addFiles)
        }
      }
      state.done.push(job)
      onJob?.(job, 'done')
    }
    return { progress: state }
  } catch (error) {
    onJob?.(currentJob, 'failed')
    return { progress: state, failedJob: currentJob, error: extractError(error) }
  }
}
