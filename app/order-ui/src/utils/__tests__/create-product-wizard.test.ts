import { describe, it, expect, vi } from 'vitest'
import { AxiosError } from 'axios'

import {
  addWizardImages,
  canCreateProduct,
  canImportExportProducts,
  canUpdateProduct,
  canUploadProductImages,
  EMPTY_CREATE_PRODUCT_PROGRESS,
  MAX_PRODUCT_IMAGE_SIZE,
  MAX_PRODUCT_IMAGES,
  moveImageToFront,
  getCreateProductJobs,
  getDefaultVariants,
  getUnusedSizes,
  isForbiddenError,
  runCreateProduct,
  type ICreateProductApi,
  type ICreateProductWizardInput,
} from '../create-product-wizard'

const file = (name: string) => new File(['x'], name, { type: 'image/png' })

const axiosErr = (statusCode: number, message: string) =>
  new AxiosError('fail', undefined, undefined, undefined, {
    data: { statusCode, message },
    status: 400,
    statusText: 'Bad Request',
    headers: {},
    config: {} as never,
  })

const makeInput = (
  images: File[],
  chefAreas: ICreateProductWizardInput['chefAreas'] = [],
): ICreateProductWizardInput => ({
  product: { name: 'P' } as never,
  variants: [
    { size: 's1', price: 10, costPrice: 5 },
    { size: 's2', price: 20 },
  ],
  images,
  chefAreas,
})

const makeApi = () =>
  ({
    createProduct: vi.fn().mockResolvedValue({ result: { slug: 'p1' } }),
    createProductVariant: vi.fn().mockResolvedValue({}),
    addProductToChefArea: vi.fn().mockResolvedValue({}),
    uploadProductImage: vi.fn().mockResolvedValue({}),
    uploadMultipleProductImages: vi.fn().mockResolvedValue({}),
    getProductBySlug: vi.fn().mockResolvedValue({ result: { image: '', images: [] } }),
  }) satisfies Record<keyof ICreateProductApi, unknown>

