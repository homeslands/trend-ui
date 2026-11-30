import { describe, it, expect, vi } from 'vitest'
import { AxiosError } from 'axios'

import {
  countImagesAfterSave,
  EMPTY_EDIT_PRODUCT_PROGRESS,
  getEditProductJobs,
  getEffectiveMainIndex,
  getImageChanges,
  getInfoChanges,
  getInitialImagesDraft,
  runEditProduct,
  type IEditProductApi,
  type TEditProductInfoValues,
} from '../edit-product-wizard'
import type { IProduct } from '@/types'
import { isForbiddenError } from '../create-product-wizard'

const file = (name: string) => new File(['x'], name, { type: 'image/png' })

const product = {
  name: 'Cà phê',
  description: 'Ngon',
  isActive: true,
  isLimit: false,
  isTopSell: false,
  isNew: false,
  isCombo: false,
  isGift: false,
  isCustomPrice: false,
  image: 'main.png',
  images: ['a.png', 'b.png'],
  catalog: { slug: 'cat-1', name: 'Cat' },
  slug: 'ca-phe',
} as unknown as IProduct

const values: TEditProductInfoValues = {
  name: 'Cà phê',
  catalog: 'cat-1',
  description: 'Ngon',
  isLimit: false,
  isTopSell: false,
  isNew: false,
  isCombo: false,
  isGift: false,
  isCustomPrice: false,
}

const makeApi = (): IEditProductApi => ({
  updateProduct: vi.fn().mockResolvedValue({}),
  deleteProductImage: vi.fn().mockResolvedValue({}),
  uploadProductImage: vi.fn().mockResolvedValue({}),
  uploadMultipleProductImages: vi.fn().mockResolvedValue({}),
})

describe('getInfoChanges', () => {
  it('returns empty when nothing changed', () => {
    expect(getInfoChanges(product, values)).toEqual([])
  })
  it('treats missing description as empty', () => {
    const p = { ...product, description: undefined } as unknown as IProduct
    expect(getInfoChanges(p, { ...values, description: '' })).toEqual([])
  })
  it('detects trimmed name change', () => {
    const c = getInfoChanges(product, { ...values, name: '  Trà  ' })
    expect(c).toEqual([{ field: 'name', from: 'Cà phê', to: 'Trà' }])
  })
  it('compares catalog by slug', () => {
    const c = getInfoChanges(product, { ...values, catalog: 'cat-2' })
    expect(c).toEqual([{ field: 'catalog', from: 'cat-1', to: 'cat-2' }])
  })
  it('product without a catalog: default "" is not a change', () => {
    const p = { ...product, catalog: undefined } as unknown as IProduct
    expect(getInfoChanges(p, { ...values, catalog: '' })).toEqual([])
  })
  it('adds defaultQuantity when isLimit turns on', () => {
    const c = getInfoChanges(product, { ...values, isLimit: true, defaultQuantity: 20 })
    expect(c.map((x) => x.field)).toEqual(['isLimit', 'defaultQuantity'])
    expect(c[1]).toEqual({ field: 'defaultQuantity', from: null, to: 20 })
  })
  it('no defaultQuantity when isLimit already on', () => {
    const p = { ...product, isLimit: true } as IProduct
    expect(getInfoChanges(p, { ...values, isLimit: true, defaultQuantity: 5 })).toEqual([])
  })
})

describe('image drafts', () => {
  it('initial draft is empty', () => {
    expect(getInitialImagesDraft(product)).toEqual({ removed: [], added: [], mainFileIndex: null })
  })
  it('remove 1, add 2, second as main', () => {
    const draft = { removed: ['a.png'], added: [file('1'), file('2')], mainFileIndex: 1 }
    const ch = getImageChanges(product, draft)
    expect(ch).toEqual({ replaceMain: true, add: 1, remove: 1 })
    expect(getEditProductJobs(false, ch)).toEqual(['removeImages', 'replaceMain', 'addImages'])
  })
  it('no changes gives no jobs', () => {
    const ch = getImageChanges(product, getInitialImagesDraft(product))
    expect(getEditProductJobs(false, ch)).toEqual([])
    expect(getEditProductJobs(true, ch)).toEqual(['info'])
  })
  it('product without image: first added is main', () => {
    const p = { ...product, image: '', images: [] } as unknown as IProduct
    const draft = { removed: [], added: [file('1'), file('2')], mainFileIndex: null }
    expect(getEffectiveMainIndex(p, draft)).toBe(0)
    expect(getImageChanges(p, draft)).toEqual({ replaceMain: true, add: 1, remove: 0 })
  })
  it('countImagesAfterSave', () => {
    const draft = {
      removed: ['a.png'],
      added: [file('1'), file('2'), file('3')],
      mainFileIndex: 0,
    }
    expect(countImagesAfterSave(product, draft)).toBe(4)
  })
})

