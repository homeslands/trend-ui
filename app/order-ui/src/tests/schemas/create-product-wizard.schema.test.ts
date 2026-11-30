import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}))

import {
  useCreateProductWizardSchema,
  CREATE_PRODUCT_WIZARD_DEFAULTS,
  WIZARD_STEP_FIELDS,
} from '@/schemas/create-product-wizard.schema'

const schema = () => renderHook(() => useCreateProductWizardSchema()).result.current
const valid = {
  ...CREATE_PRODUCT_WIZARD_DEFAULTS,
  name: 'Cà phê',
  catalog: 'cafe',
  variants: [{ size: 'M', price: 25000 }],
}
const paths = (r: ReturnType<ReturnType<typeof schema>['safeParse']>) =>
  r.success ? [] : r.error.issues.map((i) => i.path.join('.'))

describe('create product wizard schema', () => {
  it('accepts a valid value', () => {
    expect(schema().safeParse(valid).success).toBe(true)
  })
  it.each(['', '   '])('rejects blank name %j', (name) => {
    expect(paths(schema().safeParse({ ...valid, name }))).toContain('name')
  })
  it('rejects missing catalog', () => {
    expect(paths(schema().safeParse({ ...valid, catalog: '' }))).toContain('catalog')
  })
  it('rejects empty variants', () => {
    expect(paths(schema().safeParse({ ...valid, variants: [] }))).toContain('variants')
  })
  it('rejects duplicate sizes', () => {
    const r = schema().safeParse({
      ...valid,
      variants: [{ size: 'M', price: 1 }, { size: 'M', price: 2 }],
    })
    expect(r.success).toBe(false)
  })
  it('rejects negative price', () => {
    expect(
      paths(schema().safeParse({ ...valid, variants: [{ size: 'M', price: -1 }] })),
    ).toContain('variants.0.price')
  })
  it('rejects missing price', () => {
    expect(
      paths(schema().safeParse({ ...valid, variants: [{ size: 'M' }] })),
    ).toContain('variants.0.price')
  })
  it('gift requires costPrice per row', () => {
    const r = schema().safeParse({ ...valid, isGift: true })
    expect(paths(r)).toContain('variants.0.costPrice')
  })
  it('gift with costPrice 0 is valid', () => {
    const r = schema().safeParse({
      ...valid,
      isGift: true,
      variants: [{ size: 'M', price: 1, costPrice: 0 }],
    })
    expect(r.success).toBe(true)
  })
  it('chefAreas: empty list is valid (step is optional)', () => {
    expect(CREATE_PRODUCT_WIZARD_DEFAULTS.chefAreas).toEqual([])
    expect(schema().safeParse({ ...valid, chefAreas: [] }).success).toBe(true)
  })
  it('chefAreas: a checked branch without chef area fails at chefAreas.0.chefArea', () => {
    const r = schema().safeParse({ ...valid, chefAreas: [{ branch: 'b1', chefArea: '' }] })
    expect(paths(r)).toContain('chefAreas.0.chefArea')
  })
  it('chefAreas: branch with chef area is valid', () => {
    const r = schema().safeParse({ ...valid, chefAreas: [{ branch: 'b1', chefArea: 'ca1' }] })
    expect(r.success).toBe(true)
  })
  it('exposes step fields', () => {
    expect(WIZARD_STEP_FIELDS[0]).toEqual(['name', 'catalog', 'description'])
    expect(WIZARD_STEP_FIELDS[1]).toEqual(['variants'])
    expect(WIZARD_STEP_FIELDS[2]).toEqual(['chefAreas'])
  })
})