describe('runCreateProduct', () => {
  it('runs all jobs successfully', async () => {
    const [f0, f1, f2] = [file('0'), file('1'), file('2')]
    const api = makeApi()
    const onJob = vi.fn()
    const res = await runCreateProduct(
      makeInput([f0, f1, f2]),
      EMPTY_CREATE_PRODUCT_PROGRESS,
      api,
      onJob,
    )
    expect(api.createProduct).toHaveBeenCalledTimes(1)
    expect(api.createProductVariant).toHaveBeenCalledTimes(2)
    expect(api.createProductVariant).toHaveBeenNthCalledWith(1, {
      price: 10,
      costPrice: 5,
      size: 's1',
      product: 'p1',
    })
    expect(api.createProductVariant.mock.calls[1][0].size).toBe('s2')
    expect(api.createProductVariant.mock.calls[1][0].product).toBe('p1')
    expect(api.uploadProductImage).toHaveBeenCalledWith('p1', f0)
    expect(api.uploadMultipleProductImages).toHaveBeenCalledWith('p1', [f1, f2])
    expect(onJob.mock.calls.slice(0, 3)).toEqual([
      ['product', 'running'],
      ['product', 'done'],
      ['variants', 'running'],
    ])
    expect(res.failedJob).toBeUndefined()
    expect(res.progress.productSlug).toBe('p1')
  })

  it('skips images when none, and gallery when one', async () => {
    const api = makeApi()
    const input = makeInput([])
    expect(getCreateProductJobs(input)).toEqual(['product', 'variants'])
    expect(getCreateProductJobs(makeInput([file('a')]))).toEqual([
      'product',
      'variants',
      'images',
    ])
    await runCreateProduct(input, EMPTY_CREATE_PRODUCT_PROGRESS, api)
    expect(api.uploadProductImage).not.toHaveBeenCalled()
    expect(api.uploadMultipleProductImages).not.toHaveBeenCalled()

    const api2 = makeApi()
    await runCreateProduct(makeInput([file('a')]), EMPTY_CREATE_PRODUCT_PROGRESS, api2)
    expect(api2.uploadProductImage).toHaveBeenCalledTimes(1)
    expect(api2.uploadMultipleProductImages).not.toHaveBeenCalled()
  })

  it('fails on createProduct error', async () => {
    const api = makeApi()
    api.createProduct.mockRejectedValue(axiosErr(115001, 'dup'))
    const onJob = vi.fn()
    const res = await runCreateProduct(
      makeInput([file('a')]),
      EMPTY_CREATE_PRODUCT_PROGRESS,
      api,
      onJob,
    )
    expect(res.failedJob).toBe('product')
    expect(res.error?.code).toBe(115001)
    expect(res.error?.message).toBe('dup')
    expect(res.progress.productSlug).toBeUndefined()
    expect(onJob).toHaveBeenLastCalledWith('product', 'failed')
    expect(api.createProductVariant).not.toHaveBeenCalled()
    expect(api.uploadProductImage).not.toHaveBeenCalled()
  })

  it('resumes after a variant failure', async () => {
    const api = makeApi()
    api.createProductVariant
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('boom'))
    const input = makeInput([])
    const res = await runCreateProduct(input, EMPTY_CREATE_PRODUCT_PROGRESS, api)
    expect(res.failedJob).toBe('variants')
    expect(res.error).toEqual({ code: undefined, message: 'boom' })
    expect(res.progress.createdVariantSizes).toEqual(['s1'])

    const api2 = makeApi()
    const res2 = await runCreateProduct(input, res.progress, api2)
    expect(api2.createProduct).not.toHaveBeenCalled()
    expect(api2.createProductVariant).toHaveBeenCalledTimes(1)
    expect(api2.createProductVariant.mock.calls[0][0].size).toBe('s2')
    expect(res2.failedJob).toBeUndefined()
  })

  it('treats 127001 as already created and continues to images', async () => {
    const api = makeApi()
    api.createProductVariant.mockRejectedValue(axiosErr(127001, 'exists'))
    const res = await runCreateProduct(
      makeInput([file('a')]),
      EMPTY_CREATE_PRODUCT_PROGRESS,
      api,
    )
    expect(res.failedJob).toBeUndefined()
    expect(res.progress.createdVariantSizes).toEqual(['s1', 's2'])
    expect(api.uploadProductImage).toHaveBeenCalled()
  })

  it('resumes image upload using server state', async () => {
    const api = makeApi()
    api.uploadMultipleProductImages.mockRejectedValue(new Error('x'))
    const input = makeInput([file('0'), file('1'), file('2')])
    const res = await runCreateProduct(input, EMPTY_CREATE_PRODUCT_PROGRESS, api)
    expect(res.failedJob).toBe('images')
    expect(res.progress.mainImageUploaded).toBe(true)

    const api2 = makeApi()
    api2.getProductBySlug.mockResolvedValue({
      result: { image: 'x', images: ['a', 'b'] },
    })
    const res2 = await runCreateProduct(input, res.progress, api2)
    expect(api2.uploadProductImage).not.toHaveBeenCalled()
    expect(api2.uploadMultipleProductImages).not.toHaveBeenCalled()
    expect(res2.failedJob).toBeUndefined()
    expect(res2.progress.galleryUploaded).toBe(true)
  })

  it('does not mutate input progress', async () => {
    const api = makeApi()
    const progress = {
      productSlug: 'p1',
      createdVariantSizes: ['s1'],
      mainImageUploaded: false,
      galleryUploaded: false,
      imagesAttempted: false,
      assignedChefAreaBranches: ['b1'],
    }
    const snapshot = structuredClone(progress)
    await runCreateProduct(makeInput([file('a')]), progress, api)
    expect(progress).toEqual(snapshot)
  })
})