describe('runEditProduct', () => {
  const main = file('m')
  const adds = [file('x'), file('y')]
  const info = { slug: 'ca-phe', name: 'Trà' } as never
  const base = {
    slug: 'ca-phe',
    jobs: ['info', 'removeImages', 'replaceMain', 'addImages'] as const,
    info,
    removeNames: ['a.png', 'b.png'],
    mainFile: main,
    addFiles: adds,
  }

  it('calls API in order with params', async () => {
    const api = makeApi()
    const onJob = vi.fn()
    const res = await runEditProduct(
      { ...base, jobs: [...base.jobs] },
      EMPTY_EDIT_PRODUCT_PROGRESS,
      api,
      onJob,
    )
    expect(res.failedJob).toBeUndefined()
    expect(api.updateProduct).toHaveBeenCalledWith(info)
    expect(api.deleteProductImage).toHaveBeenNthCalledWith(1, 'ca-phe', 'a.png')
    expect(api.deleteProductImage).toHaveBeenNthCalledWith(2, 'ca-phe', 'b.png')
    expect(api.uploadProductImage).toHaveBeenCalledWith('ca-phe', main)
    expect(api.uploadMultipleProductImages).toHaveBeenCalledWith('ca-phe', adds)
    expect(res.progress.done).toEqual(['info', 'removeImages', 'replaceMain', 'addImages'])
    expect(onJob).toHaveBeenCalledWith('info', 'running')
    expect(onJob).toHaveBeenCalledWith('addImages', 'done')
  })

  it('stops at failed delete and resumes only the remaining image', async () => {
    const api = makeApi()
    vi.mocked(api.deleteProductImage)
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(
        new AxiosError('fail', undefined, undefined, undefined, {
          data: { statusCode: 500, message: 'boom' },
          status: 500,
          statusText: 'x',
          headers: {},
          config: {} as never,
        }),
      )
    const input = { ...base, jobs: [...base.jobs] }
    const first = await runEditProduct(input, EMPTY_EDIT_PRODUCT_PROGRESS, api)
    expect(first.failedJob).toBe('removeImages')
    expect(first.error).toEqual({ code: 500, status: 500, message: 'boom' })
    expect(first.progress.removedNames).toEqual(['a.png'])
    expect(first.progress.done).toEqual(['info'])
    expect(api.uploadProductImage).not.toHaveBeenCalled()

    const api2 = makeApi()
    const second = await runEditProduct(input, first.progress, api2)
    expect(second.failedJob).toBeUndefined()
    expect(api2.updateProduct).not.toHaveBeenCalled()
    expect(api2.deleteProductImage).toHaveBeenCalledTimes(1)
    expect(api2.deleteProductImage).toHaveBeenCalledWith('ca-phe', 'b.png')
    expect(api2.uploadProductImage).toHaveBeenCalledTimes(1)
  })

  it('info failure calls no image API', async () => {
    const api = makeApi()
    vi.mocked(api.updateProduct).mockRejectedValueOnce(new Error('nope'))
    const res = await runEditProduct({ ...base, jobs: [...base.jobs] }, EMPTY_EDIT_PRODUCT_PROGRESS, api)
    expect(res.failedJob).toBe('info')
    expect(api.deleteProductImage).not.toHaveBeenCalled()
    expect(api.uploadProductImage).not.toHaveBeenCalled()
    expect(api.uploadMultipleProductImages).not.toHaveBeenCalled()
  })
})

describe('runEditProduct error status', () => {
  it('keeps the HTTP status so a 403 without body statusCode is forbidden', async () => {
    const api = makeApi()
    vi.mocked(api.uploadProductImage).mockRejectedValue(
      new AxiosError('forbidden', undefined, undefined, undefined, {
        status: 403,
        data: {},
      } as never),
    )
    const res = await runEditProduct(
      {
        slug: 'ca-phe',
        jobs: ['replaceMain'],
        removeNames: [],
        mainFile: file('m'),
        addFiles: [],
      },
      EMPTY_EDIT_PRODUCT_PROGRESS,
      api,
    )
    expect(res.error?.status).toBe(403)
    expect(isForbiddenError(res.error)).toBe(true)
  })
})