describe('runCreateProduct chefAreas', () => {
  const chefAreas = [
    { branch: 'b1', chefArea: 'ca1' },
    { branch: 'b2', chefArea: 'ca2' },
  ]

  it('assigns each branch in order, after variants and before images', async () => {
    const api = makeApi()
    const res = await runCreateProduct(
      makeInput([file('a')], chefAreas),
      EMPTY_CREATE_PRODUCT_PROGRESS,
      api,
    )
    expect(api.addProductToChefArea).toHaveBeenNthCalledWith(1, {
      chefArea: 'ca1',
      products: ['p1'],
    })
    expect(api.addProductToChefArea).toHaveBeenNthCalledWith(2, {
      chefArea: 'ca2',
      products: ['p1'],
    })
    const order = (m: { mock: { invocationCallOrder: number[] } }) =>
      m.mock.invocationCallOrder[0]
    const lastVariant = Math.max(...api.createProductVariant.mock.invocationCallOrder)
    expect(order(api.addProductToChefArea)).toBeGreaterThan(lastVariant)
    expect(api.addProductToChefArea.mock.invocationCallOrder[1]).toBeLessThan(
      order(api.uploadProductImage),
    )
    expect(res.progress.assignedChefAreaBranches).toEqual(['b1', 'b2'])
  })

  it('skips the job when chefAreas is empty', async () => {
    const api = makeApi()
    await runCreateProduct(makeInput([]), EMPTY_CREATE_PRODUCT_PROGRESS, api)
    expect(api.addProductToChefArea).not.toHaveBeenCalled()
    expect(getCreateProductJobs(makeInput([]))).not.toContain('chefAreas')
    expect(getCreateProductJobs(makeInput([file('a')], chefAreas))).toEqual([
      'product',
      'variants',
      'chefAreas',
      'images',
    ])
  })

  it('fails on chefAreas and resumes only the remaining branch', async () => {
    const api = makeApi()
    api.addProductToChefArea
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(axiosErr(1, 'boom'))
    const input = makeInput([file('a')], chefAreas)
    const res = await runCreateProduct(input, EMPTY_CREATE_PRODUCT_PROGRESS, api)
    expect(res.failedJob).toBe('chefAreas')
    expect(res.progress.assignedChefAreaBranches).toEqual(['b1'])
    expect(api.uploadProductImage).not.toHaveBeenCalled()

    const api2 = makeApi()
    const res2 = await runCreateProduct(input, res.progress, api2)
    expect(api2.createProduct).not.toHaveBeenCalled()
    expect(api2.createProductVariant).not.toHaveBeenCalled()
    expect(api2.addProductToChefArea).toHaveBeenCalledTimes(1)
    expect(api2.addProductToChefArea).toHaveBeenCalledWith({
      chefArea: 'ca2',
      products: ['p1'],
    })
    expect(api2.uploadProductImage).toHaveBeenCalled()
    expect(res2.failedJob).toBeUndefined()
  })

  it('treats 154002 as done', async () => {
    const api = makeApi()
    api.addProductToChefArea.mockRejectedValue(axiosErr(154002, 'exists'))
    const res = await runCreateProduct(
      makeInput([], chefAreas),
      EMPTY_CREATE_PRODUCT_PROGRESS,
      api,
    )
    expect(res.failedJob).toBeUndefined()
    expect(res.progress.assignedChefAreaBranches).toEqual(['b1', 'b2'])
  })
})

describe('wizard size helpers', () => {
  const M = { slug: 'm', name: 'M', description: '' }
  const L = { slug: 'l', name: 'L', description: '' }
  it('getDefaultVariants returns [] without sizes', () => {
    expect(getDefaultVariants([])).toEqual([])
  })
  it('getDefaultVariants pre-selects the first size', () => {
    expect(getDefaultVariants([M, L])).toEqual([
      { size: 'm', price: undefined, costPrice: undefined },
    ])
  })
  it('getUnusedSizes excludes used sizes', () => {
    expect(getUnusedSizes([M, L], [{ size: 'm' }])).toEqual([L])
    expect(getUnusedSizes([M], [{ size: 'm' }])).toEqual([])
  })
})

describe('wizard image helpers', () => {
  const img = (name: string, size = 10) =>
    new File([new Uint8Array(size)], name, { type: 'image/png' })
  // So sánh theo tên để không bị File so sánh cấu trúc
  const names = (files: File[]) => files.map((f) => f.name)
  const why = (rejected: { file: File; reason: string }[]) =>
    rejected.map((r) => `${r.file.name}:${r.reason}`)

  it('limits match the BE upload limits', () => {
    expect(MAX_PRODUCT_IMAGE_SIZE).toBe(5 * 1024 * 1024)
    expect(MAX_PRODUCT_IMAGES).toBe(21)
  })
  it('rejects non-image files with reason type', () => {
    const txt = new File(['x'], 'a.txt', { type: 'text/plain' })
    const res = addWizardImages([], [txt])
    expect(res.images).toEqual([])
    expect(why(res.rejected)).toEqual(['a.txt:type'])
    expect(res.rejected[0].file).toBe(txt)
  })
  it('rejects files over 5MB with reason size', () => {
    const big = img('big.png', 6 * 1024 * 1024)
    const ok = img('ok.png', MAX_PRODUCT_IMAGE_SIZE)
    const res = addWizardImages([], [big, ok])
    expect(names(res.images)).toEqual(['ok.png'])
    expect(why(res.rejected)).toEqual(['big.png:size'])
  })
  it('keeps adding until 21 images, rejecting the rest with reason limit', () => {
    const current = Array.from({ length: 20 }, (_, i) => img(`c${i}.png`))
    const res = addWizardImages(current, [img('a.png'), img('b.png'), img('c.png')])
    expect(res.images).toHaveLength(21)
    expect(res.images[20].name).toBe('a.png')
    expect(why(res.rejected)).toEqual(['b.png:limit', 'c.png:limit'])
  })
  it('does not mutate the current list', () => {
    const current = [img('a.png')]
    addWizardImages(current, [img('b.png')])
    expect(names(current)).toEqual(['a.png'])
  })
  it('moveImageToFront moves the chosen image to index 0', () => {
    const list = [img('a'), img('b'), img('c')]
    expect(names(moveImageToFront(list, 2))).toEqual(['c', 'a', 'b'])
    expect(names(moveImageToFront(list, 0))).toEqual(['a', 'b', 'c'])
    expect(names(moveImageToFront(list, 5))).toEqual(['a', 'b', 'c'])
    expect(names(list)).toEqual(['a', 'b', 'c'])
  })
})

describe('canCreateProduct', () => {
  it.each(['MANAGER', 'ADMIN', 'SUPER_ADMIN'])('allows %s', (role) => {
    expect(canCreateProduct(role)).toBe(true)
  })
  it.each(['STAFF', 'WAITER', 'CHEF', 'CUSTOMER', '', undefined])(
    'denies %s',
    (role) => {
      expect(canCreateProduct(role)).toBe(false)
    },
  )
})

describe('canUpdateProduct', () => {
  // Khớp @HasRoles của PATCH /products/:slug
  it.each(['MANAGER', 'ADMIN', 'SUPER_ADMIN'])('allows %s', (role) => {
    expect(canUpdateProduct(role)).toBe(true)
  })
  it.each(['STAFF', 'WAITER', 'CHEF', 'CUSTOMER', '', undefined])(
    'denies %s',
    (role) => {
      expect(canUpdateProduct(role)).toBe(false)
    },
  )
})

describe('canImportExportProducts', () => {
  // Khớp @HasRoles của POST /products/multi và GET /products/export — BE không có SUPER_ADMIN
  it.each(['MANAGER', 'ADMIN', 'STAFF', 'WAITER', 'CHEF'])('allows %s', (role) => {
    expect(canImportExportProducts(role)).toBe(true)
  })
  it.each(['SUPER_ADMIN', 'CUSTOMER', '', undefined])('denies %s', (role) => {
    expect(canImportExportProducts(role)).toBe(false)
  })
})

describe('canUploadProductImages', () => {
  // Khớp @HasRoles của PATCH /products/:slug/upload(s) — BE không có SUPER_ADMIN
  it.each(['MANAGER', 'ADMIN', 'CHEF', 'STAFF', 'WAITER'])('allows %s', (role) => {
    expect(canUploadProductImages(role)).toBe(true)
  })
  it.each(['SUPER_ADMIN', 'CUSTOMER', '', undefined])('denies %s', (role) => {
    expect(canUploadProductImages(role)).toBe(false)
  })
})

describe('isForbiddenError', () => {
  it('true for HTTP status 403 or statusCode 403', () => {
    expect(isForbiddenError({ status: 403 })).toBe(true)
    expect(isForbiddenError({ code: 403 })).toBe(true)
  })
  it('false otherwise', () => {
    expect(isForbiddenError(undefined)).toBe(false)
    expect(isForbiddenError({})).toBe(false)
    expect(isForbiddenError({ status: 400, code: 127001 })).toBe(false)
  })
})

describe('runCreateProduct image 403', () => {
  it('returns the HTTP status of a forbidden upload', async () => {
    const api = makeApi()
    api.uploadProductImage.mockRejectedValue(
      new AxiosError('forbidden', undefined, undefined, undefined, {
        data: { message: 'Forbidden resource' },
        status: 403,
        statusText: 'Forbidden',
        headers: {},
        config: {} as never,
      }),
    )
    const res = await runCreateProduct(makeInput([file('a')]), EMPTY_CREATE_PRODUCT_PROGRESS, api)
    expect(res.failedJob).toBe('images')
    expect(res.error?.status).toBe(403)
    expect(isForbiddenError(res.error)).toBe(true)
  })
})
